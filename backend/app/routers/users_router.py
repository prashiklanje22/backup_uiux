"""
User Management — create, update, assign roles, activate/deactivate users.
"""
from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.security import hash_password
from app.models.auth_models import AppUser, Role, UserRole, UserOffice
from app.services.ac_history_service import log_ac

router = APIRouter(prefix="/users", tags=["User Management"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    login_id:      str
    full_name:     str
    password:      str
    employee_id:   Optional[str] = None
    email:         Optional[str] = None
    mobile:        Optional[str] = None
    auth_mode:     str = "PASSWORD"
    department_id: Optional[int] = None
    office_id:     Optional[int] = None
    office_ids:    List[int] = []
    entity_id:     Optional[int] = None
    branch_id:     Optional[int] = None
    is_superuser:  bool = False
    user_type:     str = "DEVELOPER"


class UserUpdate(BaseModel):
    full_name:     str
    employee_id:   Optional[str] = None
    email:         Optional[str] = None
    mobile:        Optional[str] = None
    auth_mode:     str = "PASSWORD"
    department_id: Optional[int] = None
    office_id:     Optional[int] = None
    office_ids:    List[int] = []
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

    # Fetch mapped offices for all users in one query
    office_result = await db.execute(select(UserOffice.user_id, UserOffice.office_id))
    office_map: dict[int, list] = {}
    for uid, oid in office_result.all():
        office_map.setdefault(uid, []).append(oid)

    return [_user(u, role_map.get(u.id, []), office_map.get(u.id, [])) for u in users]


@router.post("", status_code=201)
async def create_user(
    payload: UserCreate,
    request: Request,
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
        employee_id   = payload.employee_id,
        email         = payload.email,
        mobile        = payload.mobile,
        password_hash = hash_password(payload.password),
        auth_mode     = payload.auth_mode,
        department_id = payload.department_id,
        office_id     = payload.office_id,
        entity_id     = payload.entity_id,
        branch_id     = payload.branch_id,
        is_superuser  = payload.is_superuser,
        user_type     = payload.user_type,
        is_active     = True,
    )
    db.add(new_user)
    await db.flush()
    await _sync_offices(new_user.id, payload.office_ids, db)
    await log_ac(
        db, action="USER_CREATED", entity_type="USER",
        entity_code=new_user.login_id, entity_name=new_user.full_name,
        details={"is_superuser": payload.is_superuser, "user_type": payload.user_type},
        user=user, request=request,
    )
    await db.commit()
    await db.refresh(new_user)
    return _user(new_user, [], payload.office_ids)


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
    office_ids = await _get_office_ids(user_id, db)
    return _user(u, roles, office_ids)


@router.put("/{user_id}")
async def update_user(
    user_id: int,
    payload: UserUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    u, roles = await _get_with_roles(user_id, db)
    _tracked = ("full_name", "employee_id", "email", "mobile", "auth_mode",
                "department_id", "office_id", "entity_id", "branch_id",
                "is_superuser", "user_type")
    changes = {}
    for k in _tracked:
        old = getattr(u, k, None)
        new = getattr(payload, k)
        if old != new:
            changes[k] = {"from": old, "to": new}
    u.full_name     = payload.full_name
    u.employee_id   = payload.employee_id
    u.email         = payload.email
    u.mobile        = payload.mobile
    u.auth_mode     = payload.auth_mode
    u.department_id = payload.department_id
    u.office_id     = payload.office_id
    u.entity_id     = payload.entity_id
    u.branch_id     = payload.branch_id
    u.is_superuser  = payload.is_superuser
    u.user_type     = payload.user_type
    await _sync_offices(user_id, payload.office_ids, db)
    await log_ac(
        db, action="USER_UPDATED", entity_type="USER",
        entity_code=u.login_id, entity_name=u.full_name,
        details={"changes": changes} if changes else None,
        user=user, request=request,
    )
    await db.commit()
    await db.refresh(u)
    return _user(u, roles, payload.office_ids)


@router.put("/{user_id}/password")
async def reset_password(
    user_id: int,
    payload: PasswordReset,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    if len(payload.new_password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    u, roles = await _get_with_roles(user_id, db)
    u.password_hash = hash_password(payload.new_password)
    await log_ac(
        db, action="PASSWORD_RESET", entity_type="USER",
        entity_code=u.login_id, entity_name=u.full_name,
        user=user, request=request,
    )
    await db.commit()
    return {"message": "Password updated successfully"}


@router.put("/{user_id}/roles")
async def assign_roles(
    user_id: int,
    payload: RoleAssign,
    request: Request,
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

    # Snapshot existing role codes to diff for history
    old_r = await db.execute(
        select(Role.role_code, Role.role_name)
        .join(UserRole, Role.id == UserRole.role_id)
        .where(UserRole.user_id == user_id)
    )
    old_codes = {rc: rn for rc, rn in old_r.all()}
    new_codes = {r.role_code: r.role_name for r in roles}

    # Delete existing assignments
    await db.execute(delete(UserRole).where(UserRole.user_id == user_id))

    # Insert new assignments
    for role in roles:
        db.add(UserRole(user_id=user_id, role_id=role.id))

    for rc in set(new_codes) - set(old_codes):
        await log_ac(
            db, action="USER_ASSIGNED_TO_ROLE", entity_type="USER",
            entity_code=u.login_id, entity_name=u.full_name,
            target_code=rc, target_name=new_codes[rc], user=user, request=request,
        )
    for rc in set(old_codes) - set(new_codes):
        await log_ac(
            db, action="USER_REMOVED_FROM_ROLE", entity_type="USER",
            entity_code=u.login_id, entity_name=u.full_name,
            target_code=rc, target_name=old_codes[rc], user=user, request=request,
        )

    await db.commit()

    updated_roles = [{"role_code": r.role_code, "role_name": r.role_name} for r in roles]
    return _user(u, updated_roles, await _get_office_ids(user_id, db))


@router.put("/{user_id}/toggle-active")
async def toggle_active(
    user_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    u, roles = await _get_with_roles(user_id, db)
    if u.id == user.id:
        raise HTTPException(400, "Cannot deactivate your own account")
    u.is_active = not u.is_active
    await log_ac(
        db, action="USER_ACTIVATED" if u.is_active else "USER_DEACTIVATED",
        entity_type="USER", entity_code=u.login_id, entity_name=u.full_name,
        user=user, request=request,
    )
    await db.commit()
    await db.refresh(u)
    return _user(u, roles, await _get_office_ids(u.id, db))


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


async def _get_office_ids(user_id: int, db: AsyncSession) -> list[int]:
    res = await db.execute(select(UserOffice.office_id).where(UserOffice.user_id == user_id))
    return [oid for (oid,) in res.all()]


async def _sync_offices(user_id: int, office_ids: list[int], db: AsyncSession):
    """Replace a user's mapped offices with the given list."""
    await db.execute(delete(UserOffice).where(UserOffice.user_id == user_id))
    for oid in dict.fromkeys(office_ids):   # dedupe, preserve order
        db.add(UserOffice(user_id=user_id, office_id=oid))


def _user(u: AppUser, roles: list, office_ids: list | None = None) -> dict:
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
        "employee_id":  getattr(u, "employee_id", None),
        "email":        u.email,
        "mobile":       u.mobile,
        "auth_mode":    getattr(u, "auth_mode", None) or "PASSWORD",
        "department_id":u.department_id,
        "office_id":    u.office_id,
        "office_ids":   office_ids or [],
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
