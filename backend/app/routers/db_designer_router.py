from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings
from pydantic import BaseModel
from typing import Optional, List
import httpx

router = APIRouter(prefix="/db-designer", tags=["DB Designer"])

# ─── Constants ────────────────────────────────────────────────────────────────

DATA_TYPE_SQL: dict[str, str] = {
    "CHAR":      "VARCHAR(255)",
    "TEXT":      "TEXT",
    "NUMERIC":   "NUMERIC(18,4)",
    "INTEGER":   "INTEGER",
    "BOOLEAN":   "BOOLEAN DEFAULT FALSE",
    "DATE":      "DATE",
    "TIMESTAMP": "TIMESTAMP WITH TIME ZONE",
}

COMMON_COL_NAMES = {"id", "tenant_id", "entity_id", "branch_id", "is_active",
                    "created_at", "updated_at", "created_by", "updated_by"}


# ─── Tables ───────────────────────────────────────────────────────────────────

@router.get("/tables")
async def list_tables(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(text("""
        SELECT t.table_name,
               COUNT(c.column_name) AS column_count
        FROM information_schema.tables t
        LEFT JOIN information_schema.columns c
               ON c.table_name = t.table_name AND c.table_schema = 'public'
        WHERE t.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND t.table_name LIKE 'tb_%'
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
        out.append({
            "table_name": r.table_name,
            "column_count": int(r.column_count or 0),
            "row_count": row_count,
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
    return {"table_name": table_name, "columns": cols}


class ComputedColumnIn(BaseModel):
    name: str
    sql_type: str
    expression: str

class CreateTableIn(BaseModel):
    table_name: str
    columns: List[dict]           # [{field_code, sql_type, is_nullable, default_value}]
    include_is_active: bool = True
    computed_columns: List[ComputedColumnIn] = []


@router.post("/tables", status_code=201)
async def create_table(
    payload: CreateTableIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    raw = payload.table_name.strip().lower().replace(" ", "_")
    tname = raw if raw.startswith("tb_") else f"tb_{raw}"

    check = await db.execute(text(
        "SELECT 1 FROM information_schema.tables WHERE table_name = :t AND table_schema = 'public'"
    ), {"t": tname})
    if check.scalar():
        raise HTTPException(400, f"Table '{tname}' already exists")

    col_defs = [
        "id BIGSERIAL PRIMARY KEY",
        "tenant_id INTEGER",
        "entity_id INTEGER",
        "branch_id INTEGER",
    ]
    if payload.include_is_active:
        col_defs.append("is_active BOOLEAN DEFAULT TRUE")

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

    ddl = f'CREATE TABLE "{tname}" (\n  ' + ',\n  '.join(col_defs) + '\n)'
    try:
        await db.execute(text(ddl))
        await db.commit()
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"DDL failed: {str(e)[:500]}")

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


# ─── Available tables for ERD / joining ──────────────────────────────────────

@router.get("/available-tables")
async def available_tables(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(text("""
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
        ORDER BY
          CASE WHEN table_name LIKE 'tb_%' THEN 0 ELSE 1 END,
          table_name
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
