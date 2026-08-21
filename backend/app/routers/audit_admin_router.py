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
from app.models.config_models import CfgGenTable

router = APIRouter(prefix="/admin/audit", tags=["Audit Trail Admin"])

_LEVELS = {"LOW", "MID", "FORENSIC"}


class AuditConfigUpsert(BaseModel):
    is_enabled: bool = True
    audit_level: str = "MID"          # LOW | MID | FORENSIC
    capture_field_changes: bool = True
    capture_stage_changes: bool = True
    capture_doc_events: bool = True
    retention_days: Optional[int] = None


def _cfg(c: CfgAuditConfig) -> dict:
    return {
        "id":                   c.id,
        "table_code":           c.table_code,
        "is_enabled":           c.is_enabled,
        "audit_level":          (getattr(c, "audit_level", None) or "MID"),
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
    data = body.model_dump()
    lvl = (data.get("audit_level") or "MID").upper()
    data["audit_level"] = lvl if lvl in _LEVELS else "MID"
    if cfg:
        for k, v in data.items():
            setattr(cfg, k, v)
    else:
        cfg = CfgAuditConfig(table_code=table_code, **data)
        db.add(cfg)
    await db.commit()
    await db.refresh(cfg)
    return _cfg(cfg)


# ─── Log viewer ───────────────────────────────────────────────────────────────

@router.get("/logs")
async def list_logs(
    table_code: Optional[str] = None,
    module_code: Optional[str] = None,
    record_id: Optional[int] = None,
    action: Optional[str] = None,
    date_from: Optional[str] = None,   # ISO date/datetime (inclusive)
    date_to: Optional[str] = None,     # ISO date/datetime (inclusive; whole day if date-only)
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
    elif module_code:
        # all forms in the module (aligned to Form Designer's cfg_gen_tables)
        q = q.where(AuditLog.table_code.in_(
            select(CfgGenTable.table_code).where(CfgGenTable.module_code == module_code)
        ))
    if record_id is not None:
        q = q.where(AuditLog.record_id == record_id)
    if action:
        q = q.where(AuditLog.action == action)

    def _parse(s: str, end: bool):
        try:
            if len(s) == 10:  # date only (YYYY-MM-DD)
                d = datetime.fromisoformat(s)
                return d.replace(hour=23, minute=59, second=59, microsecond=999999) if end else d.replace(hour=0, minute=0, second=0, microsecond=0)
            return datetime.fromisoformat(s)
        except (ValueError, TypeError):
            return None

    if date_from and date_to:
        d_f = _parse(date_from, end=False)
        d_t = _parse(date_to, end=True)
        if d_f is not None and d_t is not None and d_f > d_t:
            return []

    if date_from:
        d = _parse(date_from, end=False)
        if d is not None:
            q = q.where(AuditLog.changed_at >= d)
    if date_to:
        d = _parse(date_to, end=True)
        if d is not None:
            q = q.where(AuditLog.changed_at <= d)

    q = q.order_by(desc(AuditLog.changed_at)).offset(offset).limit(limit)
    result = await db.execute(q)
    return [_log(r) for r in result.scalars().all()]


@router.get("/logs/{log_id}")
async def get_log_by_id(
    log_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(select(AuditLog).where(AuditLog.id == log_id))
    log = result.scalar_one_or_none()
    if not log:
        raise HTTPException(404, detail="Audit log not found")
    return _log(log)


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
