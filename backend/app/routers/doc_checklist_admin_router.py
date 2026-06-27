"""
Document Checklist Admin — CRUD for checklist rules.
Security: all mutations are superuser only. Public read endpoint for authenticated users.
"""
from __future__ import annotations
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.doc_models import CfgDocChecklist

router = APIRouter(prefix="/admin/doc-checklist", tags=["Document Checklist Admin"])

DEFAULT_ALLOWED_TYPES = ["pdf", "jpg", "png", "docx", "xlsx"]


# ─── Pydantic schemas ─────────────────────────────────────────────────────────

class ChecklistCreate(BaseModel):
    checklist_code: str
    document_name: str
    description: Optional[str] = None
    table_code: str
    applicable_stage: Optional[str] = None
    is_mandatory: bool = True
    allowed_types: Optional[list] = None
    max_size_mb: float = 10.0
    is_active: bool = True
    sort_order: int = 0
    group_name: Optional[str] = None
    group_policy: Optional[str] = None


class ChecklistUpdate(BaseModel):
    checklist_code: Optional[str] = None
    document_name: Optional[str] = None
    description: Optional[str] = None
    table_code: Optional[str] = None
    applicable_stage: Optional[str] = None
    is_mandatory: Optional[bool] = None
    allowed_types: Optional[list] = None
    max_size_mb: Optional[float] = None
    is_active: Optional[bool] = None
    sort_order: Optional[int] = None
    group_name: Optional[str] = None
    group_policy: Optional[str] = None


# ─── Serializer ───────────────────────────────────────────────────────────────

def _to_dict(item: CfgDocChecklist) -> dict:
    return {
        "id":               item.id,
        "checklist_code":   item.checklist_code,
        "document_name":    item.document_name,
        "description":      item.description,
        "table_code":       item.table_code,
        "applicable_stage": item.applicable_stage,
        "is_mandatory":     item.is_mandatory,
        "allowed_types":    item.allowed_types if item.allowed_types is not None else DEFAULT_ALLOWED_TYPES,
        "max_size_mb":      item.max_size_mb,
        "is_active":        item.is_active,
        "sort_order":       item.sort_order,
        "group_name":       item.group_name,
        "group_policy":     item.group_policy,
        "created_at":       item.created_at.isoformat() if item.created_at else None,
        "updated_at":       item.updated_at.isoformat() if item.updated_at else None,
    }


# ─── Admin CRUD ───────────────────────────────────────────────────────────────

@router.get("")
async def list_rules(
    table_code: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    q = select(CfgDocChecklist)
    if table_code:
        q = q.where(CfgDocChecklist.table_code == table_code)
    q = q.order_by(CfgDocChecklist.table_code, CfgDocChecklist.sort_order, CfgDocChecklist.id)
    result = await db.execute(q)
    return [_to_dict(item) for item in result.scalars().all()]


@router.post("", status_code=201)
async def create_rule(
    body: ChecklistCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    # Validate unique checklist_code
    existing = await db.execute(
        select(CfgDocChecklist).where(CfgDocChecklist.checklist_code == body.checklist_code)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(400, f"checklist_code '{body.checklist_code}' already exists")
    item = CfgDocChecklist(**body.model_dump(), created_by=user.id)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return _to_dict(item)


@router.put("/{item_id}")
async def update_rule(
    item_id: int,
    body: ChecklistUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    item = await db.get(CfgDocChecklist, item_id)
    if not item:
        raise HTTPException(404, "Checklist rule not found")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(item, k, v)
    await db.commit()
    await db.refresh(item)
    return _to_dict(item)


@router.delete("/{item_id}", status_code=204)
async def delete_rule(
    item_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    item = await db.get(CfgDocChecklist, item_id)
    if not item:
        raise HTTPException(404, "Checklist rule not found")
    await db.delete(item)
    await db.commit()


# ─── Public read (all authenticated users) ────────────────────────────────────

@router.get("/public/{table_code}")
async def public_rules(
    table_code: str,
    stage: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return active checklist rules for a form, optionally filtered by stage."""
    q = (
        select(CfgDocChecklist)
        .where(
            CfgDocChecklist.table_code == table_code,
            CfgDocChecklist.is_active == True,  # noqa: E712
        )
    )
    if stage and stage != "ALL":
        q = q.where(
            or_(
                CfgDocChecklist.applicable_stage == None,  # noqa: E711
                CfgDocChecklist.applicable_stage == stage,
                CfgDocChecklist.applicable_stage == "ALL",
            )
        )
    q = q.order_by(CfgDocChecklist.sort_order, CfgDocChecklist.id)
    result = await db.execute(q)
    return [_to_dict(item) for item in result.scalars().all()]
