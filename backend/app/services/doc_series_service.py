"""
Document Series Service — scalable record-number generation via PostgreSQL sequences.

Each (series_id, period_key) pair owns one PG sequence.
NEXTVAL is atomic and non-blocking — safe for 1M+ concurrent users.
"""
from __future__ import annotations

import threading
from datetime import date
from typing import Optional

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

# ─── In-memory caches (process-local, TTL managed by restart / invalidation) ──
# These avoid per-request DB hits for config that rarely changes.
_seq_name_cache: dict[tuple[int, str], str] = {}
_seq_name_lock = threading.Lock()

# Series config cache: (form_code, tenant_id, entity_id, branch_id) -> DocSeries.id
# Intentionally keyed by resolved tuple so scope priority is cached too.
_series_resolve_cache: dict[tuple, int | None] = {}
_series_cache_lock = threading.Lock()


# ─── Period computation ────────────────────────────────────────────────────────

def _monthly_bucket(today: date, reset_day: int) -> tuple[int, int]:
    """Return (year, month) of the MONTHLY bucket `today` falls in.
    The bucket rolls over on `reset_day`: before that day, `today` still
    belongs to the previous month's bucket."""
    y, m = today.year, today.month
    if reset_day and reset_day > 1 and today.day < reset_day:
        m -= 1
        if m == 0:
            m, y = 12, y - 1
    return y, m


def _compute_period_key(reset_period: str, fy_start_month: int, today: date, reset_day: int = 1) -> str:
    """Return a period key string used as the sequence bucket."""
    if reset_period == "NEVER":
        return "ALL"
    if reset_period == "MONTHLY":
        y, m = _monthly_bucket(today, reset_day)
        return f"{y}_{m:02d}"
    if reset_period == "YEARLY":
        return str(today.year)
    if reset_period == "FINANCIAL_YEAR":
        start_year = today.year if today.month >= fy_start_month else today.year - 1
        return f"{start_year}_{start_year + 1}"
    return "ALL"


def _format_period_display(reset_period: str, fy_start_month: int, period_format: str, today: date, reset_day: int = 1) -> str:
    """Return the human-readable period segment embedded in the number string."""
    if reset_period == "NEVER":
        return ""
    if reset_period == "MONTHLY":
        y, m = _monthly_bucket(today, reset_day)
        if period_format == "YYYY":
            return str(y)
        return f"{y}-{m:02d}"
    if reset_period == "YEARLY":
        return str(today.year)
    if reset_period == "FINANCIAL_YEAR":
        start_year = today.year if today.month >= fy_start_month else today.year - 1
        end_year = start_year + 1
        if period_format == "YY-YY":
            return f"{str(start_year)[2:]}-{str(end_year)[2:]}"
        if period_format == "YYYY-YYYY":
            return f"{start_year}-{end_year}"
        # default: YY-YY for financial year
        return f"{str(start_year)[2:]}-{str(end_year)[2:]}"
    return ""


# ─── Number composition ────────────────────────────────────────────────────────

def _compose_number(series, padded: str, today: date, custom_val: Optional[str] = None) -> str:
    """Assemble the final number string from prefix, optional period segment,
    an optional custom-field value pulled from the record payload, and the
    zero-padded running number — all joined by the configured separator."""
    sep = series.separator or ""
    reset_day = getattr(series, "reset_day", 1) or 1

    period_str = ""
    if series.include_period_in_no and series.reset_period != "NEVER":
        period_str = _format_period_display(
            series.reset_period, series.fy_start_month, series.period_format, today, reset_day
        )

    pos = getattr(series, "custom_field_position", None)
    cval = str(custom_val).strip() if custom_val not in (None, "") else None

    segs: list[str] = [series.prefix]
    if cval and pos == "AFTER_PREFIX":
        segs.append(cval)
    if period_str:
        segs.append(period_str)
    if cval and pos in ("AFTER_PERIOD", "BEFORE_NUMBER"):
        segs.append(cval)
    segs.append(padded)
    return sep.join(segs)


# ─── Scope resolution ─────────────────────────────────────────────────────────

async def _resolve_series(
    db: AsyncSession,
    form_code: str,
    tenant_id: int,
    entity_id: Optional[int],
    branch_id: Optional[int],
):
    """
    Return the best-matching active DocSeries for this context.
    Priority: BRANCH > ENTITY > TENANT (most specific wins).
    """
    from app.models.org_models import DocSeries

    cache_key = (form_code, tenant_id, entity_id or 0, branch_id or 0)
    with _series_cache_lock:
        if cache_key in _series_resolve_cache:
            cached_id = _series_resolve_cache[cache_key]
            if cached_id is None:
                return None

    candidates: list[tuple] = []
    if branch_id:
        candidates.append(("BRANCH", entity_id, branch_id))
    if entity_id:
        candidates.append(("ENTITY", entity_id, None))
    candidates.append(("TENANT", None, None))

    from sqlalchemy import or_

    for scope_level, eid, bid in candidates:
        # Match series belonging to this tenant OR global series (tenant_id IS NULL, created by superadmin)
        tenant_filter = or_(DocSeries.tenant_id == tenant_id, DocSeries.tenant_id.is_(None))

        q = (
            select(DocSeries)
            .where(
                DocSeries.form_code == form_code,
                tenant_filter,
                DocSeries.scope_level == scope_level,
                DocSeries.is_active.is_(True),
            )
            # Prefer tenant-specific series over global ones
            .order_by(DocSeries.tenant_id.nulls_last())
        )
        q = q.where(DocSeries.scope_entity_id == eid) if eid is not None else q.where(DocSeries.scope_entity_id.is_(None))
        q = q.where(DocSeries.scope_branch_id == bid) if bid is not None else q.where(DocSeries.scope_branch_id.is_(None))

        result = await db.execute(q)
        series = result.scalars().first()
        if series:
            with _series_cache_lock:
                _series_resolve_cache[cache_key] = series.id
            return series

    with _series_cache_lock:
        _series_resolve_cache[cache_key] = None
    return None


# ─── Sequence management ───────────────────────────────────────────────────────

async def _get_or_create_sequence(db: AsyncSession, series_id: int, period_key: str, start_from: int = 1) -> str:
    """
    Return the PG sequence name for (series_id, period_key).
    Creates the sequence and a counter record on first access per period.
    """
    from app.models.org_models import DocSeriesCounter

    cache_key = (series_id, period_key)
    with _seq_name_lock:
        if cache_key in _seq_name_cache:
            return _seq_name_cache[cache_key]

    # Check DB
    result = await db.execute(
        select(DocSeriesCounter).where(
            DocSeriesCounter.series_id == series_id,
            DocSeriesCounter.period_key == period_key,
        )
    )
    counter = result.scalars().first()

    if counter:
        with _seq_name_lock:
            _seq_name_cache[cache_key] = counter.seq_name
        return counter.seq_name

    # Create PG sequence + counter row. Postgres identifiers are capped at 63
    # chars, so hash the bucket portion when the name would be too long
    # (per-value buckets append the resolved custom value to period_key).
    seq_name = f"dseries_{series_id}_{period_key}"
    if len(seq_name) > 63:
        import hashlib
        seq_name = f"dseries_{series_id}_{hashlib.md5(period_key.encode()).hexdigest()[:20]}"
    await db.execute(text(f'CREATE SEQUENCE IF NOT EXISTS "{seq_name}" START {start_from} CACHE 1'))
    db.add(DocSeriesCounter(series_id=series_id, period_key=period_key, seq_name=seq_name))
    await db.commit()

    with _seq_name_lock:
        _seq_name_cache[cache_key] = seq_name
    return seq_name


# ─── Public API ───────────────────────────────────────────────────────────────

async def get_next_number(
    db: AsyncSession,
    form_code: str,
    tenant_id: int,
    entity_id: Optional[int] = None,
    branch_id: Optional[int] = None,
    today: Optional[date] = None,
) -> Optional[str]:
    """
    Generate and return the next record number for a form submission.
    Returns None if no active series is configured for this context.
    """
    series = await _resolve_series(db, form_code, tenant_id, entity_id, branch_id)
    if not series:
        return None

    if today is None:
        today = date.today()

    period_key = _compute_period_key(series.reset_period, series.fy_start_month, today, getattr(series, "reset_day", 1))
    seq_name = await _get_or_create_sequence(db, series.id, period_key, series.start_from)

    result = await db.execute(text(f'SELECT NEXTVAL(\'"{seq_name}"\')'))
    next_val: int = result.scalar()

    padded = str(next_val).zfill(series.zero_padding)
    return _compose_number(series, padded, today)


async def preview_next_number(
    db: AsyncSession,
    series_id: int,
    today: Optional[date] = None,
) -> str:
    """
    Preview what the NEXT number would be WITHOUT consuming it.
    Uses CURRVAL if the sequence exists, or shows 1 if not yet started.
    """
    from app.models.org_models import DocSeries, DocSeriesCounter

    if today is None:
        today = date.today()

    result = await db.execute(select(DocSeries).where(DocSeries.id == series_id))
    series = result.scalars().first()
    if not series:
        return "—"

    period_key = _compute_period_key(series.reset_period, series.fy_start_month, today, getattr(series, "reset_day", 1))
    next_val = 1

    ctr = await db.execute(
        select(DocSeriesCounter).where(
            DocSeriesCounter.series_id == series_id,
            DocSeriesCounter.period_key == period_key,
        )
    )
    counter = ctr.scalars().first()
    if counter:
        try:
            r = await db.execute(text(f"SELECT last_value FROM \"{counter.seq_name}\""))
            last = r.scalar()
            next_val = (last or 0) + 1
        except Exception:
            next_val = 1

    padded = str(next_val).zfill(series.zero_padding)

    # Preview has no record — show a placeholder for the custom field, if configured
    custom_placeholder = None
    if getattr(series, "custom_field_code", None):
        custom_placeholder = f"‹{series.custom_field_code}›"
    return _compose_number(series, padded, today, custom_placeholder)


# Column the number falls back to when the admin didn't pick a target column
DEFAULT_TARGET_COLUMN = "record_number"

# ─── Custom-field value resolution (FK → code, else raw) ────────────────────────
import re as _re
_ref_target_cache: dict[tuple, "str | None"] = {}


def _safe_ident(name) -> bool:
    """Only allow plain SQL identifiers (guards the dynamic ref lookup)."""
    return bool(name) and _re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", str(name)) is not None


def _sanitize_bucket(val) -> str:
    """Turn an arbitrary custom value into a safe, short sequence-bucket token."""
    s = _re.sub(r"[^A-Za-z0-9]+", "_", str(val)).strip("_").upper()
    return s[:30] or "NA"


async def _ref_target_for(db: AsyncSession, form_code: str, column_code: str):
    """Referenced table for a form column (from its field config), cached."""
    key = (form_code, column_code)
    if key in _ref_target_cache:
        return _ref_target_cache[key]
    tgt = None
    try:
        tgt = (await db.execute(
            text("SELECT ref_target FROM cfg_gen_columns WHERE table_code=:t AND column_code=:c"),
            {"t": form_code, "c": column_code},
        )).scalar()
    except Exception:
        tgt = None
    _ref_target_cache[key] = tgt
    return tgt


async def _resolve_custom_value(db: AsyncSession, series, record, form_code: str):
    """Resolve the series' custom field to a string value.
    Reference column + custom_field_ref_column → look up the referenced table's
    column (e.g. office_id → office_code) via one indexed PK lookup. Otherwise
    use the record's raw column value. Returns None when nothing is configured."""
    cfc = getattr(series, "custom_field_code", None)
    if not cfc:
        return None
    raw = getattr(record, cfc, None)
    if raw in (None, ""):
        return None
    ref_col = getattr(series, "custom_field_ref_column", None)
    if ref_col and _safe_ident(ref_col):
        ref_target = await _ref_target_for(db, form_code, cfc)
        if _safe_ident(ref_target):
            try:
                v = (await db.execute(
                    text(f'SELECT "{ref_col}" FROM "{ref_target}" WHERE id = :id'),
                    {"id": raw},
                )).scalar()
                if v not in (None, ""):
                    return str(v)
            except Exception:
                pass
    return str(raw)


async def _max_plus_one(db: AsyncSession, series, record, form_code: str, custom_val) -> "int | None":
    """MAX+1 numbering: read the highest existing value in the series' target column
    from the form's physical table (scoped to the current bucket if a ref column is set)
    and return that value + 1 — floored at series.start_from. Race-safe within the
    calling transaction via pg_advisory_xact_lock keyed by (series_id, bucket)."""
    tbl_row = (await db.execute(
        text("SELECT source_tables FROM cfg_gen_tables WHERE table_code = :t"),
        {"t": form_code},
    )).mappings().first()
    if not tbl_row or not tbl_row["source_tables"]:
        return None
    db_table = tbl_row["source_tables"][0]
    if not _safe_ident(db_table):
        return None

    target_column = series.target_column or DEFAULT_TARGET_COLUMN
    if not _safe_ident(target_column):
        return None

    # Advisory transaction lock — serializes concurrent inserts in the same bucket
    # without touching the physical table. Released automatically at COMMIT/ROLLBACK.
    bucket = _sanitize_bucket(custom_val) if custom_val is not None else "GLOBAL"
    lock_key = f"docseries:{series.id}:{bucket}"
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": lock_key})

    # Bucket scope: when the series has a Referenced Column, MAX is computed within
    # the rows that share the same custom-field value as the incoming record.
    where_sql = "TRUE"
    params: dict = {}
    cfc = getattr(series, "custom_field_code", None)
    if cfc and _safe_ident(cfc) and hasattr(record, cfc):
        raw = getattr(record, cfc, None)
        if raw not in (None, ""):
            where_sql = f'"{cfc}" = :v'
            params["v"] = raw

    # NULLIF handles legacy empty strings; ::bigint fails loudly if the column is polluted.
    q = text(
        f'SELECT COALESCE(MAX(NULLIF("{target_column}", \'\')::bigint), 0) '
        f'FROM {db_table} WHERE {where_sql}'
    )
    try:
        current_max = int((await db.execute(q, params)).scalar_one() or 0)
    except Exception as e:
        raise RuntimeError(
            f"MAX+1 requires a numeric target column. Column '{target_column}' on "
            f"'{db_table}' contains non-numeric data: {e}"
        )

    return max(current_max, (series.start_from or 1) - 1) + 1


async def apply_record_number(db: AsyncSession, record, form_code: str, user) -> bool:
    """
    Resolve the configured series for this form+user scope, generate the next number,
    and write it to the series' target_column on the record — or to the default
    ``record_number`` column when the admin left the target column unset.

    Returns True if a number was applied (series found + a writable column exists).
    Returns False if no active series is configured — caller can apply its own fallback.
    """
    from datetime import date as _date
    from app.models.org_models import DocSeries

    tenant_id  = getattr(user, "tenant_id", None)
    entity_id  = getattr(user, "entity_id", None)
    branch_id  = getattr(user, "branch_id", None)

    # 1) Explicit link set in Form Designer (cfg_gen_tables.doc_series_id) wins —
    #    this is the series the admin picked for this exact form. We resolve it by
    #    id regardless of status so the status gate below can decide; the scope
    #    fallback in step 2 still filters is_active (an inactive series is never
    #    auto-picked).
    series = None
    try:
        dsid = (await db.execute(
            text("SELECT doc_series_id FROM cfg_gen_tables WHERE table_code = :t"),
            {"t": form_code},
        )).scalar()
        if dsid:
            series = (await db.execute(
                select(DocSeries).where(DocSeries.id == dsid)
            )).scalars().first()
    except Exception:
        series = None

    # 2) Fall back to scope resolution by form_code (Document Series → Form binding)
    if not series:
        series = await _resolve_series(db, form_code, tenant_id, entity_id, branch_id)
    if not series:
        return False

    today      = _date.today()

    # ── Deactivation gate (hard vs soft) ──────────────────────────────────────
    # INACTIVE (hard) → stop now. WINDING_DOWN (soft) → keep issuing numbers only
    # while today still falls in the period captured when the series was wound down;
    # once that period closes (or the series has no period at all), auto-flip it to
    # INACTIVE and stop. ACTIVE → normal.
    status = getattr(series, "series_status", None) or ("ACTIVE" if series.is_active else "INACTIVE")
    if status == "INACTIVE":
        return False
    if status == "WINDING_DOWN":
        wd_key = getattr(series, "wind_down_period_key", None)
        today_key = _compute_period_key(
            series.reset_period, series.fy_start_month, today, getattr(series, "reset_day", 1)
        )
        # NEVER has no period boundary, so soft == stop now; otherwise expire once
        # the captured period has rolled over.
        if series.reset_period == "NEVER" or not wd_key or today_key != wd_key:
            from sqlalchemy import update as _update
            await db.execute(
                _update(DocSeries).where(DocSeries.id == series.id)
                .values(series_status="INACTIVE", is_active=False)
            )
            await db.commit()
            invalidate_series_cache(series.form_code)
            return False
        # else: still within the wind-down period → generate normally below.

    # Target column: admin's choice, else the default record_number column (if present)
    target_column = series.target_column or DEFAULT_TARGET_COLUMN
    if not hasattr(record, target_column):
        return False

    # Resolve the custom-field value FIRST (FK → code, or raw). It drives BOTH
    # the per-value counter bucket and the embedded number segment, so each
    # distinct value (e.g. each office) gets its own running number from 1.
    custom_val = await _resolve_custom_value(db, series, record, form_code)

    mode = (getattr(series, "series_mode", None) or "SEQUENCE").upper()
    if mode == "MAX_PLUS_ONE":
        # MAX+1 path — reads highest existing value on the form's physical table,
        # advisory-locked per bucket. No PG sequence, no counter row.
        next_val = await _max_plus_one(db, series, record, form_code, custom_val)
        if next_val is None:
            return False
        # v1: MAX+1 stores the raw padded integer only — prefix/suffix/date-token/
        # custom-field segment are intentionally NOT composed, because we need to
        # MAX-cast the column back to bigint on the next call. The admin UI hides
        # those fields when this mode is selected.
        number = str(next_val).zfill(series.zero_padding)
    else:
        # SEQUENCE path (default, existing behaviour)
        period_key = _compute_period_key(series.reset_period, series.fy_start_month, today, getattr(series, "reset_day", 1))
        if custom_val:
            period_key = f"{period_key}__{_sanitize_bucket(custom_val)}"[:80]
        seq_name   = await _get_or_create_sequence(db, series.id, period_key, series.start_from)

        result   = await db.execute(text(f'SELECT NEXTVAL(\'"{seq_name}"\')'))
        next_val: int = result.scalar()
        padded   = str(next_val).zfill(series.zero_padding)

        number = _compose_number(series, padded, today, custom_val)

    try:
        setattr(record, target_column, number)
    except AttributeError:
        return False

    # Lock the series after first use so config cannot change
    if not series.is_locked:
        from sqlalchemy import update
        from app.models.org_models import DocSeries
        await db.execute(update(DocSeries).where(DocSeries.id == series.id).values(is_locked=True))
        invalidate_series_cache(series.form_code)

    await db.commit()
    await db.refresh(record)
    return True


def invalidate_series_cache(form_code: str | None = None):
    """Call after admin edits a series to flush the resolve cache."""
    with _series_cache_lock:
        if form_code:
            keys = [k for k in _series_resolve_cache if k[0] == form_code]
            for k in keys:
                del _series_resolve_cache[k]
        else:
            _series_resolve_cache.clear()
