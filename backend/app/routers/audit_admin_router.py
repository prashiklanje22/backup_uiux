"""
Audit Trail Admin — config CRUD + log viewer.
"""
from __future__ import annotations
from typing import Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, desc
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.audit_models import CfgAuditConfig, AuditLog

router = APIRouter(prefix="/admin/audit", tags=["Audit Trail Admin"])


class AuditConfigUpsert(BaseModel):
    is_enabled: bool = True
    capture_field_changes: bool = True
    capture_stage_changes: bool = True
    capture_doc_events: bool = True
    retention_days: Optional[int] = None


def _cfg(c: CfgAuditConfig) -> dict:
    return {
        "id":                   c.id,
        "table_code":           c.table_code,
        "is_enabled":           c.is_enabled,
        "capture_field_changes": c.capture_field_changes,
        "capture_stage_changes": c.capture_stage_changes,
        "capture_doc_events":   c.capture_doc_events,
        "retention_days":       c.retention_days,
        "updated_at":           c.updated_at.isoformat() if c.updated_at else None,
    }


def _log(l: AuditLog) -> dict:
    return {
        "id":             l.id,
        "table_code":     l.table_code,
        "record_id":      l.record_id,
        "action":         l.action,
        "changed_by_id":  l.changed_by_id,
        "changed_by_name": l.changed_by_name,
        "changed_at":     l.changed_at.isoformat() if l.changed_at else None,
        "stage_from":     l.stage_from,
        "stage_to":       l.stage_to,
        "changes":        l.changes,
        "ip_address":     l.ip_address,
        "remarks":        l.remarks,
    }


# ─── Config endpoints ─────────────────────────────────────────────────────────

@router.get("/configs")
async def list_configs(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    result = await db.execute(select(CfgAuditConfig).order_by(CfgAuditConfig.table_code))
    return [_cfg(c) for c in result.scalars().all()]


@router.put("/configs/{table_code}")
async def upsert_config(
    table_code: str,
    body: AuditConfigUpsert,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    result = await db.execute(
        select(CfgAuditConfig).where(CfgAuditConfig.table_code == table_code)
    )
    cfg = result.scalar_one_or_none()
    if cfg:
        for k, v in body.model_dump().items():
            setattr(cfg, k, v)
    else:
        cfg = CfgAuditConfig(table_code=table_code, **body.model_dump())
        db.add(cfg)
    await db.commit()
    await db.refresh(cfg)
    return _cfg(cfg)


# ─── Log viewer ───────────────────────────────────────────────────────────────

@router.get("/logs")
async def list_logs(
    table_code: Optional[str] = None,
    record_id: Optional[int] = None,
    action: Optional[str] = None,
    limit: int = Query(50, le=200),
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    q = select(AuditLog)
    if table_code:
        q = q.where(AuditLog.table_code == table_code)
    if record_id is not None:
        q = q.where(AuditLog.record_id == record_id)
    if action:
        q = q.where(AuditLog.action == action)
    q = q.order_by(desc(AuditLog.changed_at)).offset(offset).limit(limit)
    result = await db.execute(q)
    return [_log(r) for r in result.scalars().all()]


# ─── Stats ────────────────────────────────────────────────────────────────────

@router.get("/stats")
async def audit_stats(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    total = (await db.execute(select(func.count()).select_from(AuditLog))).scalar() or 0
    enabled = (await db.execute(
        select(func.count()).select_from(CfgAuditConfig)
        .where(CfgAuditConfig.is_enabled == True)  # noqa: E712
    )).scalar() or 0
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_count = (await db.execute(
        select(func.count()).select_from(AuditLog).where(AuditLog.changed_at >= today)
    )).scalar() or 0
    return {"total_events": total, "enabled_forms": enabled, "events_today": today_count}
