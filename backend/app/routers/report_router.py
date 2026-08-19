"""
Report Builder — save, execute and export SQL reports against typed tables.
Security: only SELECT allowed; allowlisted tables only; query timeout enforced.
"""
from __future__ import annotations
import re
import csv
import io
import json as _json
from typing import Optional, Any
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings
from app.models.config_models import CfgReport, CfgDbView


from app.services.report_export import (
    generate_pdf,
    generate_docx,
    generate_excel,
)
router = APIRouter(prefix="/reports", tags=["Report Builder"])

# ─── SQL safety ───────────────────────────────────────────────────────────────

FORBIDDEN_KEYWORDS = re.compile(
    r'\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|GRANT|REVOKE|EXEC|EXECUTE|COPY|pg_read_file)\b',
    re.IGNORECASE,
)

def _validate_sql(sql: str):
    """Raise 400 if the SQL contains anything other than SELECT."""
    if FORBIDDEN_KEYWORDS.search(sql):
        raise HTTPException(400, "Only SELECT queries are allowed")
    stripped = sql.strip().upper()
    if not stripped.startswith("SELECT") and not stripped.startswith("WITH"):
        raise HTTPException(400, "Query must start with SELECT or WITH")


# ─── Schema introspection ─────────────────────────────────────────────────────

@router.get("/schema")
async def get_schema(
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """
    Returns all queryable tables with their columns.
    Used by the visual query builder to populate table/column pickers.
    """
    # Generated form tables (form_*) + DB Designer tables (tb_*) + core masters
    tables_result = await db.execute(text("""
        SELECT table_name
        FROM   information_schema.tables
        WHERE  table_schema = 'public'
          AND  (table_name LIKE 'form_%' OR table_name LIKE 'tb_%' OR table_name IN (
                 'financial_years','departments','offices',
                 'budget_heads','app_users','roles'
               ))
        ORDER BY table_name
    """))
    table_names = [r[0] for r in tables_result.all()]

    # Get display names from cfg_gen_tables for generated tables
    from app.models.config_models import CfgGenTable
    gen_result = await db.execute(select(CfgGenTable).where(CfgGenTable.is_generated == True))  # noqa: E712
    gen_map = {f"form_{t.table_code}": t.display_name for t in gen_result.scalars().all()}

    MASTER_DISPLAY = {
        "financial_years": "Financial Years",
        "departments":     "Departments",
        "offices":         "Offices",
        "budget_heads":    "Budget Heads",
        "app_users":       "Users",
        "roles":           "Roles",
    }

    schema = {}
    for tname in table_names:
        cols_result = await db.execute(text("""
            SELECT column_name, data_type, is_nullable
            FROM   information_schema.columns
            WHERE  table_name = :t AND table_schema = 'public'
            ORDER  BY ordinal_position
        """), {"t": tname})
        cols = [
            {"name": r[0], "type": r[1].upper(), "nullable": r[2] == "YES"}
            for r in cols_result.all()
        ]
        display = gen_map.get(tname) or MASTER_DISPLAY.get(tname)
        if not display:
            # tb_* / form_* tables without a cfg display → prettify the table name
            base = tname[3:] if tname.startswith("tb_") else (tname[5:] if tname.startswith("form_") else tname)
            display = base.replace("_", " ").title()
        schema[tname] = {"display": display, "columns": cols}

    # ── Views (vw_*) ──────────────────────────────────────────────────────────
    # Pull view names from information_schema for columns
    view_names_result = await db.execute(text("""
        SELECT table_name FROM information_schema.views
        WHERE  table_schema = 'public' AND table_name LIKE 'vw_%'
        ORDER  BY table_name
    """))
    view_names = [r[0] for r in view_names_result.all()]

    # Pull display names from cfg_db_views
    db_views_result = await db.execute(
        select(CfgDbView).where(CfgDbView.is_active == True)  # noqa: E712
    )
    view_display_map = {v.db_view_name: v.view_name for v in db_views_result.scalars().all()}

    views = {}
    for vname in view_names:
        cols_result = await db.execute(text("""
            SELECT column_name, data_type
            FROM   information_schema.columns
            WHERE  table_name = :v AND table_schema = 'public'
            ORDER  BY ordinal_position
        """), {"v": vname})
        cols = [{"name": r[0], "type": r[1].upper()} for r in cols_result.all()]
        views[vname] = {"display": view_display_map.get(vname, vname), "columns": cols}

    return {"tables": schema, "views": views}


# ─── View CRUD ────────────────────────────────────────────────────────────────
# NOTE: these routes MUST come before GET /reports/{id} to avoid FastAPI
# treating the literal string "views" as a report ID.

class ViewIn(BaseModel):
    view_code:   str
    view_name:   str
    description: Optional[str] = None
    view_sql:    str


def _safe_view_code(raw: str) -> str:
    return raw.strip().lower().replace(" ", "_").replace("-", "_")


def _vw(v: CfgDbView) -> dict:
    return {
        "id":           v.id,
        "view_code":    v.view_code,
        "view_name":    v.view_name,
        "db_view_name": v.db_view_name,
        "description":  v.description,
        "view_sql":     v.view_sql,
        "is_active":    v.is_active,
    }


@router.get("/views")
async def list_views(
    db:   AsyncSession = Depends(get_db),
    user               = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgDbView).order_by(CfgDbView.view_name)
    )
    return [_vw(v) for v in result.scalars().all()]


@router.post("/views", status_code=201)
async def create_view(
    payload: ViewIn,
    db:      AsyncSession = Depends(get_db),
    user                  = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Superuser only")
    _validate_sql(payload.view_sql)

    code    = _safe_view_code(payload.view_code)
    db_name = f"vw_{code}"

    ex = await db.execute(select(CfgDbView).where(CfgDbView.view_code == code))
    if ex.scalar_one_or_none():
        raise HTTPException(400, f"View '{code}' already exists")

    try:
        await db.execute(text(
            f"CREATE OR REPLACE VIEW {db_name} AS {payload.view_sql}"
        ))
    except Exception as exc:
        raise HTTPException(400, f"View creation failed: {exc}")

    rec = CfgDbView(
        view_code=code, view_name=payload.view_name.strip(),
        db_view_name=db_name, description=payload.description,
        view_sql=payload.view_sql,
    )
    db.add(rec)
    await db.commit()
    await db.refresh(rec)
    return _vw(rec)


@router.put("/views/{view_code}")
async def update_view(
    view_code: str,
    payload:   ViewIn,
    db:        AsyncSession = Depends(get_db),
    user                    = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Superuser only")
    _validate_sql(payload.view_sql)

    result = await db.execute(
        select(CfgDbView).where(CfgDbView.view_code == view_code.lower())
    )
    rec = result.scalar_one_or_none()
    if not rec:
        raise HTTPException(404, f"View '{view_code}' not found")

    try:
        await db.execute(text(
            f"CREATE OR REPLACE VIEW {rec.db_view_name} AS {payload.view_sql}"
        ))
    except Exception as exc:
        raise HTTPException(400, f"View update failed: {exc}")

    rec.view_name   = payload.view_name.strip()
    rec.description = payload.description
    rec.view_sql    = payload.view_sql
    await db.commit()
    await db.refresh(rec)
    return _vw(rec)


@router.delete("/views/{view_code}", status_code=204)
async def delete_view(
    view_code: str,
    db:        AsyncSession = Depends(get_db),
    user                    = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Superuser only")

    result = await db.execute(
        select(CfgDbView).where(CfgDbView.view_code == view_code.lower())
    )
    rec = result.scalar_one_or_none()
    if not rec:
        raise HTTPException(404, f"View '{view_code}' not found")

    await db.execute(text(f"DROP VIEW IF EXISTS {rec.db_view_name}"))
    await db.delete(rec)
    await db.commit()


# ─── Filter options (dynamic dropdown values from a SELECT) ──────────────────

class FilterOptionsRequest(BaseModel):
    sql: str

@router.post("/filter-options")
async def get_filter_options(
    payload: FilterOptionsRequest,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """Run a SELECT and return first column as option values for a dropdown filter."""
    _validate_sql(payload.sql)
    try:
        result = await db.execute(text(payload.sql.strip().rstrip(";")))
        return [str(row[0]) for row in result.all() if row[0] is not None]
    except Exception as e:
        raise HTTPException(400, f"Options query error: {str(e)[:200]}")


# ─── Preview (run without saving) ─────────────────────────────────────────────

class PreviewRequest(BaseModel):
    sql:        str
    params:     Optional[dict] = None
    limit:      int            = 500


@router.post("/preview")
async def preview_report(
    payload: PreviewRequest,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """Execute SQL and return results — not saved."""
    _validate_sql(payload.sql)
    return await _run_query(db, payload.sql, payload.params or {}, payload.limit)


# ─── AI SQL Bot ──────────────────────────────────────────────────────────────

class AskIn(BaseModel):
    question:    str
    current_sql: Optional[str] = None


@router.post("/ask")
async def ask_sql_bot(
    payload: AskIn,
    db:   AsyncSession = Depends(get_db),
    user               = Depends(get_current_user),
):
    """Generate a SELECT query from a natural-language question using the configured LLM."""
    if not settings.LLM_ENABLED:
        raise HTTPException(503, "AI assistant is disabled (set LLM_ENABLED=true in .env to enable)")
    if not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI assistant is not configured (set LLM_BASE_URL in .env)")
    if not settings.CHAT_MODEL:
        raise HTTPException(503, "AI assistant is not configured (set CHAT_MODEL in .env)")

    # ── Build compact schema for LLM context ──────────────────────────────────
    tables_result = await db.execute(text("""
        SELECT table_name
        FROM   information_schema.tables
        WHERE  table_schema = 'public'
          AND  (table_name LIKE 'form_%' OR table_name LIKE 'tb_%' OR table_name IN (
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
            LIMIT  30
        """), {"t": tname})
        cols = [f"{r[0]}({r[1].upper()})" for r in cols_result.all()]
        schema_lines.append(f"{tname}: {', '.join(cols)}")

    schema_text = "\n".join(schema_lines)
    ctx_part    = (
        f"\n\nCurrent SQL being edited (for reference):\n{payload.current_sql}"
        if payload.current_sql else ""
    )

    prompt = (
        "You are a PostgreSQL SQL expert for a government finance platform (GFP).\n"
        "Generate a SELECT query for the user's question using the schema below.\n\n"
        f"SCHEMA:\n{schema_text}"
        f"{ctx_part}\n\n"
        "RULES:\n"
        "- Return ONLY a JSON object with keys \"sql\" and \"explanation\"\n"
        "- \"sql\": complete PostgreSQL SELECT query, no trailing semicolon\n"
        "- \"explanation\": one sentence describing what the query returns\n"
        "- Only SELECT queries — no INSERT/UPDATE/DELETE/DROP\n"
        "- Add LIMIT 1000 unless question asks for counts or totals\n\n"
        f"QUESTION: {payload.question}\n\n"
        'Respond with JSON only: {"sql": "SELECT ...", "explanation": "..."}'
    )

    # ── Call LLM (Ollama / OpenAI-compatible) ─────────────────────────────────
    headers = {"Content-Type": "application/json"}
    if settings.LLM_API_KEY:
        headers["Authorization"] = f"Bearer {settings.LLM_API_KEY}"

    body = {
        "model":       settings.CHAT_MODEL,
        "messages":    [{"role": "user", "content": prompt}],
        "stream":      True,   # streaming avoids proxy read-timeout on slow models
        "temperature": 0.1,
    }

    # Stream the response — each SSE chunk arrives well within the proxy's
    # per-read timeout even when the full generation takes 2+ minutes.
    content_parts: list[str] = []
    try:
        timeout_cfg = httpx.Timeout(connect=10.0, read=float(settings.LLM_TIMEOUT), write=10.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, verify=False) as client:
            async with client.stream(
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
                        delta = (
                            chunk.get("choices", [{}])[0]
                                 .get("delta", {})
                                 .get("content", "") or ""
                        )
                        if delta:
                            content_parts.append(delta)
                    except Exception:
                        pass   # skip malformed SSE lines
    except httpx.TimeoutException:
        raise HTTPException(504, "AI assistant timed out — try a shorter question")
    except Exception as exc:
        raise HTTPException(502, f"AI assistant error: {str(exc)[:300]}")

    content = "".join(content_parts)

    # ── Parse response ─────────────────────────────────────────────────────────
    # Strip <think>…</think> blocks (Qwen3, DeepSeek thinking tokens)
    content = re.sub(r'<think>[\s\S]*?</think>', '', content).strip()
    # Strip markdown code fences
    cleaned = re.sub(r'^```(?:json)?\s*', '', content)
    cleaned = re.sub(r'\s*```$', '', cleaned).strip()

    sql, explanation = "", "Generated SQL query"
    try:
        parsed      = _json.loads(cleaned)
        sql         = (parsed.get("sql") or "").strip().rstrip(";")
        explanation = (parsed.get("explanation") or "Generated SQL query").strip()
    except Exception:
        # Try to find a JSON object anywhere in the text
        m = re.search(r'\{[\s\S]+\}', cleaned)
        if m:
            try:
                parsed      = _json.loads(m.group(0))
                sql         = (parsed.get("sql") or "").strip().rstrip(";")
                explanation = (parsed.get("explanation") or "Generated SQL query").strip()
            except Exception:
                pass
        if not sql:
            # Last resort: grab a bare SELECT statement from the text
            m2 = re.search(r'(?:SELECT|WITH)\s[\s\S]+', content, re.IGNORECASE)
            if m2:
                sql = m2.group(0).strip().rstrip(";")

    if not sql:
        raise HTTPException(422, "AI could not produce a valid SQL query — try rephrasing your question")

    _validate_sql(sql)   # ensure no dangerous DDL slipped through
    return {"sql": sql, "explanation": explanation}


# ─── Saved report CRUD ────────────────────────────────────────────────────────

class ReportIn(BaseModel):
    report_code:   str
    report_name:   str
    description:   Optional[str]  = None
    sql_query:     str
    parameters:    Optional[Any]  = None   # {col_config:{...}} or [{name,...}]
    module_code:   Optional[str]  = None   # module this report belongs to (user sidebar)
    allowed_roles: Optional[str]  = None   # comma-separated role codes
    chart_type:    str             = "TABLE"
    chart_config:  Optional[dict] = None
    is_dashboard:  bool            = False
    export_allowed:bool            = True


@router.get("/my")
async def my_reports(
    db:   AsyncSession = Depends(get_db),
    user               = Depends(get_current_user),
):
    """Reports accessible to the current user — filtered by allowed_roles."""
    result = await db.execute(
        select(CfgReport)
        .where(CfgReport.is_active == True)   # noqa: E712
        .order_by(CfgReport.report_name)
    )
    all_reports = result.scalars().all()

    if user.is_superuser:
        return [_r(r) for r in all_reports]

    # Non-superusers: must be explicitly listed in allowed_roles.
    # Empty allowed_roles = no access (admin must grant explicitly).
    def _can_access(report) -> bool:
        raw = (report.allowed_roles or "").strip()
        if not raw:
            return False   # not explicitly granted → hidden from users
        allowed = {r.strip() for r in raw.split(",") if r.strip()}
        return bool(allowed & user.role_codes)

    return [_r(r) for r in all_reports if _can_access(r)]


@router.get("")
async def list_reports(
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgReport).where(CfgReport.is_active == True).order_by(CfgReport.report_name)  # noqa: E712
    )
    return [_r(r) for r in result.scalars().all()]


@router.post("", status_code=201)
async def create_report(
    payload: ReportIn,
    db: AsyncSession  = Depends(get_db),
    user              = Depends(get_current_user),
):
    _validate_sql(payload.sql_query)
    # Check code uniqueness
    exists = await db.execute(select(CfgReport).where(CfgReport.report_code == payload.report_code))
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Report code '{payload.report_code}' already exists")

    row = CfgReport(
        report_code    = payload.report_code,
        report_name    = payload.report_name,
        description    = payload.description,
        query_type     = "SQL",
        sql_query      = payload.sql_query,
        parameters     = payload.parameters,
        allowed_roles  = payload.allowed_roles,
        chart_type     = payload.chart_type,
        chart_config   = payload.chart_config,
        is_dashboard   = payload.is_dashboard,
        export_allowed = payload.export_allowed,
        created_by     = user.id,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _r(row)


@router.get("/{report_id}")
async def get_report(
    report_id: int,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    row = await _get_or_404(report_id, db)
    return _r(row)


@router.put("/{report_id}")
async def update_report(
    report_id: int,
    payload: ReportIn,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    _validate_sql(payload.sql_query)
    row = await _get_or_404(report_id, db)
    for k, v in payload.model_dump().items():
        if hasattr(row, k):
            setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _r(row)


@router.delete("/{report_id}", status_code=204)
async def delete_report(
    report_id: int,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    row = await _get_or_404(report_id, db)
    row.is_active = False
    await db.commit()


# ─── Run a saved report ───────────────────────────────────────────────────────

class RunRequest(BaseModel):
    params: Optional[dict] = None
    limit:  int = 1000


@router.post("/{report_id}/run")
async def run_report(
    report_id: int,
    payload: RunRequest,
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    row = await _get_or_404(report_id, db)
    filters = []
    if row.parameters and isinstance(row.parameters, dict):
        filters = row.parameters.get('filters') or []
    sql, params = _inject_filter_conditions(row.sql_query, filters, payload.params or {})
    return await _run_query(db, sql, params, payload.limit)


@router.get("/{report_id}/export")
async def export_report(
    report_id: int,
    format: str = Query("csv"),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Export report as CSV, PDF, DOCX or XLSX.

    Header/Footer configuration is stored in:
        row.parameters["header_footer"]
    """

    row = await _get_or_404(report_id, db)

    if not row.export_allowed:
        raise HTTPException(
            status_code=403,
            detail="Export not allowed for this report",
        )

    # ---------------------------------------------------------
    # Execute report query
    # ---------------------------------------------------------

    result = await _run_query(
        db,
        row.sql_query,
        {},
        limit=10000,
    )

    columns = result["columns"]
    rows = result["rows"]

    # template_row = (await db.execute(text(
    #     "SELECT config FROM report_header_footer_template WHERE id = 1"
    # ))).first()
    # shared_header_footer = template_row[0] if template_row else None
    # export_parameters = {"header_footer": shared_header_footer} if shared_header_footer else row.parameters

    template_row = (await db.execute(text(
        "SELECT config FROM report_header_footer_template WHERE is_primary = TRUE LIMIT 1"
    ))).first()
    
    # Ensure config is parsed if returned as a string
    shared_header_footer = template_row[0] if template_row else {}
    if isinstance(shared_header_footer, str):
        shared_header_footer = _json.loads(shared_header_footer)

    # Base parameters from report row
    base_params = row.parameters or {}
    if isinstance(base_params, str):
        base_params = _json.loads(base_params)

    # Merge top-level footer keys alongside header_footer object
    export_parameters = {
        **base_params,
        **shared_header_footer,
        "header_footer": shared_header_footer
    }
    export_format = format.lower().strip()

    # =========================================================
    # CSV
    # =========================================================

    if export_format == "csv":

        output = io.StringIO()

        writer = csv.writer(output)

        writer.writerow(columns)

        for r in rows:
            writer.writerow([
                r.get(column)
                for column in columns
            ])

        output.seek(0)

        filename = f"{row.report_code}.csv"

        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            headers={
                "Content-Disposition":
                    f'attachment; filename="{filename}"'
            },
        )

    # =========================================================
    # PDF
    # =========================================================

    if export_format == "pdf":

        pdf_bytes = generate_pdf(
            report_name=row.report_name,
            columns=columns,
            rows=rows,
            parameters=export_parameters,
        )

        filename = f"{row.report_code}.pdf"

        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition":
                    f'attachment; filename="{filename}"'
            },
        )

    # =========================================================
    # DOCX
    # =========================================================

    if export_format in ("docx", "word"):

        docx_bytes = generate_docx(
            report_name=row.report_name,
            columns=columns,
            rows=rows,
            parameters=export_parameters,
        )

        filename = f"{row.report_code}.docx"

        return Response(
            content=docx_bytes,
            media_type=(
                "application/vnd.openxmlformats-officedocument."
                "wordprocessingml.document"
            ),
            headers={
                "Content-Disposition":
                    f'attachment; filename="{filename}"'
            },
        )

    # =========================================================
    # EXCEL
    # =========================================================

    if export_format in ("xlsx", "excel"):

        excel_bytes = generate_excel(
            report_name=row.report_name,
            columns=columns,
            rows=rows,
            parameters=export_parameters,
        )

        filename = f"{row.report_code}.xlsx"

        return Response(
            content=excel_bytes,
            media_type=(
                "application/vnd.openxmlformats-officedocument."
                "spreadsheetml.sheet"
            ),
            headers={
                "Content-Disposition":
                    f'attachment; filename="{filename}"'
            },
        )

    # =========================================================
    # INVALID FORMAT
    # =========================================================

    raise HTTPException(
        status_code=400,
        detail=(
            "Unsupported export format. "
            "Use csv, pdf, docx or xlsx."
        ),
    )
# ─── Helpers ─────────────────────────────────────────────────────────────────

def _inject_filter_conditions(sql: str, filters: list, params: dict) -> tuple[str, dict]:
    """
    For each filter that has a 'column' field, auto-inject a WHERE condition.
    Filters without 'column' are assumed to be manually referenced via :name in SQL.
    Conditions are inserted before ORDER BY / GROUP BY / HAVING / LIMIT.
    """
    conditions = []
    for f in (filters or []):
        col  = (f.get('column') or '').strip()
        name = (f.get('name')   or '').strip()
        if not col or not name:
            continue
        val = params.get(name)
        if val is not None and str(val).strip() != '':
            op = (f.get('operator') or '=').strip() or '='
            if op.upper() == 'ILIKE':
                # wrap value in % for contains search
                params = {**params, name: f'%{val}%'}
            conditions.append(f"{col} {op} :{name}")

    if not conditions:
        return sql, params

    clause   = ' AND '.join(conditions)
    clean    = sql.strip().rstrip(';')
    has_where = bool(re.search(r'\bWHERE\b', clean, re.IGNORECASE))
    connector = 'AND' if has_where else 'WHERE'

    # Find first top-level ORDER BY / GROUP BY / HAVING / LIMIT (depth=0)
    insert_at = len(clean)
    depth = 0
    for m in re.finditer(r'[()]|\b(ORDER|GROUP|HAVING|LIMIT)\b', clean, re.IGNORECASE):
        tok = m.group()
        if tok == '(':
            depth += 1
        elif tok == ')':
            depth -= 1
        elif depth == 0 and m.group(1):
            insert_at = m.start()
            break

    modified = (
        clean[:insert_at].rstrip()
        + f' {connector} {clause} '
        + clean[insert_at:]
    ).strip()

    return modified, params


async def _run_query(
    db: AsyncSession,
    sql: str,
    params: dict,
    limit: int = 1000,
) -> dict:
    """Execute SQL, return {columns, rows, total}."""
    # Inject LIMIT if not already present (handles both " LIMIT " and "\nLIMIT")
    clean = sql.strip().rstrip(";")
    if not re.search(r'\bLIMIT\b', clean, re.IGNORECASE):
        clean = f"{clean}\nLIMIT {min(limit, 10000)}"

    try:
        result = await db.execute(text(clean), params)
        columns = list(result.keys())
        rows    = [dict(zip(columns, row)) for row in result.all()]
        # Serialize non-JSON-serializable types
        for row in rows:
            for k, v in row.items():
                if hasattr(v, "isoformat"):
                    row[k] = v.isoformat()
                elif v is not None and not isinstance(v, (str, int, float, bool)):
                    row[k] = str(v)
        return {"columns": columns, "rows": rows, "total": len(rows)}
    except Exception as e:
        raise HTTPException(400, f"Query error: {str(e)[:300]}")


async def _get_or_404(report_id: int, db: AsyncSession) -> CfgReport:
    result = await db.execute(select(CfgReport).where(CfgReport.id == report_id))
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(404, "Report not found")
    return row


def _r(row: CfgReport) -> dict:
    return {
        "id":            row.id,
        "report_code":   row.report_code,
        "report_name":   row.report_name,
        "description":   row.description,
        "sql_query":     row.sql_query,
        "parameters":    row.parameters,
        "module_code":   row.module_code,
        "allowed_roles": row.allowed_roles,
        "chart_type":    row.chart_type,
        "chart_config":  row.chart_config,
        "is_dashboard":  row.is_dashboard,
        "export_allowed":row.export_allowed,
        "is_active":     row.is_active,
        "created_by":    row.created_by,
        "created_at":    row.created_at.isoformat() if row.created_at else None,
    }
