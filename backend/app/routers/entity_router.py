"""
Entity Manager — CRUD for entity_master (companies/subsidiaries per tenant).
"""
from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser
from app.models.org_models import EntityMaster

router = APIRouter(prefix="/entity", tags=["Entity Manager"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class EntityCreate(BaseModel):
    entity_code:              str
    entity_name:              str
    legal_name:               Optional[str] = None
    short_name:               Optional[str] = None
    entity_type:              str = "COMPANY"
    pan_no:                   Optional[str] = None
    gstin:                    Optional[str] = None
    phone_no:                 Optional[str] = None
    email_id:                 Optional[str] = None
    addr_line1:               Optional[str] = None
    city_name:                Optional[str] = None
    state_name:               Optional[str] = None
    pin_code:                 Optional[str] = None
    fiscal_year_start_month:  int = 4
    timezone_name:            str = "Asia/Kolkata"
    is_head_entity:           bool = False


class EntityUpdate(EntityCreate):
    entity_code: Optional[str] = None  # cannot be changed but kept optional for PUT


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _row(e: EntityMaster) -> dict:
    return {
        "entity_id":               e.entity_id,
        "tenant_id":               e.tenant_id,
        "entity_code":             e.entity_code,
        "entity_name":             e.entity_name,
        "legal_name":              e.legal_name,
        "short_name":              e.short_name,
        "entity_type":             e.entity_type,
        "pan_no":                  e.pan_no,
        "gstin":                   e.gstin,
        "phone_no":                e.phone_no,
        "email_id":                e.email_id,
        "addr_line1":              e.addr_line1,
        "city_name":               e.city_name,
        "state_name":              e.state_name,
        "pin_code":                e.pin_code,
        "fiscal_year_start_month": e.fiscal_year_start_month,
        "timezone_name":           e.timezone_name,
        "is_head_entity":          e.is_head_entity,
        "is_active":               e.is_active,
        "is_deleted":              e.is_deleted,
        "created_at":              e.created_at.isoformat() if e.created_at else None,
        "updated_at":              e.updated_at.isoformat() if e.updated_at else None,
    }


async def _get_entity(entity_id: int, db: AsyncSession) -> EntityMaster:
    result = await db.execute(
        select(EntityMaster).where(EntityMaster.entity_id == entity_id, EntityMaster.is_deleted == False)  # noqa: E712
    )
    e = result.scalar_one_or_none()
    if not e:
        raise HTTPException(404, "Entity not found")
    return e


def _default_tenant_id(user: AuthUser) -> int:
    """Return the tenant to scope by. Falls back to tenant_id=1 (Virtual Galaxy)."""
    return user.tenant_id or 1


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.get("/", summary="List entities")
async def list_entities(
    db:   AsyncSession = Depends(get_db),
    user: AuthUser     = Depends(get_current_user),
):
    q = select(EntityMaster).where(EntityMaster.is_deleted == False)  # noqa: E712
    if user.user_scope != "SUPER":
        q = q.where(EntityMaster.tenant_id == _default_tenant_id(user))
    result = await db.execute(q.order_by(EntityMaster.entity_name))
    return [_row(e) for e in result.scalars().all()]


@router.get("/{entity_id}", summary="Get one entity")
async def get_entity(
    entity_id: int,
    db:        AsyncSession = Depends(get_db),
    user:      AuthUser     = Depends(get_current_user),
):
    return _row(await _get_entity(entity_id, db))


@router.post("/", status_code=201, summary="Create entity")
async def create_entity(
    payload: EntityCreate,
    db:      AsyncSession = Depends(get_db),
    user:    AuthUser     = Depends(get_current_user),
):
    tenant_id = _default_tenant_id(user)
    entity = EntityMaster(
        tenant_id               = tenant_id,
        entity_code             = payload.entity_code.upper(),
        entity_name             = payload.entity_name,
        legal_name              = payload.legal_name,
        short_name              = payload.short_name,
        entity_type             = payload.entity_type,
        pan_no                  = payload.pan_no,
        gstin                   = payload.gstin,
        phone_no                = payload.phone_no,
        email_id                = payload.email_id,
        addr_line1              = payload.addr_line1,
        city_name               = payload.city_name,
        state_name              = payload.state_name,
        pin_code                = payload.pin_code,
        fiscal_year_start_month = payload.fiscal_year_start_month,
        timezone_name           = payload.timezone_name,
        is_head_entity          = payload.is_head_entity,
        is_active               = True,
        is_deleted              = False,
    )
    db.add(entity)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(400, f"Entity code '{payload.entity_code.upper()}' already exists")
    await db.refresh(entity)
    return _row(entity)


@router.put("/{entity_id}", summary="Update entity")
async def update_entity(
    entity_id: int,
    payload:   EntityUpdate,
    db:        AsyncSession = Depends(get_db),
    user:      AuthUser     = Depends(get_current_user),
):
    e = await _get_entity(entity_id, db)
    e.entity_name             = payload.entity_name
    e.legal_name              = payload.legal_name
    e.short_name              = payload.short_name
    e.entity_type             = payload.entity_type
    e.pan_no                  = payload.pan_no
    e.gstin                   = payload.gstin
    e.phone_no                = payload.phone_no
    e.email_id                = payload.email_id
    e.addr_line1              = payload.addr_line1
    e.city_name               = payload.city_name
    e.state_name              = payload.state_name
    e.pin_code                = payload.pin_code
    e.fiscal_year_start_month = payload.fiscal_year_start_month
    e.timezone_name           = payload.timezone_name
    e.is_head_entity          = payload.is_head_entity
    await db.commit()
    await db.refresh(e)
    return _row(e)


@router.delete("/{entity_id}", summary="Soft-delete entity")
async def delete_entity(
    entity_id: int,
    db:        AsyncSession = Depends(get_db),
    user:      AuthUser     = Depends(get_current_user),
):
    e = await _get_entity(entity_id, db)
    e.is_deleted = True
    e.is_active  = False
    await db.commit()
    return {"message": "Entity deleted"}
