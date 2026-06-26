from __future__ import annotations
import re
import json as _json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from pydantic import BaseModel
from typing import Optional
import httpx
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings
from app.models.config_models import CfgProcedure

router = APIRouter(prefix="/admin/procedures", tags=["Procedures"])


class ProcedureIn(BaseModel):
    name: str
    display_name: str
    description: Optional[str] = None
    sql: str
    is_active: bool = True


def _to_dict(p: CfgProcedure) -> dict:
    return {
        "id": p.id,
        "name": p.name,
        "display_name": p.display_name,
        "description": p.description,
        "sql": p.sql,
        "is_active": p.is_active,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


@router.get("")
async def list_procedures(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    rows = (await db.execute(select(CfgProcedure).order_by(CfgProcedure.display_name))).scalars().all()
    return [_to_dict(r) for r in rows]


@router.post("", status_code=201)
async def create_procedure(payload: ProcedureIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    p = CfgProcedure(**payload.model_dump())
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return _to_dict(p)


@router.put("/{proc_id}")
async def update_procedure(proc_id: int, payload: ProcedureIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    p = (await db.execute(select(CfgProcedure).where(CfgProcedure.id == proc_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(404, "Procedure not found")
    for k, v in payload.model_dump().items():
        setattr(p, k, v)
    await db.commit()
    await db.refresh(p)
    return _to_dict(p)


@router.delete("/{proc_id}", status_code=204)
async def delete_procedure(proc_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    p = (await db.execute(select(CfgProcedure).where(CfgProcedure.id == proc_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(404, "Procedure not found")
    await db.delete(p)
    await db.commit()


@router.get("/{proc_id}/params")
async def get_procedure_params(proc_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    """Return detected parameters for a procedure — queries pg_proc if deployed, parses SQL as fallback."""
    p = (await db.execute(select(CfgProcedure).where(CfgProcedure.id == proc_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(404, "Procedure not found")

    # Try information_schema.parameters (only works after Deploy)
    try:
        res = await db.execute(text("""
            SELECT parameter_name, data_type, ordinal_position
            FROM information_schema.parameters
            WHERE specific_schema = 'public'
              AND routine_name = :name
              AND parameter_mode = 'IN'
            ORDER BY ordinal_position
        """), {"name": p.name})
        rows = res.fetchall()
        if rows:
            return [{"name": r[0], "type": r[1], "position": r[2]} for r in rows]
    except Exception:
        pass

    # Fallback — parse the SQL signature
    params = _parse_params_from_sql(p.sql)
    return params


def _parse_params_from_sql(sql: str) -> list:
    import re
    m = re.search(r'(?:PROCEDURE|FUNCTION)\s+\w+\s*\(([^)]+)\)', sql, re.IGNORECASE)
    if not m:
        return []
    params = []
    for i, part in enumerate(m.group(1).split(',')):
        part = part.strip()
        if not part:
            continue
        tokens = [t for t in part.split() if t.upper() not in ('IN', 'OUT', 'INOUT')]
        if tokens:
            params.append({"name": tokens[0], "type": tokens[1].lower() if len(tokens) > 1 else "text", "position": i + 1})
    return params


class RunPayload(BaseModel):
    params: dict = {}


@router.post("/{proc_id}/run")
async def run_procedure(
    proc_id: int,
    payload: RunPayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Execute CALL procedure_name(...) with the provided param values."""
    p = (await db.execute(select(CfgProcedure).where(CfgProcedure.id == proc_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(404, "Procedure not found")

    params_meta = _parse_params_from_sql(p.sql)
    try:
        res = await db.execute(text("""
            SELECT parameter_name, data_type, ordinal_position
            FROM information_schema.parameters
            WHERE specific_schema = 'public'
              AND routine_name = :name
              AND parameter_mode = 'IN'
            ORDER BY ordinal_position
        """), {"name": p.name})
        rows = res.fetchall()
        if rows:
            params_meta = [{"name": r[0], "type": r[1], "position": r[2]} for r in rows]
    except Exception:
        pass

    if params_meta:
        placeholders = ", ".join(f":{pm['name']}" for pm in params_meta)
        call_sql = f"CALL {p.name}({placeholders})"
        bound = {pm["name"]: payload.params.get(pm["name"]) for pm in params_meta}
    else:
        call_sql = f"CALL {p.name}()"
        bound = {}

    try:
        await db.execute(text("SAVEPOINT run_proc"))
        await db.execute(text(call_sql), bound)
        await db.execute(text("RELEASE SAVEPOINT run_proc"))
        await db.commit()
        return {"success": True, "message": f"'{p.name}' executed successfully"}
    except Exception as e:
        try:
            await db.execute(text("ROLLBACK TO SAVEPOINT run_proc"))
        except Exception:
            pass
        raise HTTPException(400, f"Run failed: {str(e)[:500]}")


@router.post("/{proc_id}/deploy")
async def deploy_procedure(proc_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    """Execute the CREATE OR REPLACE PROCEDURE/FUNCTION SQL against the database."""
    p = (await db.execute(select(CfgProcedure).where(CfgProcedure.id == proc_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(404, "Procedure not found")
    try:
        await db.execute(text(p.sql))
        await db.commit()
        return {"success": True, "message": f"Procedure '{p.name}' deployed successfully"}
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Deploy failed: {str(e)[:500]}")


# ─── AI Procedure Generator ────────────────────────────────────────────────────

class ProcedureAskIn(BaseModel):
    question: str
    current_sql: Optional[str] = None
    conversation_history: list = []


@router.post("/ask")
async def ask_procedure_bot(
    payload: ProcedureAskIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Generate a CREATE OR REPLACE PROCEDURE/FUNCTION from a natural-language description."""
    if not settings.LLM_ENABLED:
        raise HTTPException(503, "AI assistant is disabled (set LLM_ENABLED=true in .env)")
    if not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI assistant is not configured (set LLM_BASE_URL in .env)")

    # Build schema context — same tables as lookup designer
    tables_result = await db.execute(text("""
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND (table_name LIKE 'form_%' OR table_name IN (
                'financial_years','departments','offices',
                'budget_heads','app_users','roles'
              ))
        ORDER BY table_name
    """))
    table_names = [r[0] for r in tables_result.all()]

    schema_lines = []
    for tname in table_names:
        cols_result = await db.execute(text("""
            SELECT column_name, data_type FROM information_schema.columns
            WHERE table_name = :t AND table_schema = 'public'
            ORDER BY ordinal_position LIMIT 25
        """), {"t": tname})
        cols = [f"{r[0]}({r[1].upper()})" for r in cols_result.all()]
        schema_lines.append(f"{tname}: {', '.join(cols)}")

    schema_text = "\n".join(schema_lines)

    system_prompt = (
        "You are a PostgreSQL PL/pgSQL expert for a government finance platform (GFP).\n"
        "You write CREATE OR REPLACE PROCEDURE or FUNCTION statements.\n\n"
        "STRICT RULES:\n"
        "1. Always use CREATE OR REPLACE PROCEDURE or CREATE OR REPLACE FUNCTION\n"
        "2. Use PL/pgSQL as the language unless the user specifies otherwise\n"
        "3. Use explicit parameter names with types (e.g. p_quantity INT, p_department_id INT)\n"
        "4. Include a BEGIN...END block with the logic\n"
        "5. For loops over a count, use: FOR i IN 1..p_quantity LOOP ... END LOOP\n"
        "6. No trailing semicolon after the closing $$ delimiter\n"
        "7. Always end with LANGUAGE plpgsql\n\n"
        f"DATABASE SCHEMA:\n{schema_text}\n\n"
        "RESPONSE FORMAT — JSON only, no markdown fences:\n"
        '{"sql": "CREATE OR REPLACE PROCEDURE ...", "explanation": "one sentence describing what this procedure does"}\n\n'
        "EXAMPLE:\n"
        '{"sql": "CREATE OR REPLACE PROCEDURE expand_stock(p_source_id INT, p_qty INT, p_dept_id INT)\\nLANGUAGE plpgsql AS $$\\nBEGIN\\n  FOR i IN 1..p_qty LOOP\\n    INSERT INTO form_inventory (department_id) VALUES (p_dept_id);\\n  END LOOP;\\nEND;\\n$$", '
        '"explanation": "Creates one inventory row per unit of stock quantity"}'
    )

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    for turn in payload.conversation_history[-8:]:
        messages.append({"role": turn.get("role"), "content": turn.get("content", "")})

    ctx = f"\n\n[Current SQL in editor:\n{payload.current_sql}]" if payload.current_sql else ""
    messages.append({"role": "user", "content": payload.question + ctx})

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
                "POST", f"{settings.LLM_BASE_URL}/chat/completions",
                json=body, headers=headers,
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

    sql, explanation = "", "Generated procedure"
    try:
        parsed      = _json.loads(cleaned)
        sql         = (parsed.get("sql") or "").strip()
        explanation = (parsed.get("explanation") or "Generated procedure").strip()
    except Exception:
        m = re.search(r'\{[\s\S]+\}', cleaned)
        if m:
            try:
                parsed      = _json.loads(m.group(0))
                sql         = (parsed.get("sql") or "").strip()
                explanation = (parsed.get("explanation") or "").strip()
            except Exception:
                pass
        if not sql:
            m2 = re.search(r'CREATE\s+OR\s+REPLACE\s+(?:PROCEDURE|FUNCTION)[\s\S]+', content, re.IGNORECASE)
            if m2:
                sql = m2.group(0).strip()

    if not sql:
        raise HTTPException(422, "AI could not produce a valid procedure — try rephrasing your description")

    return {"sql": sql, "explanation": explanation}
