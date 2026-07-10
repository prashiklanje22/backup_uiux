"""
Portal Users router — entity admin manages portal_users for their entity.
All operations are scoped to the current user's entity_id.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone

from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser
from app.core.security import hash_password
from app.models.auth_models import PortalUser, PortalUserSystemRole, Role
from app.models.org_models import EntityMaster

router = APIRouter(prefix="/portal/users", tags=["Portal Users"])


class PortalUserCreate(BaseModel):
    login_id:   str
    full_name:  str
    password:   str
    email:      Optional[str] = None
    mobile:     Optional[str] = None
    branch_id:  Optional[int] = None
    is_active:  bool = True


class PortalUserUpdate(BaseModel):
    full_name:    Optional[str] = None
    email:        Optional[str] = None
    mobile:       Optional[str] = None
    branch_id:    Optional[int] = None
    clear_branch: bool = False   # set True to explicitly clear branch_id to NULL
    is_active:    Optional[bool] = None
    password:     Optional[str] = None


def _require_entity_scope(user: AuthUser):
    """Entity admin or super admin only."""
    if not (user.is_superuser or user.is_entity_admin):
        raise HTTPException(status_code=403, detail="Entity admin access required")
    if not user.entity_id and not user.is_superuser:
        raise HTTPException(status_code=403, detail="No entity assigned to your account")


def _user_dict(u: PortalUser, system_roles: list[dict] = None) -> dict:
    return {
        "id":           u.id,
        "login_id":     u.login_id,
        "full_name":    u.full_name,
        "email":        u.email,
        "mobile":       u.mobile,
        "entity_id":    u.entity_id,
        "branch_id":    u.branch_id,
        "is_active":    u.is_active,
        "last_login":   u.last_login.isoformat() if u.last_login else None,
        "created_at":   u.created_at.isoformat() if u.created_at else None,
        "system_roles": system_roles or [],
    }


@router.get("")
async def list_portal_users(
    user: AuthUser = Depends(get_current_user),
    db:   AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    entity_id = user.entity_id if not user.is_superuser else None

    q = select(PortalUser)
    if entity_id:
        q = q.where(PortalUser.entity_id == entity_id)
    q = q.order_by(PortalUser.full_name)
    result = await db.execute(q)
    users = result.scalars().all()

    # Load system roles per user
    out = []
    for u in users:
        sr_r = await db.execute(
            select(Role.id, Role.role_code, Role.role_name, Role.role_category)
            .join(PortalUserSystemRole, Role.id == PortalUserSystemRole.role_id)
            .where(PortalUserSystemRole.portal_user_id == u.id)
        )
        system_roles = [
            {"id": r.id, "role_code": r.role_code, "role_name": r.role_name, "role_category": r.role_category}
            for r in sr_r.all()
        ]
        out.append(_user_dict(u, system_roles))
    return out


@router.get("/workflow-roles")
async def list_workflow_roles(
    user: AuthUser = Depends(get_current_user),
    db:   AsyncSession = Depends(get_db),
):
    """Return system roles available for portal user assignment (excludes ADMIN)."""
    _require_entity_scope(user)
    result = await db.execute(
        select(Role)
        .where(Role.is_active == True, Role.role_category != "ADMIN")
        .order_by(Role.role_category, Role.role_code)
    )
    roles = result.scalars().all()
    return [
        {"id": r.id, "role_code": r.role_code, "role_name": r.role_name, "role_category": r.role_category}
        for r in roles
    ]


@router.post("", status_code=201)
async def create_portal_user(
    payload: PortalUserCreate,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    entity_id = user.entity_id if not user.is_superuser else None
    if not entity_id:
        raise HTTPException(400, "Cannot create portal user without an entity")

    exists = await db.execute(select(PortalUser).where(PortalUser.login_id == payload.login_id))
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Login ID '{payload.login_id}' already taken")

    # Always derive tenant_id from entity_master (JWT may not have it if entity admin was created without one)
    tenant_id = user.tenant_id
    if tenant_id is None:
        em = await db.execute(select(EntityMaster.tenant_id).where(EntityMaster.entity_id == entity_id))
        tenant_id = em.scalar_one_or_none()

    new_user = PortalUser(
        entity_id     = entity_id,
        tenant_id     = tenant_id,
        branch_id     = payload.branch_id,
        login_id      = payload.login_id,
        full_name     = payload.full_name,
        email         = payload.email,
        mobile        = payload.mobile,
        password_hash = hash_password(payload.password),
        is_active     = payload.is_active,
        created_by    = user.id,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    return _user_dict(new_user)


@router.put("/{user_id}")
async def update_portal_user(
    user_id: int,
    payload: PortalUserUpdate,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    result = await db.execute(select(PortalUser).where(PortalUser.id == user_id))
    pu = result.scalar_one_or_none()
    if not pu:
        raise HTTPException(404, "User not found")
    if not user.is_superuser and pu.entity_id != user.entity_id:
        raise HTTPException(403, "Cannot edit users outside your entity")

    if payload.full_name  is not None: pu.full_name  = payload.full_name
    if payload.email      is not None: pu.email      = payload.email
    if payload.mobile     is not None: pu.mobile     = payload.mobile
    if payload.clear_branch:           pu.branch_id  = None
    elif payload.branch_id is not None: pu.branch_id = payload.branch_id
    if payload.is_active  is not None: pu.is_active  = payload.is_active
    if payload.password:               pu.password_hash = hash_password(payload.password)
    pu.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(pu)
    return _user_dict(pu)


@router.delete("/{user_id}", status_code=204)
async def delete_portal_user(
    user_id: int,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    result = await db.execute(select(PortalUser).where(PortalUser.id == user_id))
    pu = result.scalar_one_or_none()
    if not pu:
        raise HTTPException(404, "User not found")
    if not user.is_superuser and pu.entity_id != user.entity_id:
        raise HTTPException(403, "Cannot delete users outside your entity")

    await db.delete(pu)
    await db.commit()



@router.post("/{user_id}/system-roles/{role_id}", status_code=201)
async def assign_system_role(
    user_id: int, role_id: int,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    exists = await db.execute(
        select(PortalUserSystemRole).where(
            PortalUserSystemRole.portal_user_id == user_id,
            PortalUserSystemRole.role_id == role_id,
        )
    )
    if not exists.scalar_one_or_none():
        db.add(PortalUserSystemRole(portal_user_id=user_id, role_id=role_id))
        await db.commit()
    return {"ok": True}


@router.delete("/{user_id}/system-roles/{role_id}", status_code=204)
async def remove_system_role(
    user_id: int, role_id: int,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    _require_entity_scope(user)
    await db.execute(
        delete(PortalUserSystemRole).where(
            PortalUserSystemRole.portal_user_id == user_id,
            PortalUserSystemRole.role_id == role_id,
        )
    )
    await db.commit()
