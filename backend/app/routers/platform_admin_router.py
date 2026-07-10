"""
Platform Admin router — super admin manages entity admins and developer users.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone

from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser, require_admin
from app.core.security import hash_password
from app.models.auth_models import AppUser, UserRole, Role, ToolPermission
from app.models.org_models import EntityMaster

router = APIRouter(prefix="/platform", tags=["Platform Admin"])

VALID_USER_TYPES = {"DEVELOPER", "ENTITY_ADMIN"}
VALID_TOOL_CODES = {
    "TABLE_DESIGNER", "FORM_BUILDER", "FIELD_LIBRARY",
    "WORKFLOW_DESIGNER", "REPORT_BUILDER", "DASHBOARD_ENGINE",
    "MODULE_MANAGER", "ACCESS_CONTROL", "MASTER_DATA",
    "LOOKUPS", "PROCEDURES", "FORM_RULES", "INTEGRATIONS",
    "CUSTOM_PAGES", "DEV_TOOLS", "DEPLOY", "CODE_MASTER",
    "DOC_SERIES", "AUDIT_TRAIL",
}


class PlatformUserCreate(BaseModel):
    login_id:   str
    full_name:  str
    password:   str
    email:      Optional[str] = None
    mobile:     Optional[str] = None
    user_type:  str = "DEVELOPER"
    entity_id:  Optional[int] = None
    branch_id:  Optional[int] = None
    is_active:  bool = True


class PlatformUserUpdate(BaseModel):
    full_name:  Optional[str] = None
    email:      Optional[str] = None
    mobile:     Optional[str] = None
    user_type:  Optional[str] = None
    entity_id:  Optional[int] = None
    branch_id:  Optional[int] = None
    clear_branch: bool = False    # set True to explicitly clear branch_id to NULL
    is_active:  Optional[bool] = None
    password:   Optional[str] = None


def _user_dict(u: AppUser, tools: list[str] = None) -> dict:
    return {
        "id":          u.id,
        "login_id":    u.login_id,
        "full_name":   u.full_name,
        "email":       u.email,
        "mobile":      u.mobile,
        "user_type":   "SUPER_ADMIN" if u.is_superuser else (u.user_type or "DEVELOPER"),
        "is_superuser": u.is_superuser,
        "entity_id":   u.entity_id,
        "branch_id":   u.branch_id,
        "is_active":   u.is_active,
        "last_login":  u.last_login.isoformat() if u.last_login else None,
        "tool_codes":  tools or [],
    }


@router.get("/users")
async def list_platform_users(
    user: AuthUser = Depends(require_admin),
    db:   AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(AppUser)
        .where(AppUser.is_superuser == False)  # noqa: E712
        .order_by(AppUser.full_name)
    )
    users = result.scalars().all()
    out = []
    for u in users:
        tools_r = await db.execute(
            select(ToolPermission.tool_code).where(ToolPermission.user_id == u.id)
        )
        tools = [t[0] for t in tools_r.all()]
        out.append(_user_dict(u, tools))
    return out


@router.post("/users", status_code=201)
async def create_platform_user(
    payload: PlatformUserCreate,
    user:    AuthUser = Depends(require_admin),
    db:      AsyncSession = Depends(get_db),
):
    if payload.user_type not in VALID_USER_TYPES:
        raise HTTPException(400, f"user_type must be one of {VALID_USER_TYPES}")

    exists = await db.execute(select(AppUser).where(AppUser.login_id == payload.login_id))
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Login ID '{payload.login_id}' already taken")

    # Derive tenant_id from entity_master when entity_id is assigned
    tenant_id = None
    if payload.entity_id:
        em = await db.execute(select(EntityMaster.tenant_id).where(EntityMaster.entity_id == payload.entity_id))
        tenant_id = em.scalar_one_or_none()

    new_user = AppUser(
        login_id      = payload.login_id,
        full_name     = payload.full_name,
        email         = payload.email,
        mobile        = payload.mobile,
        password_hash = hash_password(payload.password),
        user_type     = payload.user_type,
        entity_id     = payload.entity_id,
        branch_id     = payload.branch_id,
        tenant_id     = tenant_id,
        is_active     = payload.is_active,
        is_superuser  = False,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    return _user_dict(new_user)


@router.put("/users/{user_id}")
async def update_platform_user(
    user_id: int,
    payload: PlatformUserUpdate,
    user:    AuthUser = Depends(require_admin),
    db:      AsyncSession = Depends(get_db),
):
    result = await db.execute(select(AppUser).where(AppUser.id == user_id, AppUser.is_superuser == False))  # noqa: E712
    target = result.scalar_one_or_none()
    if not target:
        raise HTTPException(404, "User not found")

    if payload.full_name is not None: target.full_name = payload.full_name
    if payload.email     is not None: target.email     = payload.email
    if payload.mobile    is not None: target.mobile    = payload.mobile
    if payload.entity_id is not None:
        target.entity_id = payload.entity_id
        # Re-derive tenant_id whenever entity changes
        em = await db.execute(select(EntityMaster.tenant_id).where(EntityMaster.entity_id == payload.entity_id))
        target.tenant_id = em.scalar_one_or_none()
    if payload.branch_id is not None: target.branch_id = payload.branch_id
    if payload.clear_branch:          target.branch_id = None
    if payload.is_active is not None: target.is_active = payload.is_active
    if payload.user_type is not None:
        if payload.user_type not in VALID_USER_TYPES:
            raise HTTPException(400, f"user_type must be one of {VALID_USER_TYPES}")
        target.user_type = payload.user_type
    if payload.password:
        target.password_hash = hash_password(payload.password)

    await db.commit()
    await db.refresh(target)
    return _user_dict(target)


@router.delete("/users/{user_id}", status_code=204)
async def delete_platform_user(
    user_id: int,
    user:    AuthUser = Depends(require_admin),
    db:      AsyncSession = Depends(get_db),
):
    result = await db.execute(select(AppUser).where(AppUser.id == user_id, AppUser.is_superuser == False))  # noqa: E712
    target = result.scalar_one_or_none()
    if not target:
        raise HTTPException(404, "User not found")
    await db.delete(target)
    await db.commit()


@router.get("/users/{user_id}/tools")
async def get_tool_permissions(
    user_id: int,
    user:    AuthUser = Depends(get_current_user),
    db:      AsyncSession = Depends(get_db),
):
    if not user.is_superuser and user.id != user_id:
        raise HTTPException(403, "Not authorized")
    result = await db.execute(
        select(ToolPermission.tool_code).where(ToolPermission.user_id == user_id)
    )
    return [r[0] for r in result.all()]


@router.put("/users/{user_id}/tools")
async def set_tool_permissions(
    user_id:    int,
    tool_codes: list[str],
    user:       AuthUser = Depends(require_admin),
    db:         AsyncSession = Depends(get_db),
):
    invalid = set(tool_codes) - VALID_TOOL_CODES
    if invalid:
        raise HTTPException(400, f"Unknown tool codes: {invalid}")

    await db.execute(delete(ToolPermission).where(ToolPermission.user_id == user_id))
    for code in tool_codes:
        db.add(ToolPermission(user_id=user_id, tool_code=code))
    await db.commit()
    return {"ok": True, "tools": tool_codes}
