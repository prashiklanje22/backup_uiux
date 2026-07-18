"""
Document Series — admin CRUD + counter management.
"""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from pydantic import BaseModel, field_validator

from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser
from app.models.org_models import DocSeries, DocSeriesCounter

router = APIRouter(prefix="/doc-series", tags=["Document Series"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class DocSeriesIn(BaseModel):
    tenant_id:            Optional[int]  = None   # admin can assign to a specific tenant
    series_name:          Optional[str]  = None
    trans_type_code:      Optional[str]  = None
    form_code:            Optional[str]  = None
    prefix:               str
    separator:            str            = "/"
    zero_padding:         int            = 5
    start_from:           int            = 1
    reset_period:         str
    fy_start_month:       int            = 4
    reset_day:            int            = 1
    include_period_in_no: bool           = True
    period_format:        str            = "YYYY-MM"
    custom_field_code:    Optional[str]  = None
    custom_field_position:Optional[str]  = None
    scope_level:          str            = "TENANT"
    scope_entity_id:      Optional[int]  = None
    scope_branch_id:      Optional[int]  = None
    target_column:        Optional[str]  = None
    is_active:            bool           = True

    @field_validator("prefix")
    @classmethod
    def _prefix_max_3(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Prefix is required")
        if len(v) > 3:
            raise ValueError("Prefix must be at most 3 characters")
        return v


# ─── Serialiser ───────────────────────────────────────────────────────────────

def _series_row(s: DocSeries, max_used: int | None = None) -> dict:
    return {
        "id":                   s.id,
        "tenant_id":            s.tenant_id,
        "series_name":          s.series_name,
        "trans_type_code":      s.trans_type_code,
        "form_code":            s.form_code,
        "prefix":               s.prefix,
        "separator":            s.separator,
        "zero_padding":         s.zero_padding,
        "start_from":           s.start_from,
        "reset_period":         s.reset_period,
        "fy_start_month":       s.fy_start_month,
        "reset_day":            s.reset_day,
        "include_period_in_no": s.include_period_in_no,
        "period_format":        s.period_format,
        "custom_field_code":    s.custom_field_code,
        "custom_field_position":s.custom_field_position,
        "scope_level":          s.scope_level,
        "scope_entity_id":      s.scope_entity_id,
        "scope_branch_id":      s.scope_branch_id,
        "target_column":        s.target_column,
        "is_locked":            s.is_locked,
        "is_active":            s.is_active,
        "max_used":             max_used,
        "created_at":           s.created_at.isoformat() if s.created_at else None,
        "updated_at":           s.updated_at.isoformat() if s.updated_at else None,
    }


# ─── List ─────────────────────────────────────────────────────────────────────

@router.get("")
async def list_series(
    form_code:   Optional[str]  = None,
    scope_level: Optional[str]  = None,
    is_active:   Optional[bool] = None,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    q = select(DocSeries)
    if _cu.tenant_id is not None:
        q = q.where(DocSeries.tenant_id == _cu.tenant_id)
    if form_code:
        q = q.where(DocSeries.form_code == form_code)
    if scope_level:
        q = q.where(DocSeries.scope_level == scope_level)
    if is_active is not None:
        q = q.where(DocSeries.is_active == is_active)
    q = q.order_by(DocSeries.form_code, DocSeries.scope_level, DocSeries.id)
    result = await db.execute(q)
    series_list = result.scalars().all()

    # Batch-fetch max used (last_value from latest counter per series)
    if series_list:
        ids = [s.id for s in series_list]
        ctr_result = await db.execute(text("""
            SELECT DISTINCT ON (series_id) series_id, seq_name
            FROM doc_series_counter
            WHERE series_id = ANY(:ids)
            ORDER BY series_id, period_key DESC
        """), {"ids": ids})
        latest_counters = {r.series_id: r.seq_name for r in ctr_result.all()}

        max_used_map: dict[int, int | None] = {}
        for sid, seq_name in latest_counters.items():
            try:
                r = await db.execute(text(f'SELECT last_value FROM "{seq_name}"'))
                max_used_map[sid] = r.scalar()
            except Exception:
                max_used_map[sid] = None
    else:
        max_used_map = {}

    return [_series_row(s, max_used_map.get(s.id)) for s in series_list]


# ─── Create ───────────────────────────────────────────────────────────────────

@router.post("", status_code=201)
async def create_series(
    body: DocSeriesIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    # Superadmin can assign series to a specific tenant via body.tenant_id
    # Regular users always inherit their own tenant_id
    effective_tenant = body.tenant_id if _cu.is_superuser and body.tenant_id else _cu.tenant_id
    data = body.model_dump()
    data.pop("tenant_id")   # remove from kwargs — we set it explicitly
    s = DocSeries(tenant_id=effective_tenant, **data)
    db.add(s)
    await db.commit()
    await db.refresh(s)
    # Flush the resolve cache so a form that was looked up before this series
    # existed (and cached a miss) picks it up immediately.
    from app.services.doc_series_service import invalidate_series_cache
    invalidate_series_cache(s.form_code)
    return _series_row(s)


# ─── Get ──────────────────────────────────────────────────────────────────────

@router.get("/{series_id}")
async def get_series(
    series_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    s = await _get_or_404(db, series_id, _cu.tenant_id)
    return _series_row(s)


# ─── Update (locked series: only is_active allowed) ──────────────────────────

@router.put("/{series_id}")
async def update_series(
    series_id: int,
    body: DocSeriesIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    from app.services.doc_series_service import invalidate_series_cache
    s = await _get_or_404(db, series_id, _cu.tenant_id)

    if s.is_locked:
        # Locked series: only allow toggling is_active
        s.is_active = body.is_active
    else:
        for k, v in body.model_dump().items():
            setattr(s, k, v)

    await db.commit()
    await db.refresh(s)
    invalidate_series_cache(s.form_code)
    return _series_row(s)


# ─── Delete ───────────────────────────────────────────────────────────────────

@router.delete("/{series_id}", status_code=204)
async def delete_series(
    series_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from app.services.doc_series_service import invalidate_series_cache
    s = await _get_or_404(db, series_id, _cu.tenant_id)
    form_code = s.form_code
    await db.delete(s)
    await db.commit()
    invalidate_series_cache(form_code)


# ─── Counters ─────────────────────────────────────────────────────────────────

@router.get("/{series_id}/counters")
async def list_counters(
    series_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    await _get_or_404(db, series_id, _cu.tenant_id)
    result = await db.execute(
        select(DocSeriesCounter)
        .where(DocSeriesCounter.series_id == series_id)
        .order_by(DocSeriesCounter.period_key.desc())
    )
    counters = result.scalars().all()

    rows = []
    for c in counters:
        last_value = None
        try:
            r = await db.execute(text(f'SELECT last_value FROM "{c.seq_name}"'))
            last_value = r.scalar()
        except Exception:
            pass
        rows.append({
            "id":           c.id,
            "series_id":    c.series_id,
            "period_key":   c.period_key,
            "seq_name":     c.seq_name,
            "last_value":   last_value,
            "reset_at":     c.reset_at.isoformat() if c.reset_at else None,
            "reset_reason": c.reset_reason,
            "created_at":   c.created_at.isoformat() if c.created_at else None,
        })
    return rows


# ─── Reset counter ────────────────────────────────────────────────────────────

@router.post("/{series_id}/counters/{period_key}/reset", status_code=200)
async def reset_counter(
    series_id:  int,
    period_key: str,
    reason:     str = "",
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from datetime import datetime, timezone
    from app.services.doc_series_service import _seq_name_cache, _seq_name_lock

    s = await _get_or_404(db, series_id, _cu.tenant_id)

    result = await db.execute(
        select(DocSeriesCounter).where(
            DocSeriesCounter.series_id == series_id,
            DocSeriesCounter.period_key == period_key,
        )
    )
    counter = result.scalars().first()
    if not counter:
        raise HTTPException(404, "Counter not found for this period")

    await db.execute(text(f'DROP SEQUENCE IF EXISTS "{counter.seq_name}"'))
    await db.execute(text(f'CREATE SEQUENCE "{counter.seq_name}" START {s.start_from} CACHE 1'))

    counter.reset_at = datetime.now(timezone.utc)
    counter.reset_reason = reason or None
    await db.commit()

    with _seq_name_lock:
        _seq_name_cache.pop((series_id, period_key), None)

    return {"ok": True, "seq_name": counter.seq_name}


# ─── Preview next number ──────────────────────────────────────────────────────

@router.get("/{series_id}/preview")
async def preview_number(
    series_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from app.services.doc_series_service import preview_next_number
    await _get_or_404(db, series_id, _cu.tenant_id)
    preview = await preview_next_number(db, series_id)
    return {"preview": preview}


# ─── Meta: tenants (superadmin only) ─────────────────────────────────────────

@router.get("/meta/tenants")
async def list_tenants(
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from app.models.org_models import TenantMaster
    result = await db.execute(
        select(TenantMaster.tenant_id, TenantMaster.tenant_name, TenantMaster.tenant_code)
        .where(TenantMaster.tenant_status == "ACTIVE")
        .order_by(TenantMaster.tenant_name)
    )
    return [
        {"tenant_id": r.tenant_id, "tenant_name": r.tenant_name, "tenant_code": r.tenant_code}
        for r in result.all()
    ]


# ─── Meta: columns ────────────────────────────────────────────────────────────

@router.get("/meta/columns")
async def list_form_columns(
    form_code: str,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from app.models.config_models import CfgGenColumn

    # 1) Physical string columns (present only once the form's table is generated)
    table_name = f"form_{form_code}"
    db_cols_result = await db.execute(text("""
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name   = :tname
          AND data_type IN ('character varying','text','character','name')
        ORDER BY ordinal_position
    """), {"tname": table_name})
    db_cols = {r.column_name: r.data_type for r in db_cols_result.all()}

    # 2) Configured columns (source of truth — works even before generation)
    cfg_result = await db.execute(
        select(CfgGenColumn.column_code, CfgGenColumn.column_label, CfgGenColumn.data_type)
        .where(CfgGenColumn.table_code == form_code)
    )
    labels: dict[str, str] = {}
    cfg_string_cols: dict[str, str] = {}
    _STRING_TYPES = {"VARCHAR", "TEXT", "STRING", "CHAR", "CHARACTER", "ENCRYPTED"}
    for r in cfg_result.all():
        labels[r.column_code] = r.column_label
        if (r.data_type or "").upper() in _STRING_TYPES:
            cfg_string_cols[r.column_code] = "VARCHAR"

    def _label(col: str) -> str:
        return labels.get(col) or col.replace("_", " ").title()

    # Merge — physical columns first (in table order), then any config-only string
    # columns not yet materialised. Deduped by column_code.
    merged: dict[str, str] = {}
    for col, dt in db_cols.items():
        merged[col] = "VARCHAR" if dt == "character varying" else "TEXT"
    for col, dt in cfg_string_cols.items():
        merged.setdefault(col, dt)

    return [
        {"column_code": col, "column_label": _label(col), "data_type": dt}
        for col, dt in merged.items()
    ]


# ─── Meta: forms ─────────────────────────────────────────────────────────────

@router.get("/meta/forms")
async def list_available_forms(
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from app.models.config_models import CfgGenTable
    result = await db.execute(
        select(CfgGenTable.table_code, CfgGenTable.display_name, CfgGenTable.module_code)
        .order_by(CfgGenTable.module_code, CfgGenTable.display_name)
    )
    return [
        {"form_code": r.table_code, "display_name": r.display_name, "module_code": r.module_code}
        for r in result.all()
    ]


# ─── Helper ───────────────────────────────────────────────────────────────────

async def _get_or_404(db: AsyncSession, series_id: int, tenant_id: Optional[int]) -> DocSeries:
    q = select(DocSeries).where(DocSeries.id == series_id)
    if tenant_id is not None:
        q = q.where(DocSeries.tenant_id == tenant_id)
    result = await db.execute(q)
    s = result.scalars().first()
    if not s:
        raise HTTPException(404, "Series not found")
    return s
