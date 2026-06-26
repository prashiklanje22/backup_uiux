from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.auth_models import Role, RolePermission
from app.models.config_models import CfgGenTable

router = APIRouter(prefix="/permissions", tags=["Permissions"])


# ─── Pydantic Schemas ─────────────────────────────────────────────────────────

class PermissionSet(BaseModel):
    role_code: str
    form_code: str
    can_view: bool = False
    can_create: bool = False
    can_edit: bool = False
    can_delete: bool = False
    can_approve: bool = False
    can_export: bool = False


# ─── Internal helpers ─────────────────────────────────────────────────────────

async def _get_role_by_code(role_code: str, db: AsyncSession) -> Role:
    result = await db.execute(
        select(Role).where(Role.role_code == role_code)
    )
    role = result.scalar_one_or_none()
    if not role:
        raise HTTPException(404, f"Role '{role_code}' not found")
    return role


def _perm_to_dict(perm: RolePermission) -> dict:
    return {
        "id":          perm.id,
        "role_id":     perm.role_id,
        "module_code": perm.module_code,
        "form_code":   perm.form_code,
        "can_view":    perm.can_view,
        "can_create":  perm.can_create,
        "can_edit":    perm.can_edit,
        "can_delete":  perm.can_delete,
        "can_approve": perm.can_approve,
        "can_export":  perm.can_export,
    }


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/roles")
async def list_roles(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all roles with their codes and names."""
    result = await db.execute(
        select(Role).order_by(Role.role_code)
    )
    roles = result.scalars().all()
    return [
        {
            "id":          r.id,
            "role_code":   r.role_code,
            "role_name":   r.role_name,
            "description": r.description,
            "is_active":   r.is_active,
        }
        for r in roles
    ]


@router.get("/matrix")
async def permission_matrix(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Returns the full permission matrix:
      { role_code: { form_code: { can_view, can_create, can_edit, can_delete, can_approve, can_export, display_name } } }

    Joins Role + RolePermission + CfgGenTable to include display names where available.
    """
    # Load all roles
    role_result = await db.execute(select(Role).order_by(Role.role_code))
    all_roles = {r.id: r.role_code for r in role_result.scalars().all()}

    # Load all permissions
    perm_result = await db.execute(select(RolePermission))
    all_perms = perm_result.scalars().all()

    # Load display name map from cfg_gen_tables { table_code -> display_name } — exclude LINES sub-tables
    table_result = await db.execute(
        select(CfgGenTable).where(or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'))
    )
    display_names: dict[str, str] = {
        t.table_code: t.display_name for t in table_result.scalars().all()
    }

    # Build matrix: { role_code: { form_code: {...} } }
    matrix: dict[str, dict[str, dict]] = {}
    for perm in all_perms:
        role_code = all_roles.get(perm.role_id)
        if not role_code:
            continue
        form_code = perm.form_code or perm.module_code
        if role_code not in matrix:
            matrix[role_code] = {}
        matrix[role_code][form_code] = {
            "module_code":   perm.module_code,
            "form_code":     perm.form_code,
            "display_name":  display_names.get(form_code, form_code),
            "can_view":      perm.can_view,
            "can_create":    perm.can_create,
            "can_edit":      perm.can_edit,
            "can_delete":    perm.can_delete,
            "can_approve":   perm.can_approve,
            "can_export":    perm.can_export,
        }

    return matrix


@router.post("/set")
async def set_permission(
    payload: PermissionSet,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Upsert permissions for a role+form_code combination.
    Looks up module_code from cfg_gen_tables; falls back to form_code if not found.
    """
    role = await _get_role_by_code(payload.role_code, db)

    # Resolve module_code from cfg_gen_tables
    table_result = await db.execute(
        select(CfgGenTable).where(CfgGenTable.table_code == payload.form_code)
    )
    table = table_result.scalar_one_or_none()
    module_code = table.module_code if table else payload.form_code

    # Check for existing permission record
    existing_result = await db.execute(
        select(RolePermission).where(
            RolePermission.role_id == role.id,
            RolePermission.form_code == payload.form_code,
        )
    )
    perm = existing_result.scalar_one_or_none()

    if perm:
        # Update existing
        perm.module_code = module_code
        perm.can_view    = payload.can_view
        perm.can_create  = payload.can_create
        perm.can_edit    = payload.can_edit
        perm.can_delete  = payload.can_delete
        perm.can_approve = payload.can_approve
        perm.can_export  = payload.can_export
    else:
        # Create new
        perm = RolePermission(
            role_id=     role.id,
            module_code= module_code,
            form_code=   payload.form_code,
            can_view=    payload.can_view,
            can_create=  payload.can_create,
            can_edit=    payload.can_edit,
            can_delete=  payload.can_delete,
            can_approve= payload.can_approve,
            can_export=  payload.can_export,
        )
        db.add(perm)

    await db.commit()
    await db.refresh(perm)
    result = _perm_to_dict(perm)
    result["role_code"] = payload.role_code
    return result


class BulkPermItem(BaseModel):
    form_code:   str
    can_view:    bool = False
    can_create:  bool = False
    can_edit:    bool = False
    can_delete:  bool = False
    can_approve: bool = False
    can_export:  bool = False

class BulkPermPayload(BaseModel):
    forms: List[BulkPermItem]


@router.put("/roles/{role_code}")
async def set_role_permissions_bulk(
    role_code: str,
    payload: BulkPermPayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Replace ALL permissions for a role in one shot.
    Deletes existing rows and inserts fresh ones for every form that has
    at least one permission ticked.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    role = await _get_role_by_code(role_code, db)

    # Module code lookup — exclude LINES sub-tables
    table_result = await db.execute(
        select(CfgGenTable).where(or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'))
    )
    module_map = {t.table_code: t.module_code for t in table_result.scalars().all()}

    # Wipe existing permissions for this role
    await db.execute(delete(RolePermission).where(RolePermission.role_id == role.id))

    # Re-insert only rows that have at least one permission granted
    for item in payload.forms:
        if any([item.can_view, item.can_create, item.can_edit,
                item.can_delete, item.can_approve, item.can_export]):
            db.add(RolePermission(
                role_id=     role.id,
                module_code= module_map.get(item.form_code, item.form_code),
                form_code=   item.form_code,
                can_view=    item.can_view,
                can_create=  item.can_create,
                can_edit=    item.can_edit,
                can_delete=  item.can_delete,
                can_approve= item.can_approve,
                can_export=  item.can_export,
            ))

    await db.commit()
    result = await db.execute(
        select(RolePermission).where(RolePermission.role_id == role.id)
    )
    return [_perm_to_dict(p) for p in result.scalars().all()]


@router.delete("/{role_code}/{form_code}", status_code=204)
async def delete_permission(
    role_code: str,
    form_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Remove all permissions for a given role+form_code."""
    role = await _get_role_by_code(role_code, db)

    result = await db.execute(
        select(RolePermission).where(
            RolePermission.role_id == role.id,
            RolePermission.form_code == form_code,
        )
    )
    perm = result.scalar_one_or_none()
    if not perm:
        raise HTTPException(404, f"No permissions found for role '{role_code}' on form '{form_code}'")

    await db.delete(perm)
    await db.commit()
