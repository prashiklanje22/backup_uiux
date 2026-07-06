# Filter Grid — RAW_SQL query executor
# Runs an admin-defined SELECT for a FILTER_GRID form, with bound parameters.
# Read-only: SELECT/WITH only, single statement, forbidden keywords rejected,
# and the transaction is rolled back so nothing can ever be persisted.
from __future__ import annotations
import re
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, text, bindparam, String
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenTable, CfgGenColumn

router = APIRouter(prefix="/grid", tags=["Filter Grid"])

_PARAM_RE     = re.compile(r':([a-zA-Z_][a-zA-Z0-9_]*)')
_FORBIDDEN_RE = re.compile(
    r'\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|'
    r'merge|call|do|copy|vacuum|comment|set|reset|begin|commit|rollback)\b',
    re.IGNORECASE,
)


def _validate_select(sql: Optional[str]) -> str:
    """Return a sanitized single SELECT statement or raise HTTP 400."""
    s = (sql or "").strip().rstrip(";").strip()
    if not s:
        raise HTTPException(400, "No query configured for this grid")
    if ";" in s:
        raise HTTPException(400, "Only a single SQL statement is allowed")
    if not re.match(r'^(select|with)\b', s, re.IGNORECASE):
        raise HTTPException(400, "Only SELECT queries are allowed")
    # Strip string literals before scanning for keywords so column data can't trip it
    scan = re.sub(r"'[^']*'", "''", s)
    if _FORBIDDEN_RE.search(scan):
        raise HTTPException(400, "Query contains a forbidden keyword — SELECT statements only")
    return s


@router.post("/{table_code}/query")
async def grid_query(
    table_code: str,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Execute a FILTER_GRID form's RAW_SQL query with bound filter params."""
    tbl = (await db.execute(
        select(CfgGenTable).where(CfgGenTable.table_code == table_code)
    )).scalar_one_or_none()
    if not tbl:
        raise HTTPException(404, "Form not found")
    if (getattr(tbl, "grid_query_mode", None) or "STRUCTURED") != "RAW_SQL":
        raise HTTPException(400, "This form is not configured for raw SQL grid queries")

    base_sql = _validate_select(getattr(tbl, "grid_raw_sql", None))

    filters   = payload.get("filters") or {}
    page       = max(1, int(payload.get("page", 1) or 1))
    page_size  = min(500, max(1, int(payload.get("page_size", 25) or 25)))
    offset     = (page - 1) * page_size

    # Bind every :param referenced in the query (value from filters, else None)
    names  = set(_PARAM_RE.findall(base_sql))
    params = {n: (filters.get(n) if filters.get(n) not in ("", None) else None) for n in names}

    # Bind filter params as text so Postgres can resolve types even in
    # `(:p IS NULL OR col = :p)` patterns. Numeric/date params should be cast
    # in the SQL itself (e.g. `:amount::numeric`).
    _typed = [bindparam(n, type_=String) for n in names]

    try:
        count_sql = text(f"SELECT count(*) FROM ( {base_sql} ) _grid")
        if _typed:
            count_sql = count_sql.bindparams(*_typed)
        total = (await db.execute(count_sql, params)).scalar_one()

        page_sql = text(f"SELECT * FROM ( {base_sql} ) _grid LIMIT :__limit OFFSET :__offset")
        if _typed:
            page_sql = page_sql.bindparams(*_typed)
        res = await db.execute(page_sql, {**params, "__limit": page_size, "__offset": offset})
        rows = []
        for r in res:
            row = dict(r._mapping)
            for k, v in list(row.items()):
                if hasattr(v, "isoformat"):
                    row[k] = v.isoformat()
            rows.append(row)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Query error: {str(e)[:200]}")
    finally:
        # Never persist anything from a read-only grid query
        await db.rollback()

    return {"items": rows, "total": total, "page": page, "page_size": page_size}


def _rows_to_options(res) -> list:
    """Map query rows to [{value,label}]. Convention (first match wins):
    columns named value/label → those; id + name/label → those; otherwise
    first column = value, second (or first) = label."""
    cols = list(res.keys())
    lower = [c.lower() for c in cols]
    def _idx(*names):
        for n in names:
            if n in lower:
                return lower.index(n)
        return None
    vi = _idx("value", "id", "code")
    li = _idx("label", "name", "display", "text")
    if vi is None:
        vi = 0
    if li is None:
        li = 1 if len(cols) > 1 else vi
    out = []
    for r in res:
        vals = list(r)
        v = vals[vi]
        lab = vals[li]
        if hasattr(v, "isoformat"):
            v = v.isoformat()
        if hasattr(lab, "isoformat"):
            lab = lab.isoformat()
        out.append({"value": v, "label": str(lab) if lab is not None else str(v)})
    return out


@router.get("/{table_code}/options/{column_code}")
async def grid_filter_options(
    table_code: str,
    column_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return dropdown options for a QUERY-source filter, from the admin-defined SELECT."""
    col = (await db.execute(
        select(CfgGenColumn).where(
            CfgGenColumn.table_code == table_code,
            CfgGenColumn.column_code == column_code,
        )
    )).scalar_one_or_none()
    if not col:
        raise HTTPException(404, "Filter column not found")
    base_sql = _validate_select(getattr(col, "filter_option_sql", None))
    # Bind any :params as NULL (option queries are typically parameter-free)
    names = set(_PARAM_RE.findall(base_sql))
    try:
        stmt = text(f"SELECT * FROM ( {base_sql} ) _opts LIMIT 1000")
        if names:
            stmt = stmt.bindparams(*[bindparam(n, type_=String) for n in names])
        res = await db.execute(stmt, {n: None for n in names})
        options = _rows_to_options(res)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Filter query error: {str(e)[:200]}")
    finally:
        await db.rollback()
    return options


@router.post("/test-query")
async def grid_test_query(
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Admin Table-Designer helper — validate an arbitrary SELECT and return its
    column set plus a small sample of rows. Table-agnostic (works before save)."""
    base_sql = _validate_select(payload.get("sql"))
    names = set(_PARAM_RE.findall(base_sql))
    try:
        stmt = text(f"SELECT * FROM ( {base_sql} ) _t LIMIT 20")
        if names:
            stmt = stmt.bindparams(*[bindparam(n, type_=String) for n in names])
        res = await db.execute(stmt, {n: None for n in names})
        cols = list(res.keys())
        rows = []
        for r in res:
            row = dict(r._mapping)
            for k, v in list(row.items()):
                if hasattr(v, "isoformat"):
                    row[k] = v.isoformat()
            rows.append(row)
    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Query error: {str(e)[:200]}")
    finally:
        await db.rollback()
    return {"valid": True, "columns": cols, "has_id": "id" in [c.lower() for c in cols],
            "params": sorted(names), "rows": rows}


@router.post("/{table_code}/validate")
async def grid_validate(
    table_code: str,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Save-time validation: run the query with LIMIT 0 to confirm it is a valid,
    read-only SELECT and to report its column set (so the admin can confirm `id`)."""
    raw = payload.get("sql")
    base_sql = _validate_select(raw)
    names  = set(_PARAM_RE.findall(base_sql))
    params = {n: None for n in names}
    try:
        stmt = text(f"SELECT * FROM ( {base_sql} ) _grid LIMIT 0")
        if names:
            stmt = stmt.bindparams(*[bindparam(n, type_=String) for n in names])
        res = await db.execute(stmt, params)
        cols = list(res.keys())
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Query error: {str(e)[:200]}")
    finally:
        await db.rollback()
    return {"valid": True, "columns": cols, "has_id": "id" in cols, "params": sorted(names)}


