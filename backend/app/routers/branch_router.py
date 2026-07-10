"""
Branch Manager — CRUD for branch_master (branches per entity/tenant).
"""
from __future__ import annotations
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser
from app.models.org_models import BranchMaster

router = APIRouter(prefix="/branch", tags=["Branch Manager"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class BranchCreate(BaseModel):
    entity_id:         Optional[int] = None  # omit to auto-fill from JWT for entity-scope users
    branch_code:       str
    branch_name:       str
    branch_short_name: Optional[str] = None
    branch_type:       str = "BRANCH"
    parent_branch_id:  Optional[int] = None
    is_head_office:    bool = False
    phone_no:          Optional[str] = None
    email_id:          Optional[str] = None
    addr_line1:        Optional[str] = None
    city_name:         Optional[str] = None
    state_name:        Optional[str] = None
    pin_code:          Optional[str] = None
    manager_name:      Optional[str] = None


class BranchUpdate(BranchCreate):
    branch_code: Optional[str] = None


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _row(b: BranchMaster) -> dict:
    return {
        "branch_id":         b.branch_id,
        "tenant_id":         b.tenant_id,
        "entity_id":         b.entity_id,
        "branch_code":       b.branch_code,
        "branch_name":       b.branch_name,
        "branch_short_name": b.branch_short_name,
        "branch_type":       b.branch_type,
        "parent_branch_id":  b.parent_branch_id,
        "is_head_office":    b.is_head_office,
        "phone_no":          b.phone_no,
        "email_id":          b.email_id,
        "addr_line1":        b.addr_line1,
        "city_name":         b.city_name,
        "state_name":        b.state_name,
        "pin_code":          b.pin_code,
        "manager_name":      b.manager_name,
        "is_active":         b.is_active,
        "is_deleted":        b.is_deleted,
        "created_at":        b.created_at.isoformat() if b.created_at else None,
        "updated_at":        b.updated_at.isoformat() if b.updated_at else None,
    }


async def _get_branch(branch_id: int, db: AsyncSession) -> BranchMaster:
    result = await db.execute(
        select(BranchMaster).where(BranchMaster.branch_id == branch_id, BranchMaster.is_deleted == False)  # noqa: E712
    )
    b = result.scalar_one_or_none()
    if not b:
        raise HTTPException(404, "Branch not found")
    return b


def _default_tenant_id(user: AuthUser) -> int:
    return user.tenant_id or 1


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.get("/", summary="List branches")
async def list_branches(
    entity_id: Optional[int] = None,
    db:        AsyncSession  = Depends(get_db),
    user:      AuthUser      = Depends(get_current_user),
):
    q = select(BranchMaster).where(BranchMaster.is_deleted == False)  # noqa: E712

    if user.user_scope == "BRANCH":
        # Allow the caller to request all branches for their own entity
        # (e.g. the Access Control Branches tab needs to show sibling branches)
        if entity_id and user.entity_id and entity_id == user.entity_id:
            q = q.where(BranchMaster.entity_id == entity_id)
        else:
            q = q.where(BranchMaster.branch_id == user.branch_id)
    elif user.user_scope == "ENTITY":
        q = q.where(BranchMaster.entity_id == user.entity_id)
    else:
        # SUPER — filter by tenant, then optionally by entity
        q = q.where(BranchMaster.tenant_id == _default_tenant_id(user))
        if entity_id:
            q = q.where(BranchMaster.entity_id == entity_id)

    result = await db.execute(q.order_by(BranchMaster.branch_name))
    return [_row(b) for b in result.scalars().all()]


@router.get("/{branch_id}", summary="Get one branch")
async def get_branch(
    branch_id: int,
    db:        AsyncSession = Depends(get_db),
    user:      AuthUser     = Depends(get_current_user),
):
    return _row(await _get_branch(branch_id, db))


@router.post("/", status_code=201, summary="Create branch")
async def create_branch(
    payload: BranchCreate,
    db:      AsyncSession = Depends(get_db),
    user:    AuthUser     = Depends(get_current_user),
):
    tenant_id = _default_tenant_id(user)
    # For ENTITY-scope users, derive entity_id from JWT; super admin must supply it
    effective_entity_id = payload.entity_id or user.entity_id
    if not effective_entity_id:
        raise HTTPException(422, "entity_id is required")
    branch = BranchMaster(
        tenant_id         = tenant_id,
        entity_id         = effective_entity_id,
        branch_code       = payload.branch_code.upper(),
        branch_name       = payload.branch_name,
        branch_short_name = payload.branch_short_name,
        branch_type       = payload.branch_type,
        parent_branch_id  = payload.parent_branch_id,
        is_head_office    = payload.is_head_office,
        phone_no          = payload.phone_no,
        email_id          = payload.email_id,
        addr_line1        = payload.addr_line1,
        city_name         = payload.city_name,
        state_name        = payload.state_name,
        pin_code          = payload.pin_code,
        manager_name      = payload.manager_name,
        is_active         = True,
        is_deleted        = False,
    )
    db.add(branch)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(400, f"Branch code '{payload.branch_code.upper()}' already exists for this entity")
    await db.refresh(branch)
    return _row(branch)


@router.put("/{branch_id}", summary="Update branch")
async def update_branch(
    branch_id: int,
    payload:   BranchUpdate,
    db:        AsyncSession = Depends(get_db),
    user:      AuthUser     = Depends(get_current_user),
):
    b = await _get_branch(branch_id, db)
    if payload.entity_id is not None:
        b.entity_id = payload.entity_id
    b.branch_name       = payload.branch_name
    b.branch_short_name = payload.branch_short_name
    b.branch_type       = payload.branch_type
    b.parent_branch_id  = payload.parent_branch_id
    b.is_head_office    = payload.is_head_office
    b.phone_no          = payload.phone_no
    b.email_id          = payload.email_id
    b.addr_line1        = payload.addr_line1
    b.city_name         = payload.city_name
    b.state_name        = payload.state_name
    b.pin_code          = payload.pin_code
    b.manager_name      = payload.manager_name
    await db.commit()
    await db.refresh(b)
    return _row(b)


@router.delete("/{branch_id}", summary="Soft-delete branch")
async def delete_branch(
    branch_id: int,
    db:        AsyncSession = Depends(get_db),
    user:      AuthUser     = Depends(get_current_user),
):
    b = await _get_branch(branch_id, db)
    b.is_deleted = True
    b.is_active  = False
    await db.commit()
    return {"message": "Branch deleted"}
