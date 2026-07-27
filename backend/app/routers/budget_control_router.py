"""
Budget Availability Control API (plan §5 / B6 / §5.1).

The cross-module contract: sanction / bill / procurement / works modules call
GET /api/budget/availability before submit/approve to get the balance + a control
verdict (OK | WARN | HARD_STOP), plus whether an override path exists.

Rule resolution (§5.1#3): among active control rules whose scope matches, most-specific
wins. Handles PERCENTAGE and ABSOLUTE control types (§5.1#4) and freeze enforcement.
"""
from datetime import date
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.services import budget_ledger as ledger

router = APIRouter(prefix="/budget", tags=["Budget Control"])
D0 = Decimal("0")


async def _resolve_rule(db, module: str, txn_type, head, office):
    """Most-specific-wins: rank by how many scope dimensions the rule pins down."""
    rows = (await db.execute(text("""
        SELECT * FROM tb_budget_control_rules
        WHERE is_active
          AND (effective_date IS NULL OR effective_date <= CURRENT_DATE)
          AND (expiry_date   IS NULL OR expiry_date   >= CURRENT_DATE)
          AND (applicable_module IS NULL OR applicable_module = :mod)
          AND (account_head_scope_id IS NULL OR account_head_scope_id = :head)
          AND (office_scope_id IS NULL OR office_scope_id = :office)
          AND (transaction_type IS NULL OR transaction_type = '' OR transaction_type = :tt)
    """), {"mod": module, "head": head, "office": office,
           "tt": str(txn_type) if txn_type is not None else None})).mappings().all()
    if not rows:
        return None

    def specificity(r):
        return (int(r["account_head_scope_id"] is not None)
                + int(r["office_scope_id"] is not None)
                + int(bool(r["transaction_type"])))
    return max(rows, key=specificity)


async def _active_freeze(db, fy, module, office):
    return (await db.execute(text("""
        SELECT freeze_request_number, freeze_type, allowed_exceptions FROM tb_budget_freeze_periods
        WHERE is_active
          AND financial_year_id = :fy
          AND (module_scope IS NULL OR module_scope = :mod)
          AND (office_scope_id IS NULL OR office_scope_id = :office)
          AND freeze_type IN ('HARD','FULL_CLOSE')
          AND (period_start IS NULL OR period_start <= CURRENT_DATE)
          AND (period_end   IS NULL OR period_end   >= CURRENT_DATE)
        LIMIT 1
    """), {"fy": fy, "mod": module, "office": office})).mappings().first()


async def availability_verdict(db, fy, head, office=None, dept=None, txn_type=None, module="BUDGET", amount=0):
    """Core budget-availability computation — reusable by the API and by other modules
    (e.g. Sanction's pre-submit check). Returns the same dict the /availability endpoint returns."""
    snap = await ledger.get_snapshot(db, fy, head, office, dept)
    avail = ledger.compute_available(snap) if snap.get("id") else snap.get("available_balance", D0)
    allocation = ledger._dec(snap.get("total_allocation")) + ledger._dec(snap.get("supplementary_addition"))
    used = (ledger._dec(snap.get("committed_amount")) + ledger._dec(snap.get("expenditure_amount"))
            + ledger._dec(snap.get("reserved_amount")))
    req = Decimal(str(amount or 0))

    verdict, message = "OK", "Budget available."
    rule = await _resolve_rule(db, module, txn_type, head, office)

    if req > avail:
        verdict = "HARD_STOP"
        message = f"Requested {req} exceeds available balance {avail}."
    elif rule:
        ctype = (rule["control_type"] or "").upper()
        if ctype == "PERCENTAGE" and allocation > 0:
            util = (used + req) / allocation * 100
            hard = ledger._dec(rule["hard_stop_threshold_pct"])
            warn = ledger._dec(rule["warning_threshold_pct"])
            if hard and util >= hard:
                verdict, message = "HARD_STOP", f"Utilization {util:.1f}% ≥ hard stop {hard}%."
            elif warn and util >= warn:
                verdict, message = "WARN", f"Utilization {util:.1f}% ≥ warning {warn}%."
        elif ctype == "ABSOLUTE":
            if req > avail:
                verdict, message = "HARD_STOP", "Requested amount exceeds absolute available balance."

    frz = await _active_freeze(db, fy, module, office)
    if frz:
        exc = (frz["allowed_exceptions"] or "")
        if module not in exc:
            verdict = "HARD_STOP"
            message = f"Blocked by active freeze {frz['freeze_request_number']} ({frz['freeze_type']})."

    override_allowed = bool(rule and rule["override_role"]) and verdict == "HARD_STOP"
    return {
        "financial_year_id": fy, "account_head_id": head, "office_id": office, "department_id": dept,
        "available_balance": float(avail), "allocation": float(allocation),
        "committed": float(ledger._dec(snap.get("committed_amount"))),
        "expenditure": float(ledger._dec(snap.get("expenditure_amount"))),
        "reserved": float(ledger._dec(snap.get("reserved_amount"))),
        "requested": float(req), "verdict": verdict, "message": message,
        "rule_id": (rule["id"] if rule else None), "rule_code": (rule["rule_code"] if rule else None),
        "override_role": (rule["override_role"] if rule else None), "override_allowed": override_allowed,
    }


@router.get("/availability")
async def availability(
    fy: int = Query(..., description="financial_year_id"),
    head: int = Query(..., description="account_head_id (Budget Head)"),
    office: Optional[int] = Query(None),
    dept: Optional[int] = Query(None),
    txn_type: Optional[int] = Query(None, description="t_code id of the requesting transaction"),
    module: str = Query("BUDGET", description="calling module code"),
    amount: Decimal = Query(Decimal("0"), description="amount the caller wants to spend/commit"),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    return await availability_verdict(db, fy, head, office, dept, txn_type, module, amount)


@router.get("/ledger")
async def ledger_entries(
    fy: Optional[int] = None, head: Optional[int] = None, office: Optional[int] = None,
    limit: int = 100, db: AsyncSession = Depends(get_db), user=Depends(get_current_user),
):
    where, params = ["1=1"], {}
    if fy is not None:     where.append("financial_year_id=:fy"); params["fy"] = fy
    if head is not None:   where.append("account_head_id=:h");    params["h"] = head
    if office is not None: where.append("office_id=:o");          params["o"] = office
    rows = (await db.execute(text(
        f"SELECT * FROM tb_budget_ledger_entries WHERE {' AND '.join(where)} "
        f"ORDER BY id DESC LIMIT {int(limit)}"), params)).mappings().all()
    return {"entries": [dict(r) for r in rows]}
