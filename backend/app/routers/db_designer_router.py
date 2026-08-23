from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings
from app.core.system_columns import (
    OPTIONAL_SYSTEM_COLUMNS, OPTIONAL_SYSTEM_COLUMN_NAMES, system_column_ddl,
)
from pydantic import BaseModel
from typing import Optional, List
import httpx

router = APIRouter(prefix="/db-designer", tags=["DB Designer"])

# ─── Constants ────────────────────────────────────────────────────────────────

DATA_TYPE_SQL: dict[str, str] = {
    "CHAR":      "VARCHAR(255)",
    "VARCHAR":   "VARCHAR(255)",
    "TEXT":      "TEXT",
    "NUMERIC":   "NUMERIC(18,4)",
    "INTEGER":   "INTEGER",
    "BOOLEAN":   "BOOLEAN DEFAULT FALSE",
    "DATE":      "DATE",
    "TIMESTAMP": "TIMESTAMP WITH TIME ZONE",
    "ENCRYPTED": "TEXT",
}

COMMON_COL_NAMES = {"id", "row_id", "tenant_id", "entity_id", "branch_id", "is_active",
                    "created_at", "updated_at", "created_by", "updated_by"} | OPTIONAL_SYSTEM_COLUMN_NAMES


# ─── Tables ───────────────────────────────────────────────────────────────────

# Legacy core masters that predate the master_ convention. They stay under their original
# names to avoid breaking every existing ref_target, but the DB Designer surfaces them as
# masters so admins can manage them alongside master_* tables.
CORE_MASTER_TABLES = {
    'financial_years', 'departments', 'offices',
    'countries', 'states', 'cities',
    't_codes', 'master_t_codes',   # transaction codes (both possible names)
}


@router.get("/tables")
async def list_tables(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    # Build the IN list for core masters at query time so the SQL stays a single round trip.
    core_list = "','".join(sorted(CORE_MASTER_TABLES))
    result = await db.execute(text(f"""
        SELECT t.table_name,
               COUNT(c.column_name) AS column_count
        FROM information_schema.tables t
        LEFT JOIN information_schema.columns c
               ON c.table_name = t.table_name AND c.table_schema = 'public'
        WHERE t.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND (t.table_name LIKE 'tb_%'
               OR t.table_name LIKE 'master_%'
               OR t.table_name IN ('{core_list}'))
        GROUP BY t.table_name
        ORDER BY t.table_name
    """))
    rows = result.fetchall()
    out = []
    for r in rows:
        try:
            cnt = await db.execute(text(f'SELECT COUNT(*) FROM "{r.table_name}"'))
            row_count = cnt.scalar() or 0
        except Exception:
            row_count = 0
        # Kind is inferred from the naming convention (or the legacy CORE list) so the
        # frontend can badge/filter without a separate config table.
        if r.table_name.startswith('master_') or r.table_name in CORE_MASTER_TABLES:
            kind = 'MASTER'
        else:
            kind = 'TRANSACTION'
        out.append({
            "table_name": r.table_name,
            "column_count": int(r.column_count or 0),
            "row_count": row_count,
            "table_kind": kind,
            "is_core_master": r.table_name in CORE_MASTER_TABLES,
        })
    return out


@router.get("/tables/{table_name}/columns")
async def get_table_columns(
    table_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(text("""
        SELECT column_name, data_type, is_nullable, column_default,
               character_maximum_length
        FROM information_schema.columns
        WHERE table_name = :t AND table_schema = 'public'
        ORDER BY ordinal_position
    """), {"t": table_name})
    cols = [dict(r._mapping) for r in result.all()]
    # Row count — datatype edits are only allowed on empty tables
    try:
        row_count = (await db.execute(text(f'SELECT COUNT(*) FROM "{table_name}"'))).scalar() or 0
    except Exception:
        row_count = 0
    return {"table_name": table_name, "columns": cols, "row_count": int(row_count)}


class ComputedColumnIn(BaseModel):
    name: str
    sql_type: str
    expression: str

class ForeignKeyIn(BaseModel):
    column: str
    ref_table: str
    ref_column: str = "id"
    on_delete: str = "RESTRICT"
    constraint_name: Optional[str] = None

class IndexIn(BaseModel):
    columns: List[str]
    index_name: Optional[str] = None
    index_type: str = "BTREE"
    unique: bool = False

class CreateTableIn(BaseModel):
    table_name: str
    table_kind: str = 'TRANSACTION'  # MASTER | TRANSACTION — drives the prefix (master_ vs tb_)
    columns: List[dict]           # [{field_code, sql_type, is_nullable, default_value}]
    include_is_active: bool = True
    system_columns: List[str] = []  # optional system columns to include (see OPTIONAL_SYSTEM_COLUMNS)
    computed_columns: List[ComputedColumnIn] = []
    foreign_keys: List[ForeignKeyIn] = []
    indexes: List[IndexIn] = []


@router.post("/tables", status_code=201)
async def create_table(
    payload: CreateTableIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    raw = payload.table_name.strip().lower().replace(" ", "_")
    # Kind decides the prefix. Strip any prefix the admin typed to avoid double-prefixing
    # (e.g. typing 'master_departments' for a MASTER kind should still yield 'master_departments',
    # not 'master_master_departments').
    kind = (payload.table_kind or 'TRANSACTION').upper()
    _stripped = raw
    for _p in ('master_', 'tb_'):
        if _stripped.startswith(_p):
            _stripped = _stripped[len(_p):]
            break
    prefix = 'master_' if kind == 'MASTER' else 'tb_'
    tname = f"{prefix}{_stripped}"

    check = await db.execute(text(
        "SELECT 1 FROM information_schema.tables WHERE table_name = :t AND table_schema = 'public'"
    ), {"t": tname})
    if check.scalar():
        raise HTTPException(400, f"Table '{tname}' already exists")

    col_defs = [
        "id BIGSERIAL PRIMARY KEY",
        # Immutable per-row UUID — identity only, not referenced elsewhere
        "row_id UUID NOT NULL DEFAULT gen_random_uuid()",
        "tenant_id INTEGER",
        "entity_id INTEGER",
        "branch_id INTEGER",
    ]
    if payload.include_is_active:
        col_defs.append("is_active BOOLEAN DEFAULT TRUE")

    # Optional system columns (admin-selected toggles)
    for sc in payload.system_columns:
        ddl = system_column_ddl(sc)
        if ddl:
            col_defs.append("  " + ddl)

    for col in payload.columns:
        name = col.get("field_code", "").strip().lower()
        if not name or name in COMMON_COL_NAMES:
            continue
        sql_type = col.get("sql_type") or DATA_TYPE_SQL.get(col.get("data_type", ""), "TEXT")
        nullable = "" if col.get("is_nullable", True) else " NOT NULL"
        dv = col.get("default_value", "")
        default = f" DEFAULT '{dv}'" if dv else ""
        col_defs.append(f'  "{name}" {sql_type}{nullable}{default}')

    for cc in payload.computed_columns:
        cname = cc.name.strip().lower()
        if not cname or not cc.sql_type.strip() or not cc.expression.strip():
            continue
        col_defs.append(
            f'  "{cname}" {cc.sql_type.strip()} GENERATED ALWAYS AS ({cc.expression.strip()}) STORED'
        )

    col_defs.extend([
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "created_by INTEGER",
        "updated_by INTEGER",
    ])

    # Inline FK constraints
    for fk in payload.foreign_keys:
        cname = fk.constraint_name or f"fk_{tname}_{fk.column}"
        col_defs.append(
            f'  CONSTRAINT "{cname}" FOREIGN KEY ("{fk.column}") '
            f'REFERENCES "{fk.ref_table}"("{fk.ref_column}") ON DELETE {fk.on_delete}'
        )

    ddl = f'CREATE TABLE "{tname}" (\n  ' + ',\n  '.join(col_defs) + '\n)'
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"DDL failed: {str(e)[:500]}")

    # Indexes (separate statements)
    for idx in payload.indexes:
        iname = idx.index_name or f"idx_{tname}_{'_'.join(idx.columns)}"
        unique = "UNIQUE " if idx.unique else ""
        cols = ", ".join(f'"{c}"' for c in idx.columns)
        using = f" USING {idx.index_type}" if idx.index_type != "BTREE" else ""
        try:
            await db.execute(text(f'CREATE {unique}INDEX IF NOT EXISTS "{iname}" ON "{tname}"{using} ({cols})'))
            await db.commit()
        except Exception:
            await db.rollback()

    return {"table_name": tname, "ddl": ddl}


class AddColumnsIn(BaseModel):
    columns: List[dict]


@router.patch("/tables/{table_name}")
async def add_columns(
    table_name: str,
    payload: AddColumnsIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    added = []
    for col in payload.columns:
        name = col.get("field_code", "").strip().lower()
        if not name or name in COMMON_COL_NAMES:
            continue
        sql_type = col.get("sql_type") or DATA_TYPE_SQL.get(col.get("data_type", ""), "TEXT")
        nullable = "" if col.get("is_nullable", True) else " NOT NULL"
        dv = col.get("default_value", "")
        default = f" DEFAULT '{dv}'" if dv else ""
        ddl = f'ALTER TABLE "{table_name}" ADD COLUMN IF NOT EXISTS "{name}" {sql_type}{nullable}{default}'
        try:
            await db.execute(text(ddl))
            added.append(name)
        except Exception as e:
            await db.rollback()
            raise HTTPException(400, f"Failed to add column '{name}': {str(e)[:300]}")
    await db.commit()
    return {"added_columns": added}


class AddComputedIn(BaseModel):
    name: str
    sql_type: str          # e.g. NUMERIC(18,4), TEXT, INTEGER
    expression: str        # e.g. "qty * unit_price"


@router.post("/tables/{table_name}/computed")
async def add_computed_column(
    table_name: str,
    payload: AddComputedIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Add a Postgres STORED generated column to an existing table."""
    name = (payload.name or "").strip().lower()
    if not name or name in COMMON_COL_NAMES:
        raise HTTPException(400, "invalid or reserved column name")
    if not payload.expression.strip():
        raise HTTPException(400, "expression is required")
    ddl = (f'ALTER TABLE "{table_name}" ADD COLUMN IF NOT EXISTS "{name}" '
           f'{payload.sql_type} GENERATED ALWAYS AS ({payload.expression}) STORED')
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Failed to add computed column: {str(e)[:400]}")
    return {"added": name, "ddl": ddl}


@router.delete("/tables/{table_name}", status_code=200)
async def drop_table(
    table_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    try:
        await db.execute(text(f'DROP TABLE IF EXISTS "{table_name}" CASCADE'))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, str(e)[:300])
    return {"dropped": table_name}


@router.get("/tables/{table_name}/meta")
async def get_table_meta(
    table_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    fk_res = await db.execute(text("""
        SELECT
            tc.constraint_name,
            kcu.column_name,
            ccu.table_name  AS ref_table,
            ccu.column_name AS ref_column,
            rc.delete_rule  AS on_delete
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        JOIN information_schema.referential_constraints rc
            ON tc.constraint_name = rc.constraint_name AND tc.table_schema = rc.constraint_schema
        JOIN information_schema.constraint_column_usage ccu
            ON rc.unique_constraint_name = ccu.constraint_name AND rc.unique_constraint_schema = ccu.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_name = :t AND tc.table_schema = 'public'
        ORDER BY tc.constraint_name
    """), {"t": table_name})
    foreign_keys = [dict(r._mapping) for r in fk_res.all()]

    uniq_res = await db.execute(text("""
        SELECT tc.constraint_name,
               string_agg(kcu.column_name, ', ' ORDER BY kcu.ordinal_position) AS columns
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        WHERE tc.constraint_type = 'UNIQUE'
          AND tc.table_name = :t AND tc.table_schema = 'public'
        GROUP BY tc.constraint_name
        ORDER BY tc.constraint_name
    """), {"t": table_name})
    unique_constraints = [dict(r._mapping) for r in uniq_res.all()]

    chk_res = await db.execute(text("""
        SELECT cc.constraint_name, cc.check_clause
        FROM information_schema.check_constraints cc
        JOIN information_schema.table_constraints tc
            ON tc.constraint_name = cc.constraint_name
            AND tc.constraint_schema = cc.constraint_schema
        WHERE tc.table_name = :t AND tc.table_schema = 'public'
          AND cc.constraint_name NOT LIKE '%_not_null'
        ORDER BY cc.constraint_name
    """), {"t": table_name})
    check_constraints = [dict(r._mapping) for r in chk_res.all()]

    idx_res = await db.execute(text("""
        SELECT indexname, indexdef
        FROM pg_indexes
        WHERE tablename = :t AND schemaname = 'public'
          AND indexname NOT LIKE '%_pkey'
        ORDER BY indexname
    """), {"t": table_name})
    indexes = [dict(r._mapping) for r in idx_res.all()]

    return {
        "table_name": table_name,
        "foreign_keys": foreign_keys,
        "unique_constraints": unique_constraints,
        "check_constraints": check_constraints,
        "indexes": indexes,
    }


@router.post("/tables/{table_name}/foreign-keys", status_code=201)
async def add_foreign_key(
    table_name: str,
    payload: ForeignKeyIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    cname = payload.constraint_name or f"fk_{table_name}_{payload.column}"
    ddl = (
        f'ALTER TABLE "{table_name}" ADD CONSTRAINT "{cname}" '
        f'FOREIGN KEY ("{payload.column}") REFERENCES "{payload.ref_table}"("{payload.ref_column}") '
        f'ON DELETE {payload.on_delete}'
    )
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"FK failed: {str(e)[:400]}")
    return {"constraint_name": cname, "ddl": ddl}


@router.delete("/tables/{table_name}/constraints/{constraint_name}")
async def drop_constraint(
    table_name: str,
    constraint_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    try:
        await db.execute(text(f'ALTER TABLE "{table_name}" DROP CONSTRAINT IF EXISTS "{constraint_name}"'))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, str(e)[:300])
    return {"dropped": constraint_name}


class ConstraintIn(BaseModel):
    type: str                        # 'UNIQUE' | 'CHECK'
    constraint_name: Optional[str] = None
    columns: List[str] = []          # for UNIQUE
    expression: str = ""             # for CHECK


@router.post("/tables/{table_name}/constraints", status_code=201)
async def add_constraint(
    table_name: str,
    payload: ConstraintIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    ctype = payload.type.upper()
    if ctype == "UNIQUE":
        if not payload.columns:
            raise HTTPException(400, "UNIQUE constraint requires at least one column")
        cname = payload.constraint_name or f"uq_{table_name}_{'_'.join(payload.columns)}"
        cols = ", ".join(f'"{c}"' for c in payload.columns)
        ddl = f'ALTER TABLE "{table_name}" ADD CONSTRAINT "{cname}" UNIQUE ({cols})'
    elif ctype == "CHECK":
        expr = payload.expression.strip()
        if not expr:
            raise HTTPException(400, "CHECK constraint requires an expression")
        cname = payload.constraint_name or f"chk_{table_name}_{abs(hash(expr)) % 10000:04d}"
        ddl = f'ALTER TABLE "{table_name}" ADD CONSTRAINT "{cname}" CHECK ({expr})'
    else:
        raise HTTPException(400, f"Unsupported constraint type: {payload.type!r}. Use UNIQUE or CHECK.")
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Constraint failed: {str(e)[:400]}")
    return {"constraint_name": cname, "ddl": ddl}


class ModifyColumnIn(BaseModel):
    is_nullable: Optional[bool] = None
    default_value: Optional[str] = None
    drop_default: bool = False
    data_type: Optional[str] = None   # logical type (VARCHAR/INTEGER/…)
    # Optional length / precision / scale for the SQL type. Ignored when the
    # logical type doesn't accept them (INTEGER/DATE/BOOLEAN etc.).
    length: Optional[int] = None      # for VARCHAR/CHAR
    precision: Optional[int] = None   # for NUMERIC(precision, scale)
    scale: Optional[int] = None
    # Optional explicit cast expression for tricky conversions.
    using_expr: Optional[str] = None


@router.patch("/tables/{table_name}/columns/{col_name}")
async def modify_column(
    table_name: str,
    col_name: str,
    payload: ModifyColumnIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if col_name in COMMON_COL_NAMES:
        raise HTTPException(400, f"Cannot modify system column '{col_name}'")
    statements = []
    # ── Datatype change ───────────────────────────────────────────────────────
    # We used to hard-block this whenever the table had any rows. That was too
    # strict — widening casts (int→text, varchar→text, bool→text) are always
    # safe and are the exact case triggered by making a column multi-select.
    # Now: attempt the ALTER with a best-effort USING and let PostgreSQL decide.
    # Unsafe casts (e.g. text→integer on non-numeric data) fail with a clear
    # error which we surface to the caller instead of silently blocking.
    if payload.data_type:
        dt = payload.data_type.upper()
        # Build the SQL type using explicit length/precision/scale when supplied.
        if dt in ("VARCHAR", "CHAR") and payload.length:
            new_sql = f"{dt}({int(payload.length)})"
        elif dt == "NUMERIC" and (payload.precision or payload.scale):
            p = int(payload.precision or 18)
            s = int(payload.scale if payload.scale is not None else 4)
            new_sql = f"NUMERIC({p},{s})"
        else:
            new_sql = DATA_TYPE_SQL.get(dt, payload.data_type).split(" DEFAULT ")[0]
        using = payload.using_expr or f'"{col_name}"::text::{new_sql}'
        statements.append(
            f'ALTER TABLE "{table_name}" ALTER COLUMN "{col_name}" TYPE {new_sql} '
            f'USING {using}'
        )
    if payload.is_nullable is not None:
        if payload.is_nullable:
            statements.append(f'ALTER TABLE "{table_name}" ALTER COLUMN "{col_name}" DROP NOT NULL')
        else:
            statements.append(f'ALTER TABLE "{table_name}" ALTER COLUMN "{col_name}" SET NOT NULL')
    if payload.drop_default:
        statements.append(f'ALTER TABLE "{table_name}" ALTER COLUMN "{col_name}" DROP DEFAULT')
    elif payload.default_value is not None:
        statements.append(f'ALTER TABLE "{table_name}" ALTER COLUMN "{col_name}" SET DEFAULT \'{payload.default_value}\'')
    if not statements:
        return {"modified": col_name, "changes": []}
    try:
        for stmt in statements:
            await db.execute(text(stmt))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Modify column failed: {str(e)[:400]}")
    return {"modified": col_name, "changes": statements}


@router.get("/system-columns")
async def list_system_columns(user=Depends(get_current_user)):
    """Registry of optional system columns available to toggle onto tables."""
    return [
        {"name": name, "sql_type": spec[0], "label": spec[1]}
        for name, spec in OPTIONAL_SYSTEM_COLUMNS.items()
    ]


class AddSystemColumnsIn(BaseModel):
    system_columns: List[str]


@router.post("/tables/{table_name}/system-columns")
async def add_system_columns(
    table_name: str,
    payload: AddSystemColumnsIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Add selected optional system columns to an EXISTING table (idempotent)."""
    added = []
    for sc in payload.system_columns:
        spec = OPTIONAL_SYSTEM_COLUMNS.get(sc)
        if not spec:
            continue
        ddl = f'ALTER TABLE "{table_name}" ADD COLUMN IF NOT EXISTS "{sc}" {spec[0]}'
        try:
            await db.execute(text(ddl))
            await db.commit()
            added.append(sc)
        except Exception:
            await db.rollback()
    return {"added": added}


@router.post("/tables/{table_name}/add-row-id")
async def add_row_id(
    table_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Add the immutable row_id UUID column to an existing table (idempotent).
    Existing rows are backfilled with distinct UUIDs by the volatile default."""
    try:
        await db.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto"))
        await db.execute(text(
            f'ALTER TABLE "{table_name}" '
            f'ADD COLUMN IF NOT EXISTS row_id UUID NOT NULL DEFAULT gen_random_uuid()'
        ))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Failed to add row_id: {str(e)[:300]}")
    return {"ok": True, "table_name": table_name, "column": "row_id"}


@router.post("/tables/{table_name}/indexes", status_code=201)
async def add_index(
    table_name: str,
    payload: IndexIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    iname = payload.index_name or f"idx_{table_name}_{'_'.join(payload.columns)}"
    unique = "UNIQUE " if payload.unique else ""
    cols = ", ".join(f'"{c}"' for c in payload.columns)
    using = f" USING {payload.index_type}" if payload.index_type != "BTREE" else ""
    ddl = f'CREATE {unique}INDEX IF NOT EXISTS "{iname}" ON "{table_name}"{using} ({cols})'
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Index failed: {str(e)[:400]}")
    return {"index_name": iname, "ddl": ddl}


@router.delete("/tables/{table_name}/indexes/{index_name}")
async def drop_index(
    table_name: str,
    index_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    try:
        await db.execute(text(f'DROP INDEX IF EXISTS "{index_name}"'))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, str(e)[:300])
    return {"dropped": index_name}


# ─── Views ────────────────────────────────────────────────────────────────────

@router.get("/views")
async def list_views(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(text("""
        SELECT v.table_name AS view_name,
               COUNT(c.column_name) AS column_count
        FROM information_schema.views v
        LEFT JOIN information_schema.columns c
               ON c.table_name = v.table_name AND c.table_schema = 'public'
        WHERE v.table_schema = 'public'
          AND v.table_name LIKE 'vw_%'
        GROUP BY v.table_name
        ORDER BY v.table_name
    """))
    return [{"view_name": r.view_name, "column_count": int(r.column_count or 0)} for r in result.all()]


@router.get("/views/{view_name}")
async def get_view(
    view_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(text("""
        SELECT view_definition
        FROM information_schema.views
        WHERE table_schema = 'public' AND table_name = :v
    """), {"v": view_name})
    row = result.fetchone()
    if not row:
        raise HTTPException(404, "View not found")

    cols_result = await db.execute(text("""
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_name = :v AND table_schema = 'public'
        ORDER BY ordinal_position
    """), {"v": view_name})

    return {
        "view_name": view_name,
        "definition": row.view_definition,
        "columns": [dict(c._mapping) for c in cols_result.all()],
    }


class CreateViewIn(BaseModel):
    view_name: str
    sql: str


@router.post("/views", status_code=201)
async def create_or_replace_view(
    payload: CreateViewIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    raw = payload.view_name.strip().lower().replace(" ", "_")
    vname = raw if raw.startswith("vw_") else f"vw_{raw}"
    ddl = f'CREATE OR REPLACE VIEW "{vname}" AS {payload.sql}'
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"View creation failed: {str(e)[:500]}")
    return {"view_name": vname, "ddl": ddl}


@router.delete("/views/{view_name}")
async def drop_view(
    view_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    try:
        await db.execute(text(f'DROP VIEW IF EXISTS "{view_name}" CASCADE'))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, str(e)[:300])
    return {"dropped": view_name}


# ─── Triggers ─────────────────────────────────────────────────────────────────
#
# Postgres trigger metadata lives in pg_trigger (bit-packed tgtype flags) and
# the trigger function in pg_proc.prosrc. We expose four endpoints in the same
# shape as Views: list / get / create-or-replace / drop. Create supports both
# a builder mode (assemble CREATE FUNCTION + CREATE TRIGGER from parts) and a
# raw-SQL mode (execute user-supplied DDL as-is).

# tgtype bit layout (see src/include/catalog/pg_trigger.h):
#   1  = FOR EACH ROW (else STATEMENT)   2  = BEFORE
#   4  = INSERT                          8  = DELETE
#   16 = UPDATE                          32 = TRUNCATE
#   64 = INSTEAD OF
_TRIGGER_LIST_SQL = """
    SELECT t.tgname                                    AS trigger_name,
           c.relname                                   AS table_name,
           CASE WHEN (t.tgtype &  2) =  2 THEN 'BEFORE'
                WHEN (t.tgtype & 64) = 64 THEN 'INSTEAD OF'
                ELSE                          'AFTER'  END AS timing,
           ARRAY_REMOVE(ARRAY[
             CASE WHEN (t.tgtype &  4) =  4 THEN 'INSERT'   END,
             CASE WHEN (t.tgtype &  8) =  8 THEN 'DELETE'   END,
             CASE WHEN (t.tgtype & 16) = 16 THEN 'UPDATE'   END,
             CASE WHEN (t.tgtype & 32) = 32 THEN 'TRUNCATE' END
           ], NULL)                                    AS events,
           CASE WHEN (t.tgtype & 1) = 1 THEN 'ROW' ELSE 'STATEMENT' END AS level,
           p.proname                                   AS function_name,
           t.tgenabled                                 AS enabled_flag
    FROM   pg_trigger  t
    JOIN   pg_class    c ON c.oid = t.tgrelid
    JOIN   pg_namespace n ON n.oid = c.relnamespace
    JOIN   pg_proc     p ON p.oid = t.tgfoid
    WHERE  NOT t.tgisinternal
      AND  n.nspname = 'public'
"""


@router.get("/triggers")
async def list_triggers(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(text(_TRIGGER_LIST_SQL + " ORDER BY c.relname, t.tgname"))
    return [
        {
            "trigger_name":  r.trigger_name,
            "table_name":    r.table_name,
            "timing":        r.timing,
            "events":        list(r.events or []),
            "level":         r.level,
            "function_name": r.function_name,
            "enabled":       r.enabled_flag != 'D',   # 'D' = disabled
        }
        for r in result.all()
    ]


@router.get("/triggers/{trigger_name}")
async def get_trigger(
    trigger_name: str,
    table: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return one trigger's full detail — including the PL/pgSQL function body
    (from pg_proc.prosrc) and the reproducible DDL (via pg_get_triggerdef)."""
    row = (await db.execute(text(_TRIGGER_LIST_SQL + """
          AND t.tgname  = :tname
          AND c.relname = :table
    """), {"tname": trigger_name, "table": table})).fetchone()
    if not row:
        raise HTTPException(404, "Trigger not found")

    fn = (await db.execute(text("""
        SELECT p.prosrc AS function_body,
               pg_get_triggerdef(t.oid) AS definition
        FROM   pg_trigger t
        JOIN   pg_class   c ON c.oid = t.tgrelid
        JOIN   pg_proc    p ON p.oid = t.tgfoid
        WHERE  t.tgname  = :tname AND c.relname = :table
        LIMIT 1
    """), {"tname": trigger_name, "table": table})).fetchone()

    return {
        "trigger_name":  row.trigger_name,
        "table_name":    row.table_name,
        "timing":        row.timing,
        "events":        list(row.events or []),
        "level":         row.level,
        "function_name": row.function_name,
        "function_body": (fn.function_body if fn else "") or "",
        "definition":    (fn.definition    if fn else "") or "",
        "enabled":       row.enabled_flag != 'D',
    }


@router.get("/trigger-functions")
async def list_trigger_functions(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    """Functions returning `trigger` — offered in the 'reuse existing' picker."""
    result = await db.execute(text("""
        SELECT p.proname                              AS function_name,
               COUNT(t.oid) FILTER (WHERE NOT COALESCE(t.tgisinternal, FALSE))
                                                     AS usage_count
        FROM   pg_proc     p
        JOIN   pg_namespace n ON n.oid = p.pronamespace
        JOIN   pg_type     ty ON ty.oid = p.prorettype
        LEFT JOIN pg_trigger t ON t.tgfoid = p.oid
        WHERE  n.nspname = 'public'
          AND  ty.typname = 'trigger'
        GROUP  BY p.proname
        ORDER  BY p.proname
    """))
    return [{"function_name": r.function_name, "usage_count": int(r.usage_count or 0)} for r in result.all()]


_VALID_TIMING = {"BEFORE", "AFTER", "INSTEAD OF"}
_VALID_EVENTS = {"INSERT", "UPDATE", "DELETE", "TRUNCATE"}
_VALID_LEVEL  = {"ROW", "STATEMENT"}
_IDENT_RE = __import__("re").compile(r"^[a-zA-Z_][a-zA-Z0-9_]{0,62}$")


class CreateTriggerIn(BaseModel):
    mode:           str = "builder"           # 'builder' | 'raw'
    # ── builder mode ──
    trigger_name:   Optional[str]       = None
    table_name:     Optional[str]       = None
    timing:         Optional[str]       = None       # BEFORE / AFTER / INSTEAD OF
    events:         Optional[List[str]] = None       # subset of INSERT/UPDATE/DELETE/TRUNCATE
    level:          Optional[str]       = "ROW"      # ROW / STATEMENT
    when_condition: Optional[str]       = None       # SQL expression, unwrapped
    function_mode:  Optional[str]       = "inline"   # 'inline' | 'existing'
    function_name:  Optional[str]       = None       # target function name (both modes)
    function_body:  Optional[str]       = None       # PL/pgSQL body, inline mode only
    # ── raw mode ──
    raw_sql:        Optional[str]       = None


def _quote_ident(name: str) -> str:
    if not _IDENT_RE.match(name or ""):
        raise HTTPException(400, f"Invalid identifier: {name!r} (letters/digits/underscore, ≤63 chars)")
    return f'"{name}"'


def _build_trigger_ddl(p: CreateTriggerIn) -> tuple[str, str]:
    """Return (function_ddl, trigger_ddl) for a builder-mode payload.
    function_ddl is empty string when function_mode='existing'."""
    if not p.trigger_name or not p.table_name:
        raise HTTPException(400, "trigger_name and table_name are required")
    timing = (p.timing or "").upper().strip()
    if timing not in _VALID_TIMING:
        raise HTTPException(400, f"Invalid timing {p.timing!r}; expected one of {sorted(_VALID_TIMING)}")
    events = [e.upper().strip() for e in (p.events or [])]
    if not events or any(e not in _VALID_EVENTS for e in events):
        raise HTTPException(400, f"events must be a non-empty subset of {sorted(_VALID_EVENTS)}")
    level = (p.level or "ROW").upper().strip()
    if level not in _VALID_LEVEL:
        raise HTTPException(400, f"level must be one of {sorted(_VALID_LEVEL)}")

    trig_q  = _quote_ident(p.trigger_name)
    table_q = _quote_ident(p.table_name)
    fn_name = (p.function_name or f"fn_{p.trigger_name}").strip()
    fn_q    = _quote_ident(fn_name)

    fn_ddl = ""
    if (p.function_mode or "inline") == "inline":
        body = (p.function_body or "").strip()
        if not body:
            raise HTTPException(400, "function_body is required in inline mode")
        # Users may or may not include BEGIN/END — accept either. Trim trailing ';'.
        if not body.upper().lstrip().startswith("BEGIN"):
            body = f"BEGIN\n{body.rstrip().rstrip(';')};\nEND;"
        fn_ddl = (
            f"CREATE OR REPLACE FUNCTION {fn_q}() RETURNS trigger AS $trg$\n"
            f"{body}\n"
            f"$trg$ LANGUAGE plpgsql;"
        )

    when_clause = f"\nWHEN ({p.when_condition.strip()})" if (p.when_condition and p.when_condition.strip()) else ""
    trig_ddl = (
        f"DROP TRIGGER IF EXISTS {trig_q} ON {table_q};\n"
        f"CREATE TRIGGER {trig_q}\n"
        f"{timing} {' OR '.join(events)} ON {table_q}\n"
        f"FOR EACH {level}"
        f"{when_clause}\n"
        f"EXECUTE FUNCTION {fn_q}();"
    )
    return fn_ddl, trig_ddl


@router.post("/triggers", status_code=201)
async def create_or_replace_trigger(
    payload: CreateTriggerIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    mode = (payload.mode or "builder").lower()
    try:
        if mode == "raw":
            sql = (payload.raw_sql or "").strip()
            if not sql:
                raise HTTPException(400, "raw_sql is required in raw mode")
            # Execute as one script — Postgres accepts multiple statements per exec.
            await db.execute(text(sql))
            await db.commit()
            return {"created": True, "mode": "raw"}

        fn_ddl, trig_ddl = _build_trigger_ddl(payload)
        if fn_ddl:
            await db.execute(text(fn_ddl))
        # DROP + CREATE run as two statements; both share the transaction.
        for stmt in [s for s in trig_ddl.split(";") if s.strip()]:
            await db.execute(text(stmt))
        await db.commit()
        return {
            "created":       True,
            "mode":          "builder",
            "trigger_name":  payload.trigger_name,
            "table_name":    payload.table_name,
            "function_name": payload.function_name or f"fn_{payload.trigger_name}",
            "ddl":           (fn_ddl + "\n\n" if fn_ddl else "") + trig_ddl,
        }
    except HTTPException:
        await db.rollback()
        raise
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Trigger creation failed: {str(e)[:500]}")


@router.delete("/triggers/{trigger_name}")
async def drop_trigger(
    trigger_name: str,
    table: str,
    drop_function: bool = False,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Drop a trigger. If drop_function=true and the function is no longer used
    by any other trigger, the trigger function is dropped too."""
    trig_q  = _quote_ident(trigger_name)
    table_q = _quote_ident(table)

    # Look up the function name first (needed for cascade drop decision).
    row = (await db.execute(text("""
        SELECT p.proname AS function_name
        FROM   pg_trigger  t
        JOIN   pg_class    c ON c.oid = t.tgrelid
        JOIN   pg_proc     p ON p.oid = t.tgfoid
        JOIN   pg_namespace n ON n.oid = c.relnamespace
        WHERE  t.tgname = :tname AND c.relname = :table AND n.nspname = 'public'
        LIMIT 1
    """), {"tname": trigger_name, "table": table})).fetchone()

    try:
        await db.execute(text(f'DROP TRIGGER IF EXISTS {trig_q} ON {table_q}'))

        dropped_fn = None
        if drop_function and row:
            fn_name = row.function_name
            usage = (await db.execute(text("""
                SELECT COUNT(*) AS n
                FROM   pg_trigger t
                JOIN   pg_proc    p ON p.oid = t.tgfoid
                WHERE  p.proname = :fn AND NOT t.tgisinternal
            """), {"fn": fn_name})).scalar()
            if not usage:  # zero remaining triggers use it → safe to drop
                await db.execute(text(f'DROP FUNCTION IF EXISTS {_quote_ident(fn_name)}()'))
                dropped_fn = fn_name

        await db.commit()
        return {"dropped": trigger_name, "table": table, "dropped_function": dropped_fn}
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, str(e)[:300])


# ─── Available tables for ERD / joining ──────────────────────────────────────

@router.get("/available-tables")
async def available_tables(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(text("""
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
          AND table_name LIKE 'tb_%'
        ORDER BY table_name
        LIMIT 80
    """))
    tables = []
    for r in result.all():
        tname = r.table_name
        cols = await db.execute(text("""
            SELECT column_name, data_type
            FROM information_schema.columns
            WHERE table_name = :t AND table_schema = 'public'
            ORDER BY ordinal_position LIMIT 50
        """), {"t": tname})
        tables.append({
            "table_name": tname,
            "columns": [{"column_name": c.column_name, "data_type": c.data_type} for c in cols.all()],
        })
    return tables


# ─── Field Library ────────────────────────────────────────────────────────────

class FieldLibraryIn(BaseModel):
    field_code: str
    field_label: str
    data_type: str
    category: Optional[str] = None
    is_required: bool = False
    default_value: Optional[str] = None
    help_text: Optional[str] = None
    ui_widget: Optional[str] = None
    order_hint: int = 0


@router.post("/field-library", status_code=201)
async def create_field_library(
    payload: FieldLibraryIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    code = payload.field_code.strip().lower().replace(" ", "_")
    if not code:
        raise HTTPException(400, "field_code is required")

    exists = await db.execute(
        text("SELECT 1 FROM cfg_field_library WHERE field_code = :c"), {"c": code}
    )
    if exists.scalar():
        raise HTTPException(400, f"Field '{code}' already exists in the library")

    await db.execute(text("""
        INSERT INTO cfg_field_library
            (field_code, field_label, data_type, category, is_required,
             default_value, help_text, ui_widget, order_hint,
             show_in_form, show_in_list, is_common_field)
        VALUES
            (:code, :label, :dtype, :cat, :req,
             :dv, :ht, :widget, :oh,
             TRUE, FALSE, FALSE)
    """), {
        "code":   code,
        "label":  payload.field_label.strip(),
        "dtype":  payload.data_type.upper(),
        "cat":    payload.category or None,
        "req":    payload.is_required,
        "dv":     payload.default_value or None,
        "ht":     payload.help_text or None,
        "widget": payload.ui_widget or None,
        "oh":     payload.order_hint,
    })
    await db.commit()

    row = await db.execute(
        text("SELECT * FROM cfg_field_library WHERE field_code = :c"), {"c": code}
    )
    record = dict(row.mappings().fetchone())
    record["sql_type"] = DATA_TYPE_SQL.get(record.get("data_type") or "", "TEXT")
    return record


@router.get("/field-library")
async def get_field_library(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(text("""
        SELECT id, field_code, field_label, data_type, category,
               is_required, default_value, ui_widget, help_text, order_hint
        FROM cfg_field_library
        WHERE show_in_form IS NOT FALSE
        ORDER BY category NULLS LAST, order_hint, field_label
    """))
    rows = [dict(r._mapping) for r in result.all()]
    for r in rows:
        r["sql_type"] = DATA_TYPE_SQL.get(r.get("data_type") or "", "TEXT")
    return rows


# ─── AI ──────────────────────────────────────────────────────────────────────

class AskIn(BaseModel):
    question: str
    context: Optional[str] = None        # 'tables' | 'views'
    current_content: Optional[str] = None  # current table design or view SQL
    conversation_history: list = []


@router.post("/ask")
async def ask_ai(
    payload: AskIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not settings.LLM_ENABLED:
        raise HTTPException(503, "AI assistant is disabled (LLM_ENABLED=false)")
    if not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI assistant not configured (LLM_BASE_URL missing)")

    # Existing tb_ tables
    tbls = await db.execute(text("""
        SELECT t.table_name,
               string_agg(c.column_name || '(' || c.data_type || ')',
                          ', ' ORDER BY c.ordinal_position) AS cols
        FROM information_schema.tables t
        LEFT JOIN information_schema.columns c
               ON c.table_name = t.table_name AND c.table_schema = 'public'
        WHERE t.table_schema = 'public' AND t.table_name LIKE 'tb_%'
        GROUP BY t.table_name
        ORDER BY t.table_name
        LIMIT 30
    """))
    table_ctx = "\n".join(f"{r.table_name}: {r.cols or '(no columns)'}" for r in tbls.all())

    # Field library
    fl = await db.execute(text("""
        SELECT field_code, field_label, data_type, category
        FROM cfg_field_library
        ORDER BY category NULLS LAST, field_label
        LIMIT 120
    """))
    fl_ctx = "\n".join(
        f"  {r.field_code} ({r.data_type}) — {r.field_label}" + (f" [{r.category}]" if r.category else "")
        for r in fl.all()
    )

    ctx_note = ""
    if payload.context == "tables":
        ctx_note = "The user is currently designing a database TABLE (tb_ prefix)."
    elif payload.context == "views":
        ctx_note = "The user is currently designing a database VIEW (vw_ prefix)."
    elif payload.context == "triggers":
        ctx_note = (
            "The user is currently designing a Postgres TRIGGER (trg_ prefix) plus its "
            "PL/pgSQL trigger function (fn_ prefix). When suggesting logic, use NEW/OLD/"
            "TG_OP/TG_TABLE_NAME conventions and return the trigger body PL/pgSQL that "
            "belongs inside BEGIN…END. Prefer AFTER triggers for auditing/logging and "
            "BEFORE triggers for value coercion (e.g. updated_at)."
        )

    if payload.current_content:
        ctx_note += f"\n\nCurrent design:\n{payload.current_content}"

    system_prompt = f"""You are a database design assistant for the GFP Platform.
You help users design PostgreSQL tables (tb_ prefix) and views (vw_ prefix).
You can suggest fields from the field library, design table structures, write view SQL, and refactor existing designs.

{ctx_note}

EXISTING TB_ TABLES:
{table_ctx or '(none yet)'}

AVAILABLE FIELD LIBRARY:
{fl_ctx}

GUIDELINES:
- Tables must start with tb_, views with vw_
- Every tb_ table always has: id (BIGSERIAL PK), created_at, updated_at, created_by, updated_by
- When suggesting fields, reference field_code from the field library
- When writing view SQL, use real column names from the tables above
- Be concise and practical. Give actionable suggestions."""

    messages = [{"role": "system", "content": system_prompt}]
    for turn in payload.conversation_history[-10:]:
        messages.append({"role": turn.get("role"), "content": turn.get("content", "")})
    messages.append({"role": "user", "content": payload.question})

    headers = {"Content-Type": "application/json"}
    if settings.LLM_API_KEY:
        headers["Authorization"] = f"Bearer {settings.LLM_API_KEY}"

    body = {
        "model": settings.TABLE_DESIGNER_MODEL,
        "messages": messages,
        "temperature": 0.3,
        "max_tokens": 2000,
    }

    try:
        async with httpx.AsyncClient(timeout=float(settings.TABLE_DESIGNER_TIMEOUT)) as cli:
            resp = await cli.post(f"{settings.LLM_BASE_URL}/chat/completions", json=body, headers=headers)
            resp.raise_for_status()
            data = resp.json()
            answer = data["choices"][0]["message"]["content"].strip()
            return {"answer": answer}
    except Exception as e:
        raise HTTPException(503, f"AI request failed: {str(e)[:300]}")
