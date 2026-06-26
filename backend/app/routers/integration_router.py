from __future__ import annotations
import json as _json
import re
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings

router = APIRouter(prefix="/admin/integrations", tags=["integrations"])

_SELECT_COLS = """
    id, name, display_name, description, integration_type,
    method, url, headers, auth_type, auth_value, auth_key_name,
    body_template, query_params, timeout_seconds,
    table_name, query_sql, params_config, response_config,
    is_active, last_tested_at, last_test_status, last_test_message,
    created_at, updated_at
"""

_PARAM_SOURCES = {
    "SYSTEM_USER_ID":    lambda u: str(u.id),
    "SYSTEM_USER_LOGIN": lambda u: str(u.login_id),
    "SYSTEM_DEPT_ID":    lambda u: str(u.department_id or ""),
    "SYSTEM_OFFICE_ID":  lambda u: str(u.office_id or ""),
}


def _row_to_dict(keys, row):
    d = dict(zip(keys, row))
    for field in ("headers", "query_params"):
        if isinstance(d.get(field), str):
            try:
                d[field] = _json.loads(d[field])
            except Exception:
                d[field] = {}
        elif d.get(field) is None:
            d[field] = {}
    if isinstance(d.get("params_config"), str):
        try:
            d["params_config"] = _json.loads(d["params_config"])
        except Exception:
            d["params_config"] = []
    elif d.get("params_config") is None:
        d["params_config"] = []
    if isinstance(d.get("response_config"), str):
        try:
            d["response_config"] = _json.loads(d["response_config"])
        except Exception:
            d["response_config"] = {}
    elif d.get("response_config") is None:
        d["response_config"] = {}
    return d


def _apply_response_config(data: list, cols: list, response_config: dict):
    """Filter/order columns by response_config.fields. Returns (data, cols, fields_meta)."""
    fields = response_config.get("fields") or []
    if not fields:
        meta = [{"key": c, "label": c.replace("_", " ").title(), "type": "text", "visible": True} for c in cols]
        return data, cols, meta
    visible = [f for f in fields if f.get("visible", True)]
    if not visible:
        return data, cols, fields
    vis_keys = [f["key"] for f in visible]
    filtered = [{k: row.get(k) for k in vis_keys if k in row} for row in data]
    return filtered, vis_keys, visible


async def _get(db: AsyncSession, iid: int):
    r = await db.execute(
        text(f"SELECT {_SELECT_COLS} FROM cfg_integrations WHERE id = :id"),
        {"id": iid},
    )
    row = r.one_or_none()
    if not row:
        raise HTTPException(404, "Integration not found")
    return _row_to_dict(r.keys(), row)


# ── Models ────────────────────────────────────────────────────────────────────

class IntegrationIn(BaseModel):
    name: str
    display_name: str
    description: Optional[str] = None
    integration_type: str = "EXTERNAL"    # EXTERNAL | INTERNAL
    method: Optional[str] = "GET"
    url: Optional[str] = None
    headers: Optional[dict] = {}
    auth_type: Optional[str] = "NONE"     # NONE | BEARER | API_KEY | BASIC
    auth_value: Optional[str] = None
    auth_key_name: Optional[str] = None
    body_template: Optional[str] = None
    query_params: Optional[dict] = {}
    timeout_seconds: Optional[int] = 30
    table_name: Optional[str] = None
    query_sql: Optional[str] = None
    params_config: Optional[list] = []   # [{name, source, default_value, description}]
    response_config: Optional[dict] = {} # {data_path, fields: [{key, label, type, visible}]}
    is_active: bool = True


class IntegrationAskIn(BaseModel):
    question: str
    current_config: Optional[dict] = None
    conversation_history: list = []


# ── CRUD ──────────────────────────────────────────────────────────────────────

@router.get("")
async def list_integrations(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    r = await db.execute(text(f"SELECT {_SELECT_COLS} FROM cfg_integrations ORDER BY display_name"))
    keys = r.keys()
    return [_row_to_dict(keys, row) for row in r.all()]


@router.post("")
async def create_integration(
    payload: IntegrationIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    await db.execute(text("""
        INSERT INTO cfg_integrations
          (name, display_name, description, integration_type, method, url,
           headers, auth_type, auth_value, auth_key_name, body_template,
           query_params, timeout_seconds, table_name, query_sql,
           params_config, response_config, is_active)
        VALUES (:name, :display_name, :description, :integration_type, :method, :url,
           :headers::jsonb, :auth_type, :auth_value, :auth_key_name, :body_template,
           :query_params::jsonb, :timeout_seconds, :table_name, :query_sql,
           :params_config::jsonb, :response_config::jsonb, :is_active)
    """), {
        "name": payload.name,
        "display_name": payload.display_name,
        "description": payload.description,
        "integration_type": payload.integration_type,
        "method": payload.method,
        "url": payload.url,
        "headers": _json.dumps(payload.headers or {}),
        "auth_type": payload.auth_type,
        "auth_value": payload.auth_value,
        "auth_key_name": payload.auth_key_name,
        "body_template": payload.body_template,
        "query_params": _json.dumps(payload.query_params or {}),
        "timeout_seconds": payload.timeout_seconds,
        "table_name": payload.table_name,
        "query_sql": payload.query_sql,
        "params_config": _json.dumps(payload.params_config or []),
        "response_config": _json.dumps(payload.response_config or {}),
        "is_active": payload.is_active,
    })
    await db.commit()
    r = await db.execute(text("SELECT id FROM cfg_integrations WHERE name = :name"), {"name": payload.name})
    iid = r.scalar()
    return await _get(db, iid)


@router.put("/{iid}")
async def update_integration(
    iid: int,
    payload: IntegrationIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    await _get(db, iid)
    await db.execute(text("""
        UPDATE cfg_integrations SET
          name=:name, display_name=:display_name, description=:description,
          integration_type=:integration_type, method=:method, url=:url,
          headers=:headers::jsonb, auth_type=:auth_type, auth_value=:auth_value,
          auth_key_name=:auth_key_name, body_template=:body_template,
          query_params=:query_params::jsonb, timeout_seconds=:timeout_seconds,
          table_name=:table_name, query_sql=:query_sql,
          params_config=:params_config::jsonb,
          response_config=:response_config::jsonb, is_active=:is_active,
          updated_at=NOW()
        WHERE id=:id
    """), {
        "id": iid,
        "name": payload.name,
        "display_name": payload.display_name,
        "description": payload.description,
        "integration_type": payload.integration_type,
        "method": payload.method,
        "url": payload.url,
        "headers": _json.dumps(payload.headers or {}),
        "auth_type": payload.auth_type,
        "auth_value": payload.auth_value,
        "auth_key_name": payload.auth_key_name,
        "body_template": payload.body_template,
        "query_params": _json.dumps(payload.query_params or {}),
        "timeout_seconds": payload.timeout_seconds,
        "table_name": payload.table_name,
        "query_sql": payload.query_sql,
        "params_config": _json.dumps(payload.params_config or []),
        "response_config": _json.dumps(payload.response_config or {}),
        "is_active": payload.is_active,
    })
    await db.commit()
    return await _get(db, iid)


@router.delete("/{iid}")
async def delete_integration(
    iid: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    await db.execute(text("DELETE FROM cfg_integrations WHERE id = :id"), {"id": iid})
    await db.commit()
    return {"ok": True}


# ── Schema detection for INTERNAL integrations ───────────────────────────────

@router.get("/{iid}/schema")
async def detect_integration_schema(
    iid: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    intg = await _get(db, iid)
    if intg["integration_type"] != "INTERNAL":
        raise HTTPException(400, "Schema detection only works for INTERNAL integrations")
    sql = intg.get("query_sql") or ""
    if not sql.strip().upper().startswith("SELECT"):
        raise HTTPException(400, "Query must start with SELECT")
    # Build dummy bindings (None) for all :params so the wrapped query parses
    dummy = {m.group(1): None for m in re.finditer(r':([a-zA-Z_]\w*)', sql)}
    wrapped = f"SELECT * FROM ({sql}) AS _schema_q LIMIT 0"
    try:
        result = await db.execute(text(wrapped), dummy)
        cols = list(result.keys())
        return {"columns": cols}
    except Exception as exc:
        raise HTTPException(400, f"Schema detection failed: {str(exc)[:400]}")


# ── Public data endpoint for INTERNAL integrations ───────────────────────────
# Mounted at /api/integrations/data/{name}  (note: no /admin prefix)
from fastapi import Request as _Request

public_router = APIRouter(prefix="/integrations", tags=["integrations-data"])


@public_router.get("/data/{name}")
async def run_integration_data(
    name: str,
    request: _Request,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    r = await db.execute(
        text(f"SELECT {_SELECT_COLS} FROM cfg_integrations WHERE name = :n AND is_active = TRUE"),
        {"n": name},
    )
    row = r.one_or_none()
    if not row:
        raise HTTPException(404, f"Integration '{name}' not found or inactive")
    intg = _row_to_dict(r.keys(), row)

    if intg["integration_type"] != "INTERNAL":
        raise HTTPException(400, "This endpoint only supports INTERNAL integrations")

    sql_query = intg.get("query_sql") or ""
    if not sql_query.strip().upper().startswith("SELECT"):
        raise HTTPException(400, "Integration SQL must be a SELECT query")

    params_config: list = intg.get("params_config") or []
    url_query = dict(request.query_params)

    bind_params: dict = {}
    for pc in params_config:
        pname = pc.get("name", "")
        source = pc.get("source", "QUERY_PARAM")
        default = pc.get("default_value", "")

        if source == "CONSTANT":
            bind_params[pname] = default
        elif source in _PARAM_SOURCES:
            bind_params[pname] = _PARAM_SOURCES[source](user)
        else:  # QUERY_PARAM
            if pname in url_query:
                bind_params[pname] = url_query[pname]
            elif default:
                bind_params[pname] = default

    try:
        result = await db.execute(text(sql_query), bind_params)
        cols = list(result.keys())
        rows = result.fetchall()
        data = [dict(zip(cols, row)) for row in rows]
    except Exception as exc:
        raise HTTPException(400, f"Query error: {str(exc)[:400]}")

    resp_cfg = intg.get("response_config") or {}
    data, cols, fields_meta = _apply_response_config(data, cols, resp_cfg)

    return {
        "integration": name,
        "count": len(data),
        "columns": cols,
        "fields": fields_meta,
        "items": data,
        "data": data,
    }


@public_router.get("/run/{name}")
async def run_integration(
    name: str,
    request: _Request,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Unified endpoint — routes to /data/{name} for INTERNAL or /proxy/{name} for EXTERNAL."""
    r = await db.execute(
        text(f"SELECT {_SELECT_COLS} FROM cfg_integrations WHERE name = :n AND is_active = TRUE"),
        {"n": name},
    )
    row = r.one_or_none()
    if not row:
        raise HTTPException(404, f"Integration '{name}' not found or inactive")
    intg = _row_to_dict(r.keys(), row)

    if intg["integration_type"] == "INTERNAL":
        # --- same logic as run_integration_data ---
        sql_query = intg.get("query_sql") or ""
        if not sql_query.strip().upper().startswith("SELECT"):
            raise HTTPException(400, "Integration SQL must be a SELECT query")

        params_config: list = intg.get("params_config") or []
        url_query = dict(request.query_params)
        bind_params: dict = {}
        for pc in params_config:
            pname = pc.get("name", "")
            source = pc.get("source", "QUERY_PARAM")
            default = pc.get("default_value", "")
            if source == "CONSTANT":
                bind_params[pname] = default
            elif source in _PARAM_SOURCES:
                bind_params[pname] = _PARAM_SOURCES[source](user)
            else:
                if pname in url_query:
                    bind_params[pname] = url_query[pname]
                elif default:
                    bind_params[pname] = default

        try:
            result = await db.execute(text(sql_query), bind_params)
            cols = list(result.keys())
            rows = result.fetchall()
            data = [dict(zip(cols, row)) for row in rows]
        except Exception as exc:
            raise HTTPException(400, f"Query error: {str(exc)[:400]}")

    else:
        # --- same logic as proxy_integration ---
        url = intg.get("url") or ""
        if not url.strip():
            raise HTTPException(400, "No URL configured")

        hdrs = dict(intg.get("headers") or {})
        auth_type = intg.get("auth_type") or "NONE"
        auth_value = intg.get("auth_value") or ""
        auth_key_name = intg.get("auth_key_name") or "Authorization"
        if auth_type == "BEARER" and auth_value:
            hdrs["Authorization"] = f"Bearer {auth_value}"
        elif auth_type == "API_KEY" and auth_value:
            hdrs[auth_key_name] = auth_value
        elif auth_type == "BASIC" and auth_value:
            hdrs["Authorization"] = f"Basic {auth_value}"

        qp = dict(intg.get("query_params") or {})
        qp.update({k: v for k, v in request.query_params.items()})
        method = (intg.get("method") or "GET").upper()
        body_str = None
        if method in ("POST", "PUT", "PATCH") and intg.get("body_template"):
            body_str = intg["body_template"]
            hdrs.setdefault("Content-Type", "application/json")

        timeout_s = intg.get("timeout_seconds") or 30
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(float(timeout_s)), verify=False) as http_client:
                resp = await http_client.request(method=method, url=url, headers=hdrs, params=qp or None, content=body_str)
            resp.raise_for_status()
            try:
                body = resp.json()
            except Exception:
                raise HTTPException(502, "External API did not return valid JSON")
        except httpx.TimeoutException:
            raise HTTPException(504, f"External API timed out after {timeout_s}s")
        except httpx.HTTPStatusError as exc:
            raise HTTPException(502, f"External API returned HTTP {exc.response.status_code}")
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(502, f"External API error: {str(exc)[:300]}")

        resp_cfg0 = intg.get("response_config") or {}
        dp = resp_cfg0.get("data_path") or ""
        data = body
        if dp:
            for part in dp.split("."):
                data = data.get(part) if isinstance(data, dict) else None
                if data is None:
                    raise HTTPException(502, f"data_path '{dp}' not found in response")
        if not isinstance(data, list):
            data = [data] if data is not None else []
        cols = list(data[0].keys()) if data else []

    resp_cfg = intg.get("response_config") or {}
    data, cols, fields_meta = _apply_response_config(data, cols, resp_cfg)

    return {
        "integration": name,
        "integration_type": intg["integration_type"],
        "count": len(data),
        "columns": cols,
        "fields": fields_meta,
        "items": data,
        "data": data,
    }


@public_router.get("/proxy/{name}")
async def proxy_integration(
    name: str,
    request: _Request,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Server-side proxy for EXTERNAL integrations — avoids CORS, applies response mapping."""
    r = await db.execute(
        text(f"SELECT {_SELECT_COLS} FROM cfg_integrations WHERE name = :n AND is_active = TRUE"),
        {"n": name},
    )
    row = r.one_or_none()
    if not row:
        raise HTTPException(404, f"Integration '{name}' not found or inactive")
    intg = _row_to_dict(r.keys(), row)

    if intg["integration_type"] != "EXTERNAL":
        raise HTTPException(400, "This endpoint only supports EXTERNAL integrations (use /data/ for INTERNAL)")

    url = intg.get("url") or ""
    if not url.strip():
        raise HTTPException(400, "No URL configured")

    hdrs = dict(intg.get("headers") or {})
    auth_type = intg.get("auth_type") or "NONE"
    auth_value = intg.get("auth_value") or ""
    auth_key_name = intg.get("auth_key_name") or "Authorization"
    if auth_type == "BEARER" and auth_value:
        hdrs["Authorization"] = f"Bearer {auth_value}"
    elif auth_type == "API_KEY" and auth_value:
        hdrs[auth_key_name] = auth_value
    elif auth_type == "BASIC" and auth_value:
        hdrs["Authorization"] = f"Basic {auth_value}"

    # Merge configured static query_params with caller's query params
    qp = dict(intg.get("query_params") or {})
    qp.update({k: v for k, v in request.query_params.items()})

    method = (intg.get("method") or "GET").upper()
    body_str = None
    if method in ("POST", "PUT", "PATCH") and intg.get("body_template"):
        body_str = intg["body_template"]
        hdrs.setdefault("Content-Type", "application/json")

    timeout_s = intg.get("timeout_seconds") or 30
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(float(timeout_s)), verify=False) as http_client:
            resp = await http_client.request(
                method=method, url=url, headers=hdrs, params=qp or None, content=body_str,
            )
        resp.raise_for_status()
        try:
            body = resp.json()
        except Exception:
            raise HTTPException(502, "External API did not return valid JSON")
    except httpx.TimeoutException:
        raise HTTPException(504, f"External API timed out after {timeout_s}s")
    except httpx.HTTPStatusError as exc:
        raise HTTPException(502, f"External API returned HTTP {exc.response.status_code}")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"External API error: {str(exc)[:300]}")

    # Extract array from data_path
    resp_cfg = intg.get("response_config") or {}
    data_path = resp_cfg.get("data_path") or ""
    data = body
    if data_path:
        for part in data_path.split("."):
            if isinstance(data, dict):
                data = data.get(part)
            else:
                data = None
            if data is None:
                raise HTTPException(502, f"data_path '{data_path}' not found in response")

    if not isinstance(data, list):
        # Wrap scalar/dict in list for uniform response
        data = [data] if data is not None else []

    cols = list(data[0].keys()) if data else []
    data, cols, fields_meta = _apply_response_config(data, cols, resp_cfg)

    return {
        "integration": name,
        "count": len(data),
        "columns": cols,
        "fields": fields_meta,
        "items": data,
        "data": data,
    }


# ── Tables list for internal integrations ─────────────────────────────────────

@router.get("/tables")
async def list_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    r = await db.execute(text("""
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND (table_name LIKE 'form_%'
               OR table_name IN ('financial_years','departments','offices',
                                 'budget_heads','app_users','roles'))
        ORDER BY table_name
    """))
    return [row[0] for row in r.all()]


@router.get("/tables/{table_name}/columns")
async def get_table_columns(
    table_name: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    r = await db.execute(text("""
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_name = :t AND table_schema = 'public'
        ORDER BY ordinal_position
    """), {"t": table_name})
    return [{"column": row[0], "type": row[1], "nullable": row[2] == "YES"} for row in r.all()]


# ── Test ──────────────────────────────────────────────────────────────────────

@router.post("/{iid}/test")
async def test_integration(
    iid: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    intg = await _get(db, iid)
    status = "ERROR"
    message = ""
    response_preview = None

    if intg["integration_type"] == "INTERNAL":
        sql_query = intg.get("query_sql") or ""
        if not sql_query.strip():
            raise HTTPException(400, "No SQL query configured")
        safe = sql_query.strip().upper()
        if not safe.startswith("SELECT"):
            raise HTTPException(400, "Internal queries must start with SELECT")
        try:
            result = await db.execute(text(sql_query))
            cols = list(result.keys())
            rows = result.fetchmany(5)
            sample = [dict(zip(cols, row)) for row in rows]
            status = "OK"
            message = f"Query OK — columns: {', '.join(cols)} · {len(sample)} sample row(s)"
            response_preview = _json.dumps(sample, default=str, indent=2)
        except Exception as exc:
            status = "ERROR"
            message = str(exc)[:500]
    else:
        url = intg.get("url") or ""
        if not url.strip():
            raise HTTPException(400, "No URL configured")

        hdrs = intg.get("headers") or {}
        if isinstance(hdrs, str):
            try:
                hdrs = _json.loads(hdrs)
            except Exception:
                hdrs = {}

        auth_type = intg.get("auth_type") or "NONE"
        auth_value = intg.get("auth_value") or ""
        auth_key_name = intg.get("auth_key_name") or "Authorization"

        if auth_type == "BEARER" and auth_value:
            hdrs["Authorization"] = f"Bearer {auth_value}"
        elif auth_type == "API_KEY" and auth_value:
            hdrs[auth_key_name] = auth_value
        elif auth_type == "BASIC" and auth_value:
            hdrs["Authorization"] = f"Basic {auth_value}"

        qp = intg.get("query_params") or {}
        if isinstance(qp, str):
            try:
                qp = _json.loads(qp)
            except Exception:
                qp = {}

        method = (intg.get("method") or "GET").upper()
        body_str = None
        if method in ("POST", "PUT", "PATCH") and intg.get("body_template"):
            body_str = intg["body_template"]
            hdrs.setdefault("Content-Type", "application/json")

        timeout_s = intg.get("timeout_seconds") or 30
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(float(timeout_s)), verify=False
            ) as http_client:
                resp = await http_client.request(
                    method=method,
                    url=url,
                    headers=hdrs,
                    params=qp or None,
                    content=body_str,
                )
            if resp.status_code < 400:
                status = "OK"
                message = f"HTTP {resp.status_code} {resp.reason_phrase}"
            else:
                status = "ERROR"
                message = f"HTTP {resp.status_code} {resp.reason_phrase}"
            try:
                response_preview = _json.dumps(resp.json(), indent=2)[:3000]
            except Exception:
                response_preview = resp.text[:3000]
        except httpx.TimeoutException:
            status = "TIMEOUT"
            message = f"Timed out after {timeout_s}s"
        except Exception as exc:
            status = "ERROR"
            message = str(exc)[:500]

    await db.execute(text("""
        UPDATE cfg_integrations
        SET last_tested_at=NOW(), last_test_status=:status, last_test_message=:msg
        WHERE id=:id
    """), {"id": iid, "status": status, "msg": message})
    await db.commit()

    return {"status": status, "message": message, "response_preview": response_preview}


# ── Ask AI ────────────────────────────────────────────────────────────────────

@router.post("/ask")
async def ask_integration_bot(
    payload: IntegrationAskIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not settings.LLM_ENABLED:
        raise HTTPException(503, "AI assistant is disabled (set LLM_ENABLED=true in .env)")
    if not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI assistant is not configured (set LLM_BASE_URL in .env)")

    tables_result = await db.execute(text("""
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND (table_name LIKE 'form_%'
               OR table_name IN ('financial_years','departments','offices',
                                 'budget_heads','app_users','roles'))
        ORDER BY table_name
    """))
    table_names = [r[0] for r in tables_result.all()]
    schema_lines = []
    for tname in table_names:
        cols_result = await db.execute(text("""
            SELECT column_name, data_type FROM information_schema.columns
            WHERE table_name = :t AND table_schema = 'public'
            ORDER BY ordinal_position LIMIT 15
        """), {"t": tname})
        cols = [f"{r[0]}({r[1].upper()})" for r in cols_result.all()]
        schema_lines.append(f"{tname}: {', '.join(cols)}")
    schema_text = "\n".join(schema_lines)

    system_prompt = (
        "You are an API integration expert for a government finance platform (GFP).\n"
        "You help configure external REST API integrations and internal database queries.\n\n"
        "CAPABILITIES:\n"
        "1. External APIs: URL, method, headers, auth (Bearer/API_Key/Basic), body templates, query params\n"
        "2. Internal DB: Write SQL SELECT queries to expose data programmatically\n"
        "3. Testing: Advise on validation and error handling\n\n"
        f"INTERNAL DB TABLES:\n{schema_text}\n\n"
        "RESPONSE FORMAT — JSON only, no markdown fences:\n"
        '{"suggestion": "the config snippet, SQL query, or guidance text", '
        '"explanation": "one sentence describing what this does"}\n\n'
        "For SQL, use SELECT only. Keep suggestions practical and GFP-specific."
    )

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    for turn in payload.conversation_history[-8:]:
        messages.append({"role": turn.get("role"), "content": turn.get("content", "")})

    ctx = ""
    if payload.current_config:
        ctx = f"\n\n[Current config: {_json.dumps(payload.current_config, indent=2)}]"
    messages.append({"role": "user", "content": payload.question + ctx})

    headers_req = {"Content-Type": "application/json"}
    if settings.LLM_API_KEY:
        headers_req["Authorization"] = f"Bearer {settings.LLM_API_KEY}"

    body = {
        "model": settings.CHAT_MODEL,
        "messages": messages,
        "stream": True,
        "temperature": 0.2,
    }

    content_parts: list[str] = []
    try:
        timeout_cfg = httpx.Timeout(connect=10.0, read=float(settings.LLM_TIMEOUT), write=10.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, verify=False) as http_client:
            async with http_client.stream(
                "POST", f"{settings.LLM_BASE_URL}/chat/completions",
                json=body, headers=headers_req,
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
    content = re.sub(r'<think>[\s\S]*?</think>', '', content).strip()
    cleaned = re.sub(r'^```(?:json)?\s*', '', content)
    cleaned = re.sub(r'\s*```$', '', cleaned).strip()

    suggestion, explanation = "", "AI integration assistant"
    try:
        parsed = _json.loads(cleaned)
        suggestion = (parsed.get("suggestion") or "").strip()
        explanation = (parsed.get("explanation") or "AI integration assistant").strip()
    except Exception:
        m = re.search(r'\{[\s\S]+\}', cleaned)
        if m:
            try:
                parsed = _json.loads(m.group(0))
                suggestion = (parsed.get("suggestion") or "").strip()
                explanation = (parsed.get("explanation") or "").strip()
            except Exception:
                pass
        if not suggestion:
            suggestion = content

    if not suggestion:
        raise HTTPException(422, "AI could not produce a valid response — try rephrasing")

    return {"suggestion": suggestion, "explanation": explanation}
