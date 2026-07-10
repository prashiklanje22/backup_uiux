"""
User Management — create, update, assign roles, activate/deactivate users.
"""
from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.security import hash_password
from app.models.auth_models import AppUser, Role, UserRole

router = APIRouter(prefix="/users", tags=["User Management"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    login_id:      str
    full_name:     str
    password:      str
    email:         Optional[str] = None
    mobile:        Optional[str] = None
    department_id: Optional[int] = None
    office_id:     Optional[int] = None
    entity_id:     Optional[int] = None
    branch_id:     Optional[int] = None
    is_superuser:  bool = False
    user_type:     str = "DEVELOPER"


class UserUpdate(BaseModel):
    full_name:     str
    email:         Optional[str] = None
    mobile:        Optional[str] = None
    department_id: Optional[int] = None
    office_id:     Optional[int] = None
    entity_id:     Optional[int] = None
    branch_id:     Optional[int] = None
    is_superuser:  bool = False
    user_type:     str = "DEVELOPER"


class PasswordReset(BaseModel):
    new_password: str


class RoleAssign(BaseModel):
    role_codes: List[str]


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.get("")
async def list_users(
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    result = await db.execute(select(AppUser).order_by(AppUser.full_name))
    users  = result.scalars().all()

    # Fetch roles for all users in one query
    roles_result = await db.execute(
        select(UserRole.user_id, Role.role_code, Role.role_name)
        .join(Role, UserRole.role_id == Role.id)
    )
    role_map: dict[int, list] = {}
    for uid, rc, rn in roles_result.all():
        role_map.setdefault(uid, []).append({"role_code": rc, "role_name": rn})

    return [_user(u, role_map.get(u.id, [])) for u in users]


@router.post("", status_code=201)
async def create_user(
    payload: UserCreate,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    # Check login_id unique
    exists = await db.execute(select(AppUser).where(AppUser.login_id == payload.login_id))
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Login ID '{payload.login_id}' already exists")

    new_user = AppUser(
        login_id      = payload.login_id,
        full_name     = payload.full_name,
        email         = payload.email,
        mobile        = payload.mobile,
        password_hash = hash_password(payload.password),
        department_id = payload.department_id,
        office_id     = payload.office_id,
        entity_id     = payload.entity_id,
        branch_id     = payload.branch_id,
        is_superuser  = payload.is_superuser,
        user_type     = payload.user_type,
        is_active     = True,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    return _user(new_user, [])


@router.get("/roles")
async def list_roles(
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """List all available roles for the role assignment dropdown."""
    result = await db.execute(select(Role).where(Role.is_active == True).order_by(Role.role_name))  # noqa: E712
    return [{"id": r.id, "role_code": r.role_code, "role_name": r.role_name} for r in result.scalars().all()]


@router.get("/{user_id}")
async def get_user(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    u, roles = await _get_with_roles(user_id, db)
    return _user(u, roles)


@router.put("/{user_id}")
async def update_user(
    user_id: int,
    payload: UserUpdate,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    u, roles = await _get_with_roles(user_id, db)
    u.full_name     = payload.full_name
    u.email         = payload.email
    u.mobile        = payload.mobile
    u.department_id = payload.department_id
    u.office_id     = payload.office_id
    u.entity_id     = payload.entity_id
    u.branch_id     = payload.branch_id
    u.is_superuser  = payload.is_superuser
    u.user_type     = payload.user_type
    await db.commit()
    await db.refresh(u)
    return _user(u, roles)


@router.put("/{user_id}/password")
async def reset_password(
    user_id: int,
    payload: PasswordReset,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    if len(payload.new_password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    u, roles = await _get_with_roles(user_id, db)
    u.password_hash = hash_password(payload.new_password)
    await db.commit()
    return {"message": "Password updated successfully"}


@router.put("/{user_id}/roles")
async def assign_roles(
    user_id: int,
    payload: RoleAssign,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """Replace all roles for a user."""
    u, _ = await _get_with_roles(user_id, db)

    # Get role IDs for the given role_codes
    roles_result = await db.execute(
        select(Role).where(Role.role_code.in_(payload.role_codes))
    )
    roles = roles_result.scalars().all()
    found_codes = {r.role_code for r in roles}
    missing = set(payload.role_codes) - found_codes
    if missing:
        raise HTTPException(400, f"Unknown role codes: {', '.join(missing)}")

    # Delete existing assignments
    await db.execute(delete(UserRole).where(UserRole.user_id == user_id))

    # Insert new assignments
    for role in roles:
        db.add(UserRole(user_id=user_id, role_id=role.id))

    await db.commit()

    updated_roles = [{"role_code": r.role_code, "role_name": r.role_name} for r in roles]
    return _user(u, updated_roles)


@router.put("/{user_id}/toggle-active")
async def toggle_active(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    u, roles = await _get_with_roles(user_id, db)
    if u.id == user.id:
        raise HTTPException(400, "Cannot deactivate your own account")
    u.is_active = not u.is_active
    await db.commit()
    await db.refresh(u)
    return _user(u, roles)


# ─── Helpers ──────────────────────────────────────────────────────────────────

async def _get_with_roles(user_id: int, db: AsyncSession):
    result = await db.execute(select(AppUser).where(AppUser.id == user_id))
    u = result.scalar_one_or_none()
    if not u:
        raise HTTPException(404, "User not found")
    roles_result = await db.execute(
        select(Role.role_code, Role.role_name)
        .join(UserRole, Role.id == UserRole.role_id)
        .where(UserRole.user_id == user_id)
    )
    roles = [{"role_code": rc, "role_name": rn} for rc, rn in roles_result.all()]
    return u, roles


def _user(u: AppUser, roles: list) -> dict:
    entity_id = getattr(u, 'entity_id', None)
    branch_id = getattr(u, 'branch_id', None)
    if branch_id is not None:
        scope = "BRANCH"
    elif entity_id is not None:
        scope = "ENTITY"
    else:
        scope = "SUPER"
    return {
        "id":           u.id,
        "login_id":     u.login_id,
        "full_name":    u.full_name,
        "email":        u.email,
        "mobile":       u.mobile,
        "department_id":u.department_id,
        "office_id":    u.office_id,
        "entity_id":    entity_id,
        "branch_id":    branch_id,
        "user_scope":   scope,
        "is_active":    u.is_active,
        "is_superuser": u.is_superuser,
        "user_type":    u.user_type or "DEVELOPER",
        "mfa_enabled":  u.mfa_enabled,
        "last_login":   u.last_login.isoformat() if u.last_login else None,
        "created_at":   u.created_at.isoformat() if u.created_at else None,
        "roles":        roles,
    }
