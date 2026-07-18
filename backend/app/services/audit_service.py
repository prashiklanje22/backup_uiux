"""
Audit Trail Service — best-effort event logging.
Never raises; silently skips if audit is not enabled for the form.
"""
from __future__ import annotations
from typing import Optional, Any


async def log_audit(
    db,
    table_code: str,
    record_id: int,
    action: str,
    user,
    *,
    changes: Optional[list] = None,
    stage_from: Optional[str] = None,
    stage_to: Optional[str] = None,
    remarks: Optional[str] = None,
) -> None:
    """
    Write one audit event row.  Checks cfg_audit_config before writing.
    action: CREATE | UPDATE | DELETE | STAGE_CHANGE | DOC_UPLOAD | DOC_VERIFY
    """
    try:
        from sqlalchemy import select
        from app.models.audit_models import CfgAuditConfig, AuditLog

        cfg_r = await db.execute(
            select(CfgAuditConfig).where(
                CfgAuditConfig.table_code == table_code,
                CfgAuditConfig.is_enabled == True,  # noqa: E712
            )
        )
        cfg = cfg_r.scalar_one_or_none()
        if not cfg:
            return  # Audit not configured or disabled for this form

        # ── Audit level tiering ───────────────────────────────────────────────
        #   LOW      = lifecycle only (CREATE / DELETE / STAGE_CHANGE, no field values)
        #   MID      = LOW + field before→after diffs (UPDATE)
        #   FORENSIC = MID + document events (and full field values retained)
        level = (getattr(cfg, "audit_level", None) or "MID").upper()

        if action == "UPDATE":
            if level == "LOW":                 return   # no field-value tracking at LOW
            if not cfg.capture_field_changes:  return
        elif action == "STAGE_CHANGE":
            if not cfg.capture_stage_changes:  return
        elif action in ("DOC_UPLOAD", "DOC_VERIFY"):
            if level != "FORENSIC":            return   # document events only at FORENSIC
            if not cfg.capture_doc_events:     return
        # CREATE / DELETE are lifecycle events — always recorded when enabled

        # LOW records lifecycle events without field values
        if level == "LOW":
            changes = []

        log = AuditLog(
            table_code=table_code,
            record_id=record_id,
            action=action,
            changed_by_id=getattr(user, "id", None),
            changed_by_name=getattr(user, "full_name", None),
            stage_from=stage_from,
            stage_to=stage_to,
            changes=changes or [],
            remarks=remarks,
        )
        db.add(log)
        await db.commit()
    except Exception:
        # Audit logging is best-effort — never block a form operation
        pass
