"""
Portal Roles router — entity admin manages portal_roles and portal_role_permissions.
All operations are scoped to the current user's entity_id.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from typing import Optional

from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser
from app.models.auth_models import PortalRole, PortalRolePermission, PortalUserRole

router = APIRouter(prefix="/portal/roles", tags=["Portal Roles"])


class PortalRoleCreate(BaseModel):
    role_code:   str
    role_name:   str
    description: Optional[str] = None
    is_active:   bool = True


class PortalRoleUpdate(BaseModel):
    role_name:   Optional[str] = None
    description: Optional[str] = None
    is_active:   Optional[bool] = None


class PermissionItem(BaseModel):
    form_table_code: str
    module_code:     Optional[str] = None
    can_view:        bool = True
    can_create:      bool = False
    can_edit:        bool = False
    can_delete:      bool = False
    can_approve:     bool = False


def _require_entity_scope(user: AuthUser):
    if not (user.is_superuser or user.is_entity_admin):
        raise HTTPException(status_code=403, detail="Entity admin access required")


def _role_dict(r: PortalRole) -> dict:
    return {
        "id":          r.id,
        "entity_id":   r.entity_id,
        "role_code":   r.role_code,
        "role_name":   r.role_name,
        "description": r.description,
        "is_active":   r.is_active,
        "created_at":  r.created_at.isoformat() if r.created_at else None,
    }


@router.get("")
async def list_roles(
    user: AuthUser = Depends(get_current_user),
    db:   AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    entity_id = user.entity_id if not user.is_superuser else None
    q = select(PortalRole).order_by(PortalRole.role_name)
    if entity_id:
        q = q.where(PortalRole.entity_id == entity_id)
    result = await db.execute(q)
    return [_role_dict(r) for r in result.scalars().all()]


@router.post("", status_code=201)
async def create_role(
    payload: PortalRoleCreate,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    entity_id = user.entity_id
    if not entity_id:
        raise HTTPException(400, "No entity assigned")

    exists = await db.execute(
        select(PortalRole).where(
            PortalRole.entity_id == entity_id,
            PortalRole.role_code == payload.role_code,
        )
    )
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Role code '{payload.role_code}' already exists for this entity")

    role = PortalRole(
        entity_id   = entity_id,
        role_code   = payload.role_code,
        role_name   = payload.role_name,
        description = payload.description,
        is_active   = payload.is_active,
    )
    db.add(role)
    await db.commit()
    await db.refresh(role)
    return _role_dict(role)


@router.put("/{role_id}")
async def update_role(
    role_id: int,
    payload: PortalRoleUpdate,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    result = await db.execute(select(PortalRole).where(PortalRole.id == role_id))
    role = result.scalar_one_or_none()
    if not role:
        raise HTTPException(404, "Role not found")
    if not user.is_superuser and role.entity_id != user.entity_id:
        raise HTTPException(403, "Cannot edit roles outside your entity")

    if payload.role_name   is not None: role.role_name   = payload.role_name
    if payload.description is not None: role.description = payload.description
    if payload.is_active   is not None: role.is_active   = payload.is_active

    await db.commit()
    await db.refresh(role)
    return _role_dict(role)


@router.delete("/{role_id}", status_code=204)
async def delete_role(
    role_id: int,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    result = await db.execute(select(PortalRole).where(PortalRole.id == role_id))
    role = result.scalar_one_or_none()
    if not role:
        raise HTTPException(404, "Role not found")
    if not user.is_superuser and role.entity_id != user.entity_id:
        raise HTTPException(403, "Cannot delete roles outside your entity")
    await db.delete(role)
    await db.commit()


@router.get("/{role_id}/permissions")
async def get_permissions(
    role_id: int,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    result = await db.execute(
        select(PortalRolePermission).where(PortalRolePermission.role_id == role_id)
    )
    perms = result.scalars().all()
    return [
        {
            "id":              p.id,
            "form_table_code": p.form_table_code,
            "module_code":     p.module_code,
            "can_view":        p.can_view,
            "can_create":      p.can_create,
            "can_edit":        p.can_edit,
            "can_delete":      p.can_delete,
            "can_approve":     p.can_approve,
        }
        for p in perms
    ]


@router.put("/{role_id}/permissions")
async def set_permissions(
    role_id: int,
    items:   list[PermissionItem],
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    """Bulk-replace all permissions for a role."""
    _require_entity_scope(user)
    await db.execute(
        delete(PortalRolePermission).where(PortalRolePermission.role_id == role_id)
    )
    for item in items:
        db.add(PortalRolePermission(
            role_id         = role_id,
            form_table_code = item.form_table_code,
            module_code     = item.module_code,
            can_view        = item.can_view,
            can_create      = item.can_create,
            can_edit        = item.can_edit,
            can_delete      = item.can_delete,
            can_approve     = item.can_approve,
        ))
    await db.commit()
    return {"ok": True, "count": len(items)}


@router.get("/my-permissions")
async def my_permissions(
    user: AuthUser = Depends(get_current_user),
    db:   AsyncSession = Depends(get_db),
):
    """Returns permitted form_table_codes for the current portal user."""
    if not user.is_portal_user:
        return {"all_access": True, "forms": []}

    result = await db.execute(
        select(PortalRolePermission)
        .join(PortalUserRole, PortalRolePermission.role_id == PortalUserRole.role_id)
        .where(PortalUserRole.user_id == user.id, PortalRolePermission.can_view == True)  # noqa: E712
    )
    perms = result.scalars().all()
    return {
        "all_access": False,
        "forms": [
            {
                "form_table_code": p.form_table_code,
                "module_code":     p.module_code,
                "can_create":      p.can_create,
                "can_edit":        p.can_edit,
                "can_delete":      p.can_delete,
                "can_approve":     p.can_approve,
            }
            for p in perms
        ],
    }
