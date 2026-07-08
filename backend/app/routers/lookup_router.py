"""
Lookup Router — admin CRUD for named SQL lookups + runtime execution endpoint.

Each lookup stores a SELECT-only SQL template with :param_name placeholders.
The /lookups/{code} endpoint executes the query safely with param substitution.

Contract: SQL must SELECT at minimum `id` and `display` columns, e.g.:
  SELECT id, office_name AS display FROM offices WHERE ...
"""
from __future__ import annotations
import re
import json as _json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from pydantic import BaseModel
import httpx
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings

router = APIRouter(tags=["Lookups"])


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _extract_params(sql: str) -> list[str]:
    """Extract :param_name placeholders from SQL (sorted, deduplicated)."""
    return sorted(set(re.findall(r':([a-zA-Z_]\w*)', sql)))


def _is_safe_sql(sql: str) -> bool:
    """Accept only SELECT statements with no semicolons."""
    cleaned = re.sub(r'--[^\n]*', '', sql)
    cleaned = re.sub(r'/\*.*?\*/', '', cleaned, flags=re.DOTALL)
    parts = cleaned.strip().split()
    if not parts or parts[0].upper() != 'SELECT':
        return False
    if ';' in cleaned:
        return False
    return True


async def _run_sql(db: AsyncSession, sql: str, params: dict, limit: int = 50) -> list:
    """Execute a SELECT query with bound params. Auto-appends LIMIT if missing."""
    if 'LIMIT' not in sql.upper():
        sql = f"{sql} LIMIT {limit}"

    # asyncpg extended protocol sends OID=0 and lets PostgreSQL infer parameter
    # types. PostgreSQL fails to infer when a parameter appears ONLY in `$1 IS NULL`
    # (no column context). Fix: rewrite the SQL so IS NULL guards are never sent:
    #   null param  → drop the entire optional filter AND (:k IS NULL OR ...)
    #   non-null    → strip just the IS NULL guard, keep the real condition
    # After rewriting, every remaining :param has column context so type inference works.
    active: dict = {}
    for k, v in params.items():
        if v is None:
            # e.g. AND (:q IS NULL OR head_name ILIKE '%'||:q||'%')  →  (removed)
            sql = re.sub(
                rf'\s+AND\s+\(\s*:{k}\s+IS\s+NULL\s+OR\s+[^()]*\)',
                '', sql, flags=re.IGNORECASE,
            )
        else:
            # e.g. (:head_type IS NULL OR head_type = :head_type)  →  (head_type = :head_type)
            sql = re.sub(
                rf'\(\s*:{k}\s+IS\s+NULL\s+OR\s+([^()]+)\)',
                r'(\1)',
                sql, flags=re.IGNORECASE,
            )
            active[k] = v

    result = await db.execute(text(sql), active)
    rows = result.fetchall()
    keys = list(result.keys())
    out = []
    for row in rows:
        item = dict(zip(keys, row))
        # Ensure id and display are present
        if 'id' not in item and keys:
            item['id'] = item[keys[0]]
        if 'display' not in item:
            item['display'] = str(item.get(keys[1] if len(keys) > 1 else keys[0], ''))
        out.append(item)
    return out


def _coerce_param(val: str | None):
    """Coerce a query-string value to int, float, or str."""
    if val is None or val == '':
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        try:
            return float(val)
        except (ValueError, TypeError):
            return val


# ─── Schema reference — form + master tables for query authoring ──────────────

@router.get("/lookup-admin/schema")
async def get_schema(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    BUILTIN_MASTERS = {
        "financial_years", "departments", "offices", "budget_heads",
        "app_users", "roles", "countries", "states", "cities",
    }

    # Custom master table names from cfg_custom_master
    custom_result = await db.execute(text(
        "SELECT table_name FROM cfg_custom_masters WHERE is_active = true ORDER BY table_name"
    ))
    custom_tables = {r[0] for r in custom_result.all()}

    all_masters = BUILTIN_MASTERS | custom_tables
    master_in = ", ".join(f"'{t}'" for t in all_masters)

    tables_result = await db.execute(text(f"""
        SELECT table_name
        FROM   information_schema.tables
        WHERE  table_schema = 'public'
          AND  (table_name LIKE 'form_%' OR table_name IN ({master_in}))
        ORDER  BY table_name
    """))
    table_names = [r[0] for r in tables_result.all()]

    out = []
    for tname in table_names:
        cols_result = await db.execute(text("""
            SELECT column_name, data_type
            FROM   information_schema.columns
            WHERE  table_name = :t AND table_schema = 'public'
            ORDER  BY ordinal_position
            LIMIT  30
        """), {"t": tname})
        ttype = "custom" if tname in custom_tables else ("master" if tname in BUILTIN_MASTERS else "form")
        out.append({
            "table_name": tname,
            "type": ttype,
            "columns": [{"name": r[0], "type": r[1].upper().split()[0]} for r in cols_result.all()],
        })
    return out


# ─── Ad-hoc SQL runner (AI panel quick test) ─────────────────────────────────

class RunSqlIn(BaseModel):
    sql: str
    params: dict = {}


@router.post("/lookup-admin/run-sql")
async def run_sql_adhoc(
    payload: RunSqlIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not _is_safe_sql(payload.sql):
        raise HTTPException(400, "Only SELECT statements are allowed")
    # Extract all params from SQL; default any not in payload to None so
    # _run_sql can strip their optional IS NULL conditions correctly.
    all_params = _extract_params(payload.sql)
    coerced = {
        p: (_coerce_param(str(payload.params[p])) if payload.params.get(p) is not None else None)
        for p in all_params
    }
    try:
        rows = await _run_sql(db, payload.sql, coerced, limit=10)
        return {"rows": rows, "count": len(rows)}
    except Exception as e:
        raise HTTPException(400, f"Query error: {str(e)[:400]}")


# ─── Admin CRUD ───────────────────────────────────────────────────────────────

@router.get("/lookup-admin/lookups")
async def list_lookups(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(text(
        "SELECT id, lookup_code, display_name, description, sql_template, is_active, created_at "
        "FROM cfg_gen_lookups ORDER BY display_name"
    ))
    keys = list(result.keys())
    rows = result.fetchall()
    data = [dict(zip(keys, r)) for r in rows]
    for item in data:
        item['detected_params'] = _extract_params(item.get('sql_template') or '')
    return data


@router.get("/lookup-admin/lookups/{lookup_id}")
async def get_lookup(
    lookup_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        text("SELECT * FROM cfg_gen_lookups WHERE id = :id"),
        {"id": lookup_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Lookup not found")
    item = dict(zip(list(result.keys()), row))
    item['detected_params'] = _extract_params(item.get('sql_template') or '')
    return item


@router.post("/lookup-admin/lookups", status_code=201)
async def create_lookup(
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not payload.get("lookup_code") or not payload.get("sql_template"):
        raise HTTPException(status_code=400, detail="lookup_code and sql_template are required")
    if not _is_safe_sql(payload["sql_template"]):
        raise HTTPException(status_code=400, detail="Only SELECT statements are allowed. Remove any semicolons.")
    code = re.sub(r'[^a-z0-9_]', '_', payload["lookup_code"].strip().lower())
    result = await db.execute(text(
        "INSERT INTO cfg_gen_lookups (lookup_code, display_name, description, sql_template, is_active, created_by) "
        "VALUES (:code, :name, :desc, :sql, :active, :by) RETURNING id"
    ), {
        "code": code,
        "name": payload.get("display_name") or code,
        "desc": payload.get("description", ""),
        "sql": payload["sql_template"].strip(),
        "active": payload.get("is_active", True),
        "by": user.id,
    })
    new_id = result.scalar()
    await db.commit()
    return {"id": new_id, "lookup_code": code, "message": "Lookup created"}


@router.put("/lookup-admin/lookups/{lookup_id}")
async def update_lookup(
    lookup_id: int,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if "sql_template" in payload and payload["sql_template"]:
        if not _is_safe_sql(payload["sql_template"]):
            raise HTTPException(status_code=400, detail="Only SELECT statements are allowed.")
    await db.execute(text(
        "UPDATE cfg_gen_lookups SET "
        "  display_name  = COALESCE(:name, display_name), "
        "  description   = COALESCE(:desc, description), "
        "  sql_template  = COALESCE(:sql,  sql_template), "
        "  is_active     = COALESCE(:active, is_active), "
        "  updated_at    = NOW() "
        "WHERE id = :id"
    ), {
        "name":   payload.get("display_name"),
        "desc":   payload.get("description"),
        "sql":    payload.get("sql_template"),
        "active": payload.get("is_active"),
        "id":     lookup_id,
    })
    await db.commit()
    return {"message": "Updated"}


@router.delete("/lookup-admin/lookups/{lookup_id}", status_code=204)
async def delete_lookup(
    lookup_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    await db.execute(text("DELETE FROM cfg_gen_lookups WHERE id = :id"), {"id": lookup_id})
    await db.commit()


# ─── Test endpoint (admin preview) ────────────────────────────────────────────

@router.post("/lookup-admin/lookups/{lookup_id}/test")
async def test_lookup(
    lookup_id: int,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        text("SELECT sql_template FROM cfg_gen_lookups WHERE id = :id"),
        {"id": lookup_id}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Lookup not found")
    sql = row[0]
    params = {p: _coerce_param(payload.get(p)) for p in _extract_params(sql)}
    try:
        return await _run_sql(db, sql, params)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Query error: {str(e)[:500]}")


# ─── Runtime endpoint (called by FieldRenderer) ───────────────────────────────

@router.get("/lookups/{lookup_code}")
async def run_lookup(
    lookup_code: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        text("SELECT sql_template FROM cfg_gen_lookups WHERE lookup_code = :code AND is_active = TRUE"),
        {"code": lookup_code}
    )
    row = result.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail=f"Lookup '{lookup_code}' not found or inactive")
    sql = row[0]

    # Build params dict — only pass params the SQL actually uses
    # limit and q are framework-level params, not SQL template placeholders
    query_params = dict(request.query_params)
    req_limit = _coerce_param(query_params.pop('limit', None))
    limit = int(req_limit) if isinstance(req_limit, (int, float)) and req_limit > 0 else 10000
    q_value = str(query_params.pop('q', '') or '').strip()
    sql_params = _extract_params(sql)
    params = {p: _coerce_param(query_params.get(p)) for p in sql_params}

    # If the caller passes ?q= for searching:
    #   • SQL has :q placeholder → pass it normally (SQL handles filtering)
    #   • SQL has no :q          → fetch all rows then post-filter by display name
    if q_value and 'q' in sql_params:
        params['q'] = q_value

    try:
        if q_value and 'q' not in sql_params:
            # SQL has no :q — fetch a large batch then post-filter by display name
            all_rows = await _run_sql(db, sql, params, limit=2000)
            q_lower = q_value.lower()
            return [r for r in all_rows if q_lower in str(r.get('display', '')).lower()][:limit]
        return await _run_sql(db, sql, params, limit=min(limit, 1000))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Query error: {str(e)[:300]}")


# ─── Resolve a single FK id → display name ────────────────────────────────────

@router.get("/lookups/{lookup_code}/resolve")
async def resolve_lookup_item(
    lookup_code: str,
    id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return {id, display} for a single id from a named lookup (used by list-page cells)."""
    result = await db.execute(
        text("SELECT sql_template FROM cfg_gen_lookups WHERE lookup_code = :code AND is_active = TRUE"),
        {"code": lookup_code}
    )
    row = result.fetchone()
    if not row:
        return {"id": id, "display": str(id)}
    sql = row[0]
    wrapped = f"SELECT * FROM ({sql}) _sub WHERE _sub.id = :_resolve_id"
    try:
        rows = await _run_sql(db, wrapped, {"_resolve_id": id}, limit=1)
        if rows:
            return {"id": id, "display": rows[0].get("display", str(id))}
        return {"id": id, "display": str(id)}
    except Exception:
        return {"id": id, "display": str(id)}


# ─── AI Lookup Generator ──────────────────────────────────────────────────────

class LookupAskIn(BaseModel):
    question: str
    current_sql: Optional[str] = None
    conversation_history: list = []


@router.post("/lookup-admin/ask")
async def ask_lookup_bot(
    payload: LookupAskIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Generate a LOOKUP SQL query from a natural-language question (multi-turn)."""
    if not settings.LLM_ENABLED:
        raise HTTPException(503, "AI assistant is disabled (set LLM_ENABLED=true in .env)")
    if not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI assistant is not configured (set LLM_BASE_URL in .env)")

    # ── Build schema context ───────────────────────────────────────────────────
    tables_result = await db.execute(text("""
        SELECT table_name
        FROM   information_schema.tables
        WHERE  table_schema = 'public'
          AND  (table_name LIKE 'form_%' OR table_name IN (
                 'financial_years','departments','offices',
                 'budget_heads','app_users','roles'
               ))
        ORDER BY table_name
    """))
    table_names = [r[0] for r in tables_result.all()]

    schema_lines = []
    for tname in table_names:
        cols_result = await db.execute(text("""
            SELECT column_name, data_type
            FROM   information_schema.columns
            WHERE  table_name = :t AND table_schema = 'public'
            ORDER  BY ordinal_position
            LIMIT  25
        """), {"t": tname})
        cols = [f"{r[0]}({r[1].upper()})" for r in cols_result.all()]
        schema_lines.append(f"{tname}: {', '.join(cols)}")

    schema_text = "\n".join(schema_lines)

    system_prompt = (
        "You are a PostgreSQL SQL expert for a government finance platform (GFP).\n"
        "You generate LOOKUP queries — SQL SELECT statements used as searchable dropdown sources for form fields.\n\n"
        "STRICT CONTRACT (every query MUST follow this):\n"
        "1. Must SELECT 'id' and 'display' columns (alias with AS: e.g. office_name AS display)\n"
        "2. Must support :q parameter for text search (make it optional: AND (:q IS NULL OR col ILIKE '%' || :q || '%'))\n"
        "3. Use :param_name placeholders for additional filters, always optional: AND (:param IS NULL OR col = :param)\n"
        "4. End with ORDER BY display\n"
        "5. No trailing semicolon. No LIMIT (added automatically).\n\n"
        f"DATABASE SCHEMA:\n{schema_text}\n\n"
        "RESPONSE FORMAT — JSON only, no markdown fences:\n"
        '{"sql": "SELECT ...", "explanation": "one sentence describing what this lookup returns", '
        '"param_notes": "brief note on what value to pass for each :param (e.g. :department_id → the department id integer)"}\n\n'
        "EXAMPLE:\n"
        '{"sql": "SELECT id, office_name AS display FROM offices WHERE is_active = true AND (:department_id IS NULL OR department_id = :department_id) AND (:q IS NULL OR office_name ILIKE \'%\' || :q || \'%\') ORDER BY display", '
        '"explanation": "Active offices, optionally filtered by department", '
        '"param_notes": ":department_id — pass the department ID integer to filter by department (optional); :q — search text the user types (optional)"}'
    )

    # ── Build messages for multi-turn conversation ─────────────────────────────
    messages: list[dict] = [{"role": "system", "content": system_prompt}]

    # Include up to last 8 conversation turns for context
    for turn in payload.conversation_history[-8:]:
        messages.append({"role": turn.get("role"), "content": turn.get("content", "")})

    # Append current question (with optional current SQL context)
    ctx = f"\n\n[Current SQL in editor for context:\n{payload.current_sql}]" if payload.current_sql else ""
    messages.append({"role": "user", "content": payload.question + ctx})

    # ── Call LLM ──────────────────────────────────────────────────────────────
    headers = {"Content-Type": "application/json"}
    if settings.LLM_API_KEY:
        headers["Authorization"] = f"Bearer {settings.LLM_API_KEY}"

    body = {
        "model":       settings.CHAT_MODEL,
        "messages":    messages,
        "stream":      True,
        "temperature": 0.1,
    }

    content_parts: list[str] = []
    try:
        timeout_cfg = httpx.Timeout(connect=10.0, read=float(settings.LLM_TIMEOUT), write=10.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, verify=False) as http_client:
            async with http_client.stream(
                "POST",
                f"{settings.LLM_BASE_URL}/chat/completions",
                json=body,
                headers=headers,
            ) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    data_str = line[6:].strip()
                    if data_str == "[DONE]":
                        break
                    try:
                        chunk = _json.loads(data_str)
                        delta = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "") or ""
                        if delta:
                            content_parts.append(delta)
                    except Exception:
                        pass
    except httpx.TimeoutException:
        raise HTTPException(504, "AI assistant timed out — try a shorter question")
    except Exception as exc:
        raise HTTPException(502, f"AI assistant error: {str(exc)[:300]}")

    content = "".join(content_parts)

    # ── Parse response ─────────────────────────────────────────────────────────
    content = re.sub(r'<think>[\s\S]*?</think>', '', content).strip()
    cleaned = re.sub(r'^```(?:json)?\s*', '', content)
    cleaned = re.sub(r'\s*```$', '', cleaned).strip()

    sql, explanation, param_notes = "", "Generated lookup query", ""
    try:
        parsed      = _json.loads(cleaned)
        sql         = (parsed.get("sql") or "").strip().rstrip(";")
        explanation = (parsed.get("explanation") or "Generated lookup query").strip()
        param_notes = (parsed.get("param_notes") or "").strip()
    except Exception:
        m = re.search(r'\{[\s\S]+\}', cleaned)
        if m:
            try:
                parsed      = _json.loads(m.group(0))
                sql         = (parsed.get("sql") or "").strip().rstrip(";")
                explanation = (parsed.get("explanation") or "").strip()
                param_notes = (parsed.get("param_notes") or "").strip()
            except Exception:
                pass
        if not sql:
            m2 = re.search(r'(?:SELECT|WITH)\s[\s\S]+', content, re.IGNORECASE)
            if m2:
                sql = m2.group(0).strip().rstrip(";")

    if not sql:
        raise HTTPException(422, "AI could not produce a valid SQL query — try rephrasing your question")

    if not _is_safe_sql(sql):
        raise HTTPException(422, "AI generated an unsafe query — only SELECT statements are allowed")

    return {
        "sql":             sql,
        "explanation":     explanation,
        "param_notes":     param_notes,
        "detected_params": _extract_params(sql),
    }
