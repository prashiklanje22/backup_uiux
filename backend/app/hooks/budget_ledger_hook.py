"""
Budget workflow post-status-change hook.

Fires from the generated router's workflow_action endpoint (sidebar flow) via
run_hooks(table_code, "after_status_change", db, record). On APPROVE it:
  1. Locks the approved record (spec §9.1 step 7 — "lock approved budget record").
  2. Posts the record to the budget balance ledger via budget_ledger
     (allocation/supplementary/surrender/reappropriation/distribution; estimate is
     a proposal and is intentionally excluded inside the service).

This makes the budget-availability engine work under the sidebar-driven flow, where
approvals go through the generated router (not application_router.perform_action,
which is the inbox flow the ledger hook was originally wired into).
"""
from __future__ import annotations
import logging
from sqlalchemy import text
from app.core.hook_registry import register
from app.services import budget_ledger

logger = logging.getLogger(__name__)

# The 6 workflow-enabled budget forms (workflow_code = BUDGET_STD)
_BUDGET_WORKFLOW_FORMS = [
    "budget_estimate",
    "budget_allocation",
    "budget_distribution",
    "budget_reappropriation",
    "budget_surrender",
    "budget_supplementary",
]


def _make_hook(form_code: str):
    async def _on_status_change(db, record):
        # record.status is already the NEW status at this point
        if getattr(record, "status", None) != "APPROVED":
            return
        # 1) Lock the approved record (is_locked is a physical column not exposed on the
        #    generated model, so set it via SQL on the record's own table).
        try:
            tbl = record.__table__.name
            await db.execute(text(f"UPDATE {tbl} SET is_locked = TRUE WHERE id = :id"), {"id": record.id})
            await db.commit()
        except Exception as exc:  # never break the approval flow
            logger.warning("budget lock skip %s#%s: %s", form_code, getattr(record, "id", "?"), exc)
        # 2) Post to the ledger (best-effort; estimate is excluded inside the service)
        uid = getattr(record, "updated_by", None) or getattr(record, "created_by", None)
        note = await budget_ledger.on_application_approved(db, form_code, record.id, uid)
        if note:
            logger.info("budget ledger %s#%s: %s", form_code, record.id, note)
    return _on_status_change


for _fc in _BUDGET_WORKFLOW_FORMS:
    register(_fc, "after_status_change", _make_hook(_fc))
