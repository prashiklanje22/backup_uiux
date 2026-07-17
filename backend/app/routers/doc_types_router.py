from __future__ import annotations
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgDocType

router = APIRouter(prefix="/admin/doc-types", tags=["Doc Types"])


# ─── Pydantic Schemas ─────────────────────────────────────────────────────────

class DocTypeCreate(BaseModel):
    doc_type_code: str
    doc_type_name: str
    description: Optional[str] = None
    category: Optional[str] = None
    compress_on_upload: bool = False
    compression_level: str = "LIGHT"
    keep_original: bool = True
    encrypt_on_upload: bool = False
    allowed_formats: Optional[List[str]] = None
    max_size_mb: float = 10.0
    is_active: bool = True
    sort_order: int = 0


class DocTypeUpdate(BaseModel):
    doc_type_name: str
    description: Optional[str] = None
    category: Optional[str] = None
    compress_on_upload: bool = False
    compression_level: str = "LIGHT"
    keep_original: bool = True
    encrypt_on_upload: bool = False
    allowed_formats: Optional[List[str]] = None
    max_size_mb: float = 10.0
    is_active: bool = True
    sort_order: int = 0


# ─── Serializer ──────────────────────────────────────────────────────────────

def _dt(row: CfgDocType) -> dict:
    return {
        "id":                row.id,
        "doc_type_code":     row.doc_type_code,
        "doc_type_name":     row.doc_type_name,
        "description":       row.description,
        "category":          row.category,
        "compress_on_upload": row.compress_on_upload,
        "compression_level": row.compression_level,
        "keep_original":     row.keep_original,
        "encrypt_on_upload": getattr(row, "encrypt_on_upload", False),
        "allowed_formats":   row.allowed_formats or [],
        "max_size_mb":       row.max_size_mb,
        "is_active":         row.is_active,
        "sort_order":        row.sort_order,
        "created_at":        row.created_at.isoformat() if row.created_at else None,
        "updated_at":        row.updated_at.isoformat() if row.updated_at else None,
    }


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("")
async def list_doc_types(
    include_inactive: bool = False,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all document types."""
    q = select(CfgDocType).order_by(CfgDocType.sort_order, CfgDocType.doc_type_name)
    if not include_inactive:
        q = q.where(CfgDocType.is_active == True)  # noqa: E712
    result = await db.execute(q)
    return [_dt(r) for r in result.scalars().all()]


@router.post("", status_code=201)
async def create_doc_type(
    payload: DocTypeCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Create a new document type."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    exists = await db.execute(
        select(CfgDocType).where(CfgDocType.doc_type_code == payload.doc_type_code.upper())
    )
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Doc type code '{payload.doc_type_code}' already exists")
    dt = CfgDocType(
        doc_type_code=payload.doc_type_code.upper(),
        doc_type_name=payload.doc_type_name,
        description=payload.description,
        category=payload.category or None,
        compress_on_upload=payload.compress_on_upload,
        compression_level=payload.compression_level,
        keep_original=payload.keep_original,
        encrypt_on_upload=payload.encrypt_on_upload,
        allowed_formats=payload.allowed_formats,
        max_size_mb=payload.max_size_mb,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(dt)
    await db.commit()
    await db.refresh(dt)
    return _dt(dt)


@router.put("/{code}")
async def update_doc_type(
    code: str,
    payload: DocTypeUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update a document type."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(
        select(CfgDocType).where(CfgDocType.doc_type_code == code.upper())
    )
    dt = result.scalar_one_or_none()
    if not dt:
        raise HTTPException(404, f"Doc type '{code}' not found")
    dt.doc_type_name = payload.doc_type_name
    dt.description = payload.description
    dt.category = payload.category or None
    dt.compress_on_upload = payload.compress_on_upload
    dt.compression_level = payload.compression_level
    dt.keep_original = payload.keep_original
    dt.encrypt_on_upload = payload.encrypt_on_upload
    dt.allowed_formats = payload.allowed_formats
    dt.max_size_mb = payload.max_size_mb
    dt.is_active = payload.is_active
    dt.sort_order = payload.sort_order
    await db.commit()
    await db.refresh(dt)
    return _dt(dt)


@router.delete("/{code}", status_code=204)
async def delete_doc_type(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Delete a document type."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(
        select(CfgDocType).where(CfgDocType.doc_type_code == code.upper())
    )
    dt = result.scalar_one_or_none()
    if not dt:
        raise HTTPException(404, f"Doc type '{code}' not found")
    await db.delete(dt)
    await db.commit()
