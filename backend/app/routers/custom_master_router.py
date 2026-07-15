"""
Custom Master Data — admin-defined lookup tables.

Each master definition creates its own physical table:
  master_<code>  (id, code, name, description, is_active, created_at,
                  tenant_id, entity_id, branch_id, created_by, updated_by, updated_at
                  [+ user-defined extra columns])

System columns are auto-populated from the logged-in user context and are
never exposed in the UI or editable via the column manager.

Superusers can add/drop extra columns at any time via DDL.
Column definitions are tracked in cfg_custom_master_columns.
Extra columns support:
  • default_value  → DEFAULT clause in ALTER TABLE ADD COLUMN
  • column_comment → COMMENT ON COLUMN after ALTER TABLE
  • is_foreign_key → ADD CONSTRAINT … FOREIGN KEY on the column
"""
from __future__ import annotations
import json
from datetime import date as _date
from decimal import Decimal
from typing import Optional, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgCustomMaster, CfgCustomMasterColumn

router = APIRouter(prefix="/custom-masters", tags=["Custom Masters"])


# ─── Schemas ─────────────────────────────────────────────────────────────────
# ColumnIn is declared first so MasterDefIn can reference it directly.

class ColumnIn(BaseModel):
    column_code:    str
    column_label:   str
    column_type:    str = "TEXT"        # TEXT | INTEGER | DECIMAL | DATE | BOOLEAN | SELECT
    is_required:    bool = False
    default_value:  Optional[str] = None
    select_options: Optional[str] = None   # JSON string: [{"value":"x","label":"X"}, ...]
    order_index:    int = 0
    # DDL extras
    column_comment: Optional[str] = None  # COMMENT ON COLUMN
    is_foreign_key: bool = False
    fk_ref_table:   Optional[str] = None  # e.g. departments / master_vendors
    fk_ref_column:  str = "id"


class RecordIn(BaseModel):
    code:        str
    name:        str
    description: Optional[str] = None
    is_active:   bool = True
    extra_fields: dict = {}   # maps column_code → value for extra columns


class MasterDefIn(BaseModel):
    master_code: str
    master_name: str
    description: Optional[str] = None
    module_code: Optional[str] = None
    lookup_limit: Optional[int] = None
    initial_columns: list[ColumnIn] = []   # columns to create along with the master table


class MasterDefUpdate(BaseModel):
    master_name: str
    description: Optional[str] = None
    module_code: Optional[str] = None
    lookup_limit: Optional[int] = None


# ─── SQL type map ─────────────────────────────────────────────────────────────

# Base types — no DEFAULT baked in (we handle that in _col_ddl)
COLUMN_BASE_TYPES: dict[str, str] = {
    "TEXT":     "VARCHAR(500)",
    "INTEGER":  "INTEGER",
    "DECIMAL":  "NUMERIC(18,4)",
    "DATE":     "DATE",
    "BOOLEAN":  "BOOLEAN",
    "SELECT":   "VARCHAR(100)",
    # CODE_MASTER — dropdown sourced from a Code Master sub-group; the sub-group
    # id is stored in select_options and consumed by /code-master/by-group/<id>.
    "CODE_MASTER": "VARCHAR(100)",
}

# System columns auto-populated from user context; never visible in UI or cfg table
_SYSTEM_COLS: list[tuple[str, str]] = [
    ("tenant_id",  "INTEGER"),
    ("entity_id",  "INTEGER"),
    ("branch_id",  "INTEGER"),
    ("created_by", "INTEGER"),
    ("updated_by", "INTEGER"),
    ("updated_at", "TIMESTAMP WITH TIME ZONE"),
]
_SYSTEM_COL_CODES: frozenset[str] = frozenset(c for c, _ in _SYSTEM_COLS)

# All reserved column codes (built-in + system audit)
_ALL_RESERVED: frozenset[str] = frozenset({
    "id", "code", "name", "description", "is_active", "created_at",
}) | _SYSTEM_COL_CODES


async def _ensure_system_cols(table_name: str, db: AsyncSession) -> None:
    """Idempotent: add system audit columns to any master table that predates them."""
    for col_code, col_type in _SYSTEM_COLS:
        await db.execute(text(
            f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {col_code} {col_type}"
        ))


def _coerce_extra(column_type: str, value):
    """Convert JSON-deserialized strings to the Python type asyncpg expects."""
    if value is None or value == '':
        return None
    ct = column_type.upper()
    if ct == 'DATE' and isinstance(value, str):
        try:
            return _date.fromisoformat(value)
        except (ValueError, TypeError):
            return None
    if ct == 'INTEGER' and not isinstance(value, int):
        try:
            return int(value)
        except (ValueError, TypeError):
            return None
    if ct == 'DECIMAL' and not isinstance(value, (int, float, Decimal)):
        try:
            return Decimal(str(value))
        except (ValueError, TypeError):
            return None
    if ct == 'BOOLEAN' and not isinstance(value, bool):
        return str(value).lower() in ('true', '1', 'yes')
    return value


# Known safe built-in master tables (for FK validation)
BUILTIN_MASTER_TABLES = {
    "financial_years", "departments", "budget_heads", "offices",
}


def _col_ddl(col_type: str, default_value: Optional[str]) -> str:
    """Build SQL type + optional DEFAULT clause for ALTER TABLE ADD COLUMN."""
    base = COLUMN_BASE_TYPES.get(col_type.upper(), "VARCHAR(500)")
    dv = (default_value or "").strip()

    if dv:
        if col_type.upper() in ("TEXT", "SELECT"):
            safe = dv.replace("'", "''")
            return f"{base} DEFAULT '{safe}'"
        elif col_type.upper() == "BOOLEAN":
            bval = "TRUE" if dv.lower() in ("true", "1", "yes") else "FALSE"
            return f"{base} DEFAULT {bval}"
        elif col_type.upper() == "DATE":
            safe = dv.replace("'", "''")
            return f"{base} DEFAULT '{safe}'"
        else:
            # INTEGER / DECIMAL — let the DB validate the numeric literal
            return f"{base} DEFAULT {dv}"
    elif col_type.upper() == "BOOLEAN":
        return f"{base} DEFAULT FALSE"

    return base


# ─── Helpers ─────────────────────────────────────────────────────────────────

def _safe_code(raw: str) -> str:
    return raw.strip().lower().replace(" ", "_").replace("-", "_")


def _table_name(master_code: str) -> str:
    return f"master_{master_code}"


def _m(r: CfgCustomMaster) -> dict:
    return {
        "id":           r.id,
        "master_code":  r.master_code,
        "master_name":  r.master_name,
        "table_name":   r.table_name,
        "description":  r.description,
        "module_code":  r.module_code,
        "lookup_limit": r.lookup_limit,
        "is_active":    r.is_active,
    }


def _col(c: CfgCustomMasterColumn) -> dict:
    return {
        "id":             c.id,
        "master_code":    c.master_code,
        "column_code":    c.column_code,
        "column_label":   c.column_label,
        "column_type":    c.column_type,
        "is_required":    c.is_required,
        "default_value":  c.default_value,
        "select_options": c.select_options,
        "order_index":    c.order_index,
        "column_comment": c.column_comment,
        "is_foreign_key": c.is_foreign_key,
        "fk_ref_table":   c.fk_ref_table,
        "fk_ref_column":  c.fk_ref_column or "id",
    }


async def _get_master_or_404(master_code: str, db: AsyncSession) -> CfgCustomMaster:
    result = await db.execute(
        select(CfgCustomMaster).where(CfgCustomMaster.master_code == master_code.lower())
    )
    m = result.scalar_one_or_none()
    if not m:
        raise HTTPException(404, f"Custom master '{master_code}' not found")
    return m


async def _get_extra_columns(master_code: str, db: AsyncSession) -> list[CfgCustomMasterColumn]:
    result = await db.execute(
        select(CfgCustomMasterColumn)
        .where(CfgCustomMasterColumn.master_code == master_code)
        .order_by(CfgCustomMasterColumn.order_index, CfgCustomMasterColumn.id)
    )
    return result.scalars().all()


# ─── Utility: introspect columns of any master table ─────────────────────────

@router.get("/table-columns")
async def get_table_columns(
    table: str = Query(..., description="Table name to introspect (built-in or custom master)"),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return column names + data types for a master table.
    Used by the FK ref-column dropdown — only allows known safe tables.
    """
    tbl = table.strip().lower()
    if tbl not in BUILTIN_MASTER_TABLES:
        cm_chk = await db.execute(
            select(CfgCustomMaster).where(CfgCustomMaster.table_name == tbl)
        )
        if not cm_chk.scalar_one_or_none():
            raise HTTPException(404, f"Unknown table: '{tbl}'")

    rows = await db.execute(text("""
        SELECT column_name, udt_name AS data_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = :tbl
        ORDER BY ordinal_position
    """), {"tbl": tbl})
    return [{"column_name": r.column_name, "data_type": r.data_type} for r in rows.all()]


# ─── Master Definition CRUD ───────────────────────────────────────────────────

@router.get("")
async def list_masters(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        select(CfgCustomMaster).order_by(CfgCustomMaster.master_name)
    )
    masters = result.scalars().all()
    out = []
    for m in masters:
        try:
            cnt = await db.execute(text(f"SELECT COUNT(*) FROM {m.table_name}"))
            count = cnt.scalar_one()
        except Exception:
            count = 0
        d = _m(m)
        d["record_count"] = count
        out.append(d)
    return out


@router.post("", status_code=201)
async def create_master(
    payload: MasterDefIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    code  = _safe_code(payload.master_code)
    table = _table_name(code)
    ex = await db.execute(select(CfgCustomMaster).where(CfgCustomMaster.master_code == code))
    if ex.scalar_one_or_none():
        raise HTTPException(400, f"Master '{code}' already exists")
    await db.execute(text(f"""
        CREATE TABLE IF NOT EXISTS {table} (
            id          SERIAL PRIMARY KEY,
            code        VARCHAR(50)  UNIQUE NOT NULL,
            name        VARCHAR(200) NOT NULL,
            description TEXT,
            is_active   BOOLEAN DEFAULT TRUE,
            created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            tenant_id   INTEGER,
            entity_id   INTEGER,
            branch_id   INTEGER,
            created_by  INTEGER,
            updated_by  INTEGER,
            updated_at  TIMESTAMP WITH TIME ZONE
        )
    """))
    master = CfgCustomMaster(
        master_code=code, master_name=payload.master_name.strip(),
        table_name=table, description=payload.description, module_code=payload.module_code,
        lookup_limit=payload.lookup_limit,
    )
    db.add(master)

    # ── Process initial columns ───────────────────────────────────────────────
    seen_col_codes: set[str] = set()
    for idx, cp in enumerate(payload.initial_columns):
        col_code = _safe_code(cp.column_code)
        if not col_code:
            continue
        if col_code in _ALL_RESERVED:
            continue
        if col_code in seen_col_codes:
            continue
        seen_col_codes.add(col_code)

        effective_type = "INTEGER" if cp.is_foreign_key else cp.column_type.upper()
        fk_tbl = cp.fk_ref_table.strip().lower() if (cp.is_foreign_key and cp.fk_ref_table) else None
        fk_col = _safe_code(cp.fk_ref_column or "id") or "id"

        # ALTER TABLE ADD COLUMN
        try:
            await db.execute(text(
                f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col_code} "
                f"{_col_ddl(effective_type, cp.default_value)}"
            ))
        except Exception:
            continue  # skip bad column; don't abort the whole create

        # ADD FOREIGN KEY CONSTRAINT
        if cp.is_foreign_key and fk_tbl:
            fk_name = f"fk_{table}_{col_code}"
            try:
                await db.execute(text(
                    f"ALTER TABLE {table} ADD CONSTRAINT {fk_name} "
                    f"FOREIGN KEY ({col_code}) REFERENCES {fk_tbl}({fk_col}) "
                    f"ON DELETE SET NULL"
                ))
            except Exception:
                pass  # FK may be invalid (unknown table) — column still created

        # COMMENT ON COLUMN
        if cp.column_comment and cp.column_comment.strip():
            safe_cmt = cp.column_comment.strip().replace("'", "''")
            try:
                await db.execute(text(
                    f"COMMENT ON COLUMN {table}.{col_code} IS '{safe_cmt}'"
                ))
            except Exception:
                pass

        db.add(CfgCustomMasterColumn(
            master_code=code,
            column_code=col_code,
            column_label=cp.column_label.strip(),
            column_type=effective_type,
            is_required=cp.is_required,
            default_value=cp.default_value,
            select_options=cp.select_options if isinstance(cp.select_options, str) else None,
            order_index=idx,
            column_comment=cp.column_comment,
            is_foreign_key=cp.is_foreign_key,
            fk_ref_table=fk_tbl,
            fk_ref_column=fk_col,
        ))

    await db.commit()
    await db.refresh(master)
    d = _m(master)
    d["record_count"] = 0
    return d


@router.put("/{master_code}")
async def update_master(
    master_code: str,
    payload: MasterDefUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    master = await _get_master_or_404(master_code, db)
    master.master_name = payload.master_name.strip()
    master.description = payload.description
    master.module_code = payload.module_code
    master.lookup_limit = payload.lookup_limit
    await db.commit()
    await db.refresh(master)
    return _m(master)


@router.delete("/{master_code}", status_code=204)
async def delete_master(
    master_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    master = await _get_master_or_404(master_code, db)
    await db.execute(text(f"DROP TABLE IF EXISTS {master.table_name}"))
    await db.execute(text(
        "DELETE FROM cfg_custom_master_columns WHERE master_code = :mc"
    ), {"mc": master_code})
    await db.delete(master)
    await db.commit()


# ─── Column Management ────────────────────────────────────────────────────────

@router.get("/{master_code}/columns")
async def list_columns(
    master_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all extra column definitions for a custom master."""
    await _get_master_or_404(master_code, db)
    cols = await _get_extra_columns(master_code, db)
    return [_col(c) for c in cols]


@router.post("/{master_code}/columns", status_code=201)
async def add_column(
    master_code: str,
    payload: ColumnIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Add a new column to the master table. Superuser only.
    Supports: DEFAULT value, COMMENT ON COLUMN, FOREIGN KEY constraint.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    master = await _get_master_or_404(master_code, db)

    col_code = _safe_code(payload.column_code)
    if col_code in _ALL_RESERVED:
        raise HTTPException(400, f"'{col_code}' is a reserved system column name")

    # Check not already exists
    ex = await db.execute(
        select(CfgCustomMasterColumn).where(
            CfgCustomMasterColumn.master_code == master_code,
            CfgCustomMasterColumn.column_code == col_code,
        )
    )
    if ex.scalar_one_or_none():
        raise HTTPException(400, f"Column '{col_code}' already exists on this master")

    # Foreign key forces INTEGER type; validate FK ref table
    effective_type = "INTEGER" if payload.is_foreign_key else payload.column_type.upper()

    if payload.is_foreign_key:
        if not payload.fk_ref_table:
            raise HTTPException(400, "fk_ref_table is required when is_foreign_key=true")
        fk_table = payload.fk_ref_table.strip().lower()
        # Validate the ref table is a known safe target
        if fk_table not in BUILTIN_MASTER_TABLES:
            cm_check = await db.execute(
                select(CfgCustomMaster).where(CfgCustomMaster.table_name == fk_table)
            )
            if not cm_check.scalar_one_or_none():
                raise HTTPException(400, f"Unknown or disallowed FK reference table: '{fk_table}'")
    else:
        fk_table = None

    fk_col = _safe_code(payload.fk_ref_column or "id") or "id"

    # ── 1. ALTER TABLE ADD COLUMN ─────────────────────────────────────────────
    sql_ddl = _col_ddl(effective_type, payload.default_value)
    await db.execute(text(
        f"ALTER TABLE {master.table_name} ADD COLUMN IF NOT EXISTS {col_code} {sql_ddl}"
    ))

    # ── 2. ADD FOREIGN KEY CONSTRAINT ─────────────────────────────────────────
    if payload.is_foreign_key and fk_table:
        fk_name = f"fk_{master.table_name}_{col_code}"
        try:
            await db.execute(text(
                f"ALTER TABLE {master.table_name} "
                f"ADD CONSTRAINT {fk_name} "
                f"FOREIGN KEY ({col_code}) REFERENCES {fk_table}({fk_col}) "
                f"ON DELETE SET NULL"
            ))
        except Exception as exc:
            # Constraint may already exist (re-add after drop) — log and continue
            await db.rollback()
            raise HTTPException(400, f"Could not add FK constraint: {exc}")

    # ── 3. COMMENT ON COLUMN ──────────────────────────────────────────────────
    if payload.column_comment and payload.column_comment.strip():
        safe_comment = payload.column_comment.strip().replace("'", "''")
        await db.execute(text(
            f"COMMENT ON COLUMN {master.table_name}.{col_code} IS '{safe_comment}'"
        ))

    # ── 4. Save column definition ─────────────────────────────────────────────
    col = CfgCustomMasterColumn(
        master_code=master_code,
        column_code=col_code,
        column_label=payload.column_label.strip(),
        column_type=effective_type,
        is_required=payload.is_required,
        default_value=payload.default_value,
        select_options=payload.select_options,
        order_index=payload.order_index,
        column_comment=payload.column_comment,
        is_foreign_key=payload.is_foreign_key,
        fk_ref_table=fk_table,
        fk_ref_column=fk_col,
    )
    db.add(col)
    await db.commit()
    await db.refresh(col)
    return _col(col)


@router.put("/{master_code}/columns/{column_code}")
async def update_column(
    master_code: str,
    column_code: str,
    payload: ColumnIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update column label, required flag, options, comment, order.
    Type and FK settings are immutable after creation (require DDL re-create).
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    master = await _get_master_or_404(master_code, db)

    result = await db.execute(
        select(CfgCustomMasterColumn).where(
            CfgCustomMasterColumn.master_code == master_code,
            CfgCustomMasterColumn.column_code == column_code,
        )
    )
    col = result.scalar_one_or_none()
    if not col:
        raise HTTPException(404, f"Column '{column_code}' not found")

    col.column_label   = payload.column_label.strip()
    col.is_required    = payload.is_required
    col.default_value  = payload.default_value
    col.select_options = payload.select_options
    col.order_index    = payload.order_index
    col.column_comment = payload.column_comment

    # Update DB comment if provided
    if payload.column_comment is not None:
        safe_comment = (payload.column_comment or "").strip().replace("'", "''")
        if safe_comment:
            await db.execute(text(
                f"COMMENT ON COLUMN {master.table_name}.{col.column_code} IS '{safe_comment}'"
            ))

    await db.commit()
    await db.refresh(col)
    return _col(col)


@router.delete("/{master_code}/columns/{column_code}", status_code=204)
async def drop_column(
    master_code: str,
    column_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Drop a column from the table and remove its definition. Superuser only. Irreversible."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    master = await _get_master_or_404(master_code, db)

    result = await db.execute(
        select(CfgCustomMasterColumn).where(
            CfgCustomMasterColumn.master_code == master_code,
            CfgCustomMasterColumn.column_code == column_code,
        )
    )
    col = result.scalar_one_or_none()
    if not col:
        raise HTTPException(404, f"Column '{column_code}' not found")

    # ── 1. Drop FK constraint first (if any) ──────────────────────────────────
    fk_name = f"fk_{master.table_name}_{column_code}"
    try:
        await db.execute(text(
            f"ALTER TABLE {master.table_name} DROP CONSTRAINT IF EXISTS {fk_name}"
        ))
    except Exception:
        pass  # ignore if constraint didn't exist

    # ── 2. Drop the column ────────────────────────────────────────────────────
    await db.execute(text(
        f"ALTER TABLE {master.table_name} DROP COLUMN IF EXISTS {column_code}"
    ))
    await db.delete(col)
    await db.commit()


# ─── Records CRUD (dynamic — handles extra columns) ───────────────────────────

@router.get("/{master_code}/records")
async def list_records(
    master_code: str,
    q: Optional[str] = Query(None),
    page: int        = Query(1, ge=1),
    page_size: int   = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    master = await _get_master_or_404(master_code, db)
    params: dict = {"limit": page_size, "offset": (page - 1) * page_size}
    where = "1=1"
    if q:
        where = "(name ILIKE '%' || :q || '%' OR code ILIKE '%' || :q || '%')"
        params["q"] = q
    rows = await db.execute(text(f"""
        SELECT * FROM {master.table_name}
        WHERE {where} ORDER BY name LIMIT :limit OFFSET :offset
    """), params)
    return [dict(r._mapping) for r in rows.all()]


@router.post("/{master_code}/records", status_code=201)
async def create_record(
    master_code: str,
    payload: RecordIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    master     = await _get_master_or_404(master_code, db)
    extra_cols = await _get_extra_columns(master_code, db)
    await _ensure_system_cols(master.table_name, db)

    col_names = ["code", "name", "description", "is_active",
                 "tenant_id", "entity_id", "branch_id", "created_by"]
    params: dict = {
        "code": payload.code, "name": payload.name,
        "description": payload.description, "is_active": payload.is_active,
        "tenant_id":  getattr(user, "tenant_id", None),
        "entity_id":  getattr(user, "entity_id", None),
        "branch_id":  getattr(user, "branch_id", None),
        "created_by": user.id,
    }
    for ec in extra_cols:
        col_names.append(ec.column_code)
        params[ec.column_code] = _coerce_extra(ec.column_type, payload.extra_fields.get(ec.column_code))

    cols_sql   = ", ".join(col_names)
    params_sql = ", ".join(f":{c}" for c in col_names)

    result = await db.execute(text(f"""
        INSERT INTO {master.table_name} ({cols_sql})
        VALUES ({params_sql})
        RETURNING *
    """), params)
    await db.commit()
    return dict(result.fetchone()._mapping)


@router.put("/{master_code}/records/{record_id}")
async def update_record(
    master_code: str,
    record_id: int,
    payload: RecordIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    master     = await _get_master_or_404(master_code, db)
    extra_cols = await _get_extra_columns(master_code, db)
    await _ensure_system_cols(master.table_name, db)

    set_clauses = [
        "code=:code", "name=:name", "description=:description", "is_active=:is_active",
        "updated_by=:updated_by", "updated_at=NOW()",
    ]
    params: dict = {
        "code": payload.code, "name": payload.name,
        "description": payload.description, "is_active": payload.is_active,
        "id": record_id,
        "updated_by": user.id,
    }
    for ec in extra_cols:
        set_clauses.append(f"{ec.column_code}=:{ec.column_code}")
        params[ec.column_code] = _coerce_extra(ec.column_type, payload.extra_fields.get(ec.column_code))

    result = await db.execute(text(f"""
        UPDATE {master.table_name}
        SET {', '.join(set_clauses)}
        WHERE id=:id
        RETURNING *
    """), params)
    await db.commit()
    row = result.fetchone()
    if not row:
        raise HTTPException(404, "Record not found")
    return dict(row._mapping)


@router.delete("/{master_code}/records/{record_id}", status_code=204)
async def delete_record(
    master_code: str,
    record_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    master = await _get_master_or_404(master_code, db)
    result = await db.execute(
        text(f"DELETE FROM {master.table_name} WHERE id=:id RETURNING id"),
        {"id": record_id}
    )
    await db.commit()
    if not result.fetchone():
        raise HTTPException(404, "Record not found")
