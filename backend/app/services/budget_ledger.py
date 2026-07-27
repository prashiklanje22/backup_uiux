"""
Budget Availability Control Engine — ledger maintenance + availability calc.

The one genuinely custom-code component of the Budget module (plan §5 / B6 / §5.1).
Maintains tb_budget_balance_snapshots (current balances, one row per
FY × account_head × office × department) and tb_budget_ledger_entries (append-only
movement log). All mutations lock the snapshot row (SELECT … FOR UPDATE) so
concurrent transactions cannot both pass on the same balance (§5.1#5).

available_balance = opening_provision + total_allocation + supplementary_addition
                  + reappropriation_in − reappropriation_out − surrendered_amount
                  − committed_amount − expenditure_amount − reserved_amount   (§5.1#1)
"""
from decimal import Decimal
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

D0 = Decimal("0")

# txn_type → (snapshot column it accumulates, availability direction for the ledger log)
TXN_COLUMN = {
    "ALLOCATION":     ("total_allocation",      +1),
    "SUPPLEMENTARY":  ("supplementary_addition", +1),
    "REAPP_IN":       ("reappropriation_in",     +1),
    "REAPP_OUT":      ("reappropriation_out",    -1),
    "SURRENDER":      ("surrendered_amount",     -1),
    "DISTRIBUTION":   ("total_distribution",      0),  # tracked; head availability unchanged (§13.1)
    "COMMITMENT":     ("committed_amount",       -1),
    "EXPENDITURE":    ("expenditure_amount",     -1),
}

_AVAIL_COLS = ("opening_provision", "total_allocation", "supplementary_addition",
               "reappropriation_in", "reappropriation_out", "surrendered_amount",
               "committed_amount", "expenditure_amount", "reserved_amount")


def _dec(v) -> Decimal:
    return Decimal(str(v)) if v is not None else D0


def compute_available(s: dict) -> Decimal:
    g = lambda k: _dec(s.get(k))
    return (g("opening_provision") + g("total_allocation") + g("supplementary_addition")
            + g("reappropriation_in") - g("reappropriation_out") - g("surrendered_amount")
            - g("committed_amount") - g("expenditure_amount") - g("reserved_amount"))


async def _lock_snapshot(db: AsyncSession, fy: int, head: int, office, dept) -> dict:
    """Ensure the snapshot row exists, then lock it FOR UPDATE and return it as a dict."""
    office = office or 0
    dept = dept or 0
    await db.execute(text("""
        INSERT INTO tb_budget_balance_snapshots
            (financial_year_id, account_head_id, office_id, department_id,
             opening_provision, total_allocation, total_distribution, supplementary_addition,
             reappropriation_in, reappropriation_out, surrendered_amount, committed_amount,
             expenditure_amount, reserved_amount)
        VALUES (:fy,:h,:o,:d, 0,0,0,0,0,0,0,0,0,0)
        ON CONFLICT (financial_year_id, account_head_id, office_id, department_id) DO NOTHING
    """), {"fy": fy, "h": head, "o": office, "d": dept})
    row = (await db.execute(text("""
        SELECT * FROM tb_budget_balance_snapshots
        WHERE financial_year_id=:fy AND account_head_id=:h AND office_id=:o AND department_id=:d
        FOR UPDATE
    """), {"fy": fy, "h": head, "o": office, "d": dept})).mappings().first()
    return dict(row)


async def _write_ledger(db, snap, txn_type, amount, direction, avail_after,
                        source_module, source_table, source_record_id, created_by, remarks):
    await db.execute(text("""
        INSERT INTO tb_budget_ledger_entries
            (financial_year_id, account_head_id, office_id, department_id, txn_type,
             source_module, source_table, source_record_id, amount, direction,
             balance_after, remarks, created_by)
        VALUES (:fy,:h,:o,:d,:tt,:sm,:st,:sr,:amt,:dir,:bal,:rem,:cb)
    """), {"fy": snap["financial_year_id"], "h": snap["account_head_id"],
           "o": snap["office_id"], "d": snap["department_id"], "tt": txn_type,
           "sm": source_module, "st": source_table, "sr": source_record_id,
           "amt": amount, "dir": direction, "bal": avail_after, "rem": remarks, "cb": created_by})


async def apply_movement(db: AsyncSession, *, fy: int, head: int, office=None, dept=None,
                         txn_type: str, amount, source_module="BUDGET", source_table=None,
                         source_record_id=None, created_by=None, remarks=None) -> Decimal:
    """Apply an approved budget movement to the snapshot + ledger. Returns new available_balance."""
    if txn_type not in TXN_COLUMN:
        raise ValueError(f"Unknown budget txn_type: {txn_type}")
    col, direction = TXN_COLUMN[txn_type]
    amt = _dec(amount)
    snap = await _lock_snapshot(db, fy, head, office, dept)
    snap[col] = _dec(snap.get(col)) + amt
    avail = compute_available(snap)   # available_balance is a GENERATED column — DB recomputes it
    await db.execute(text(f"""
        UPDATE tb_budget_balance_snapshots
        SET {col}=:v, last_updated_at=:ts
        WHERE id=:id
    """), {"v": snap[col], "ts": datetime.now(timezone.utc), "id": snap["id"]})
    await _write_ledger(db, snap, txn_type, amt, direction, avail,
                        source_module, source_table, source_record_id, created_by, remarks)
    return avail


async def _adjust_reserved(db, fy, head, office, dept, delta: Decimal, created_by=None,
                           source_table=None, source_record_id=None, remarks=None,
                           also_committed: Decimal = D0):
    snap = await _lock_snapshot(db, fy, head, office, dept)
    snap["reserved_amount"] = _dec(snap.get("reserved_amount")) + delta
    if snap["reserved_amount"] < 0:
        snap["reserved_amount"] = D0
    if also_committed:
        snap["committed_amount"] = _dec(snap.get("committed_amount")) + also_committed
    avail = compute_available(snap)   # available_balance is a GENERATED column — DB recomputes it
    await db.execute(text("""
        UPDATE tb_budget_balance_snapshots
        SET reserved_amount=:r, committed_amount=:c, last_updated_at=:ts
        WHERE id=:id
    """), {"r": snap["reserved_amount"], "c": snap["committed_amount"],
           "ts": datetime.now(timezone.utc), "id": snap["id"]})
    return avail


# ── Reservation lifecycle (§5.1#1): reserve@Submit → commit@Approve → release@Return/Reject ──
async def reserve(db, *, fy, head, office=None, dept=None, amount, created_by=None,
                  source_table=None, source_record_id=None):
    return await _adjust_reserved(db, fy, head, office, dept, _dec(amount), created_by,
                                  source_table, source_record_id, "reserve@submit")

async def commit_reserved(db, *, fy, head, office=None, dept=None, amount, created_by=None,
                          source_table=None, source_record_id=None):
    """Move funds from reserved → committed on approval."""
    return await _adjust_reserved(db, fy, head, office, dept, -_dec(amount), created_by,
                                  source_table, source_record_id, "commit@approve",
                                  also_committed=_dec(amount))

async def release_reserved(db, *, fy, head, office=None, dept=None, amount, created_by=None,
                           source_table=None, source_record_id=None):
    """Release a reservation on return/reject (no commitment)."""
    return await _adjust_reserved(db, fy, head, office, dept, -_dec(amount), created_by,
                                  source_table, source_record_id, "release@return")


# ── Approval hook: map an approved budget record → ledger movement(s) ──────────
# Simple one-movement forms: (table, txn_type, amount_col, head_col, office_col, dept_col, fy_col)
_FORM_MOVEMENTS = {
    "budget_allocation":     ("tb_budget_allocations",           "ALLOCATION",    "total_allocation",       "account_head_id", None,        "receiving_department_id", "financial_year_id"),
    "budget_supplementary":  ("tb_budget_supplementary_requests","SUPPLEMENTARY", "additional_requirement", "account_head_id", None,        "department_id",           "financial_year_id"),
    "budget_surrender":      ("tb_budget_surrenders",            "SURRENDER",     "amount_surrendered",     "account_head_id", "office_id", None,                      "financial_year_id"),
    # Sanction order approval commits budget (available → committed) — the Budget↔Sanction contract
    "sanction_order":        ("tb_sanction_order",               "COMMITMENT",    "sanction_amount",        "account_head_id", "office_id", None,                      "financial_year_id"),
}


async def on_application_approved(db: AsyncSession, form_code: str, record_id: int, user_id=None) -> Optional[str]:
    """Called from the workflow APPROVE action. Posts the approved budget record to the
    ledger. Best-effort — returns a short note or None; never raises to the caller."""
    try:
        if form_code in _FORM_MOVEMENTS:
            tbl, txn, amt_c, head_c, off_c, dept_c, fy_c = _FORM_MOVEMENTS[form_code]
            r = (await db.execute(text(f"SELECT * FROM {tbl} WHERE id=:id"), {"id": record_id})).mappings().first()
            if not r or not r.get(head_c):
                return None
            await apply_movement(db, fy=r[fy_c], head=r[head_c],
                                 office=(r.get(off_c) if off_c else None),
                                 dept=(r.get(dept_c) if dept_c else None),
                                 txn_type=txn, amount=r.get(amt_c) or 0,
                                 source_table=tbl, source_record_id=record_id,
                                 created_by=user_id, remarks=f"approve {form_code}#{record_id}")
            return f"{txn} posted"

        if form_code == "budget_reappropriation":
            r = (await db.execute(text("SELECT * FROM tb_budget_reappropriations WHERE id=:id"), {"id": record_id})).mappings().first()
            if not r:
                return None
            amt = r.get("amount_proposed") or 0
            await apply_movement(db, fy=r["financial_year_id"], head=r["from_account_head_id"],
                                 office=r.get("from_office_id"), txn_type="REAPP_OUT", amount=amt,
                                 source_table="tb_budget_reappropriations", source_record_id=record_id,
                                 created_by=user_id, remarks=f"reapp out #{record_id}")
            await apply_movement(db, fy=r["financial_year_id"], head=r["to_account_head_id"],
                                 office=r.get("to_office_id"), txn_type="REAPP_IN", amount=amt,
                                 source_table="tb_budget_reappropriations", source_record_id=record_id,
                                 created_by=user_id, remarks=f"reapp in #{record_id}")
            return "REAPP_IN/OUT posted"

        if form_code == "budget_distribution":
            r = (await db.execute(text("SELECT * FROM tb_budget_distributions WHERE id=:id"), {"id": record_id})).mappings().first()
            if not r or not r.get("parent_allocation_id"):
                return None
            alloc = (await db.execute(text("SELECT financial_year_id, account_head_id FROM tb_budget_allocations WHERE id=:id"),
                                      {"id": r["parent_allocation_id"]})).mappings().first()
            if not alloc:
                return None
            await apply_movement(db, fy=alloc["financial_year_id"], head=alloc["account_head_id"],
                                 office=r.get("receiving_office_id"), txn_type="DISTRIBUTION",
                                 amount=r.get("amount_distributed") or 0,
                                 source_table="tb_budget_distributions", source_record_id=record_id,
                                 created_by=user_id, remarks=f"distribution #{record_id}")
            return "DISTRIBUTION posted"

        if form_code == "sanction_cancellation":
            # Release the committed budget of the cancelled sanction order by the unutilized amount
            r = (await db.execute(text("SELECT * FROM tb_sanction_cancellation WHERE id=:id"), {"id": record_id})).mappings().first()
            if not r or not r.get("original_sanction_id"):
                return None
            o = (await db.execute(text("SELECT financial_year_id, account_head_id, office_id FROM tb_sanction_order WHERE id=:id"),
                                  {"id": r["original_sanction_id"]})).mappings().first()
            if not o or not o.get("account_head_id"):
                return None
            await apply_movement(db, fy=o["financial_year_id"], head=o["account_head_id"], office=o.get("office_id"),
                                 txn_type="COMMITMENT", amount=-_dec(r.get("unutilized_amount") or 0),
                                 source_table="tb_sanction_cancellation", source_record_id=record_id,
                                 created_by=user_id, remarks=f"cancel-release #{record_id}")
            return "COMMITMENT released"

        if form_code == "bill":
            # Bill approval = actual EXPENDITURE against budget; if linked to a sanction order,
            # relieve that order's COMMITMENT by the bill amount (commitment → expenditure).
            r = (await db.execute(text("SELECT * FROM tb_bill WHERE id=:id"), {"id": record_id})).mappings().first()
            if not r or not r.get("account_head_id"):
                return None
            net = _dec(r.get("net_amount") or 0)
            await apply_movement(db, fy=r.get("financial_year_id"), head=r["account_head_id"],
                                 office=r.get("office_id"), dept=r.get("department_id"),
                                 txn_type="EXPENDITURE", amount=net,
                                 source_table="tb_bill", source_record_id=record_id,
                                 created_by=user_id, remarks=f"approve bill#{record_id}")
            note = "EXPENDITURE posted"
            if r.get("sanction_order_id"):
                o = (await db.execute(text("SELECT financial_year_id, account_head_id, office_id FROM tb_sanction_order WHERE id=:id"),
                                      {"id": r["sanction_order_id"]})).mappings().first()
                if o and o.get("account_head_id"):
                    await apply_movement(db, fy=o["financial_year_id"], head=o["account_head_id"], office=o.get("office_id"),
                                         txn_type="COMMITMENT", amount=-net,
                                         source_table="tb_bill", source_record_id=record_id,
                                         created_by=user_id, remarks=f"bill-relieve-commitment #{record_id}")
                    note += " + COMMITMENT relieved"
            return note
    except Exception as exc:  # never break the approval flow
        return f"ledger-skip: {exc}"
    return None


async def get_snapshot(db: AsyncSession, fy: int, head: int, office=None, dept=None) -> dict:
    office = office or 0
    dept = dept or 0
    row = (await db.execute(text("""
        SELECT * FROM tb_budget_balance_snapshots
        WHERE financial_year_id=:fy AND account_head_id=:h AND office_id=:o AND department_id=:d
    """), {"fy": fy, "h": head, "o": office, "d": dept})).mappings().first()
    if not row:
        return {c: D0 for c in _AVAIL_COLS} | {"available_balance": D0, "total_distribution": D0}
    return dict(row)
