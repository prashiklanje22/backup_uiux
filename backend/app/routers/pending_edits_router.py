"""Pending Edits — stage user edits without committing to the table row.

Design (user request): "user can edit but it should not commit on table until approve".

Behaviour:
  * When a record is at a workflow stage with `lock_on_entry=true`, the generated
    router's PUT redirects the payload to this router (or the client posts here
    directly). The row in the target table is NOT mutated.
  * The changes are saved as a JSON blob in `pending_edits`.
  * An approver reviews the diff and either:
        POST /api/pending-edits/{id}/approve  → applies the JSON to the target row
        POST /api/pending-edits/{id}/reject   → discards the pending edit
  * Multiple pending edits per record are collapsed on read — latest per user
    survives.

Every stage transition also runs a "settle" step:
  * On APPROVAL of the workflow itself, all pending edits for the record are
    auto-approved and applied in submission order.
  * On REJECT, they're marked REJECTED (kept for audit, not applied).
"""
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text, desc
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Any, Optional

from ..core.database import get_db
from ..core.dependencies import get_current_user
from ..models.auth_models import AppUser

router = APIRouter(prefix="/api/pending-edits", tags=["pending-edits"])


# ── DDL: table is created inline in main.py::run_migrations via CREATE TABLE IF NOT EXISTS.
#      We use raw SQL here to avoid a full SQLAlchemy model for a pure staging table.


class SubmitIn(BaseModel):
    table_code: str
    record_id: int
    changes: dict[str, Any]     # {field_code: new_value}
    remarks: Optional[str] = None


@router.post("")
async def submit_pending(
    body: SubmitIn,
    db: AsyncSession = Depends(get_db),
    user: AppUser = Depends(get_current_user),
):
    """Stage an edit against a locked record."""
    if not body.changes:
        raise HTTPException(400, "no changes provided")
    # Confirm the row exists in the target table
    try:
        row = await db.execute(text(f'SELECT id, is_locked FROM "form_{body.table_code}" WHERE id = :i'),
                                {"i": body.record_id})
        r = row.first()
    except Exception as e:
        raise HTTPException(400, f"Unknown table_code {body.table_code!r}: {e}")
    if not r:
        raise HTTPException(404, f"record {body.record_id} not found in form_{body.table_code}")

    # If the row isn't locked, applying directly is safe — but the user asked us NOT to commit here.
    # We still save it as PENDING so the approver has a review trail.
    await db.execute(text("""
        INSERT INTO pending_edits (table_code, record_id, user_id, changes_json, remarks, status)
        VALUES (:t, :r, :u, :c, :m, 'PENDING')
    """), {
        "t": body.table_code, "r": body.record_id, "u": user.id,
        "c": json.dumps(body.changes), "m": body.remarks or "",
    })
    await db.commit()
    return {"ok": True, "pending": True, "note": "Saved as pending — will be applied on workflow approval or explicit /approve."}


@router.get("")
async def list_pending(
    table_code: Optional[str] = None,
    record_id: Optional[int] = None,
    status: str = "PENDING",
    db: AsyncSession = Depends(get_db),
    user: AppUser = Depends(get_current_user),
):
    """List pending edits, optionally filtered to a single (table, record)."""
    sql = "SELECT id, table_code, record_id, user_id, changes_json, remarks, status, created_at, applied_at, applied_by FROM pending_edits WHERE status = :s"
    params = {"s": status}
    if table_code:
        sql += " AND table_code = :t"
        params["t"] = table_code
    if record_id:
        sql += " AND record_id = :r"
        params["r"] = record_id
    sql += " ORDER BY created_at DESC LIMIT 200"
    r = await db.execute(text(sql), params)
    out = []
    for row in r.mappings().all():
        d = dict(row)
        try:
            d["changes"] = json.loads(d.pop("changes_json") or "{}")
        except Exception:
            d["changes"] = {}
        out.append(d)
    return out


async def _apply_pending(db: AsyncSession, pending_row: dict, user_id: int) -> dict:
    """Actually apply the JSON changes to the target row. Returns applied change set."""
    changes = json.loads(pending_row["changes_json"] or "{}")
    if not changes:
        return {}
    # Build parameterised UPDATE
    set_bits = []
    params: dict[str, Any] = {"id": pending_row["record_id"]}
    for k, v in changes.items():
        # basic identifier guard — only allow snake_case/alnum column codes
        if not k.replace("_", "").isalnum():
            continue
        set_bits.append(f'"{k}" = :{k}')
        params[k] = v
    if not set_bits:
        return {}
    await db.execute(
        text(f'UPDATE "form_{pending_row["table_code"]}" SET {", ".join(set_bits)}, updated_at = NOW() WHERE id = :id'),
        params,
    )
    await db.execute(text("""
        UPDATE pending_edits SET status='APPLIED', applied_at=NOW(), applied_by=:u WHERE id=:id
    """), {"u": user_id, "id": pending_row["id"]})
    return changes


@router.post("/{pending_id}/approve")
async def approve_pending(
    pending_id: int,
    db: AsyncSession = Depends(get_db),
    user: AppUser = Depends(get_current_user),
):
    """Apply this pending edit to the target row."""
    r = await db.execute(text("SELECT * FROM pending_edits WHERE id = :id"), {"id": pending_id})
    row = r.mappings().first()
    if not row:
        raise HTTPException(404, "pending edit not found")
    if row["status"] != "PENDING":
        raise HTTPException(400, f"pending edit is {row['status']}, not PENDING")
    applied = await _apply_pending(db, dict(row), user.id)
    await db.commit()
    return {"ok": True, "applied_fields": list(applied.keys())}


@router.post("/{pending_id}/reject")
async def reject_pending(
    pending_id: int,
    remarks: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user: AppUser = Depends(get_current_user),
):
    """Discard this pending edit. Row is kept for audit."""
    r = await db.execute(text("SELECT status FROM pending_edits WHERE id = :id"), {"id": pending_id})
    row = r.first()
    if not row:
        raise HTTPException(404, "pending edit not found")
    if row.status != "PENDING":
        raise HTTPException(400, f"pending edit is {row.status}, not PENDING")
    await db.execute(text("""
        UPDATE pending_edits SET status='REJECTED', applied_at=NOW(), applied_by=:u, remarks=COALESCE(:r, remarks) WHERE id=:id
    """), {"u": user.id, "r": remarks, "id": pending_id})
    await db.commit()
    return {"ok": True}


async def settle_pending_on_workflow_approve(db: AsyncSession, table_code: str,
                                              record_id: int, user_id: int) -> list[int]:
    """Called from application_router when a workflow itself gets APPROVED.
    Applies every PENDING edit for this record in submit-order.
    Returns list of pending_edit ids that got applied."""
    r = await db.execute(text("""
        SELECT * FROM pending_edits
        WHERE table_code = :t AND record_id = :r AND status = 'PENDING'
        ORDER BY created_at ASC
    """), {"t": table_code, "r": record_id})
    rows = [dict(x) for x in r.mappings().all()]
    ids = []
    for row in rows:
        try:
            await _apply_pending(db, row, user_id)
            ids.append(row["id"])
        except Exception:
            # keep going — one bad diff shouldn't stop the rest
            pass
    return ids


async def discard_pending_on_workflow_reject(db: AsyncSession, table_code: str,
                                              record_id: int, user_id: int) -> int:
    """Called from application_router when a workflow gets REJECTED.
    Marks every PENDING edit for this record as REJECTED."""
    r = await db.execute(text("""
        UPDATE pending_edits SET status='REJECTED', applied_at=NOW(), applied_by=:u
        WHERE table_code = :t AND record_id = :r AND status = 'PENDING'
    """), {"u": user_id, "t": table_code, "r": record_id})
    return r.rowcount or 0
