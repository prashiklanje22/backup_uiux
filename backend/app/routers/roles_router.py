"""Role Management — create, update, toggle roles."""
from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.auth_models import Role, AppUser, UserRole

router = APIRouter(prefix="/roles", tags=["Roles"])


class RoleCreate(BaseModel):
    role_code:     str
    role_name:     str
    role_category: Optional[str] = None
    description:   Optional[str] = None
    is_active:     bool = True


class RoleUpdate(BaseModel):
    role_name:     str
    role_category: Optional[str] = None
    description:   Optional[str] = None
    is_active:     bool = True


def _to_dict(r: Role) -> dict:
    return {
        "id":            r.id,
        "role_code":     r.role_code,
        "role_name":     r.role_name,
        "role_category": r.role_category,
        "description":   r.description,
        "is_active":     r.is_active,
        "created_at":    r.created_at.isoformat() if r.created_at else None,
    }


@router.get("")
async def list_roles(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(select(Role).order_by(Role.role_category, Role.role_code))
    return [_to_dict(r) for r in result.scalars().all()]


@router.post("", status_code=201)
async def create_role(
    payload: RoleCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    # Enforce role_ prefix — add it if the caller omitted it
    clean = payload.role_code.strip().upper().replace(" ", "_")
    if not clean.startswith("role_"):
        clean = "role_" + clean
    exists = await db.execute(select(Role).where(Role.role_code == clean))
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Role code '{clean}' already exists")
    data = payload.model_dump()
    data["role_code"] = clean
    role = Role(**data)
    db.add(role)
    await db.commit()
    await db.refresh(role)
    return _to_dict(role)


@router.put("/{role_code}")
async def update_role(
    role_code: str,
    payload: RoleUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(Role).where(Role.role_code == role_code))
    role = result.scalar_one_or_none()
    if not role:
        raise HTTPException(404, f"Role '{role_code}' not found")
    for k, v in payload.model_dump().items():
        setattr(role, k, v)
    await db.commit()
    await db.refresh(role)
    return _to_dict(role)


@router.get("/{role_code}/users")
async def get_role_users(
    role_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all users with a flag indicating if they have this role."""
    role_r = await db.execute(select(Role).where(Role.role_code == role_code))
    role = role_r.scalar_one_or_none()
    if not role:
        raise HTTPException(404, f"Role '{role_code}' not found")

    # All users
    users_r = await db.execute(select(AppUser).order_by(AppUser.full_name))
    all_users = users_r.scalars().all()

    # Users who currently have this role
    ur_r = await db.execute(
        select(UserRole.user_id).where(UserRole.role_id == role.id)
    )
    role_user_ids = {row[0] for row in ur_r.all()}

    return [
        {
            "id":        u.id,
            "login_id":  u.login_id,
            "full_name": u.full_name,
            "is_active": u.is_active,
            "has_role":  u.id in role_user_ids,
        }
        for u in all_users
    ]


class UserAssign(BaseModel):
    user_ids: List[int]


@router.put("/{role_code}/users")
async def set_role_users(
    role_code: str,
    payload: UserAssign,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Replace all users who have this role."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    role_r = await db.execute(select(Role).where(Role.role_code == role_code))
    role = role_r.scalar_one_or_none()
    if not role:
        raise HTTPException(404, f"Role '{role_code}' not found")

    # Delete all existing assignments for this role
    await db.execute(delete(UserRole).where(UserRole.role_id == role.id))

    # Add new assignments
    for uid in set(payload.user_ids):
        db.add(UserRole(user_id=uid, role_id=role.id))

    await db.commit()
    return {"ok": True, "role_code": role_code, "user_count": len(payload.user_ids)}


@router.put("/{role_code}/toggle")
async def toggle_role(
    role_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(Role).where(Role.role_code == role_code))
    role = result.scalar_one_or_none()
    if not role:
        raise HTTPException(404, f"Role '{role_code}' not found")
    role.is_active = not role.is_active
    await db.commit()
    await db.refresh(role)
    return _to_dict(role)
