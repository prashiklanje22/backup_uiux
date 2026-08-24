"""
Audit Trail Service — best-effort event logging.
Never raises; silently skips if audit is not enabled for the form.
"""
from __future__ import annotations
from typing import Optional, Any


def serialize_audit_val(val: Any) -> Any:
    if val is None:
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    if isinstance(val, (int, float, bool, str)):
        return val
    return str(val)


def _are_values_equal(v1: Any, v2: Any) -> bool:
    if v1 is None and v2 is None:
        return True
    if v1 is None or v2 is None:
        if (v1 is None and v2 == "") or (v1 == "" and v2 is None):
            return True
        return False
    try:
        if isinstance(v1, (int, float)) or isinstance(v2, (int, float)):
            return float(v1) == float(v2)
    except (ValueError, TypeError):
        pass
    s1 = v1.isoformat() if hasattr(v1, "isoformat") else str(v1)
    s2 = v2.isoformat() if hasattr(v2, "isoformat") else str(v2)
    return s1 == s2


def diff_records(old_data: dict, new_data: dict, skip_keys: Optional[set] = None) -> list[dict]:
    """
    Compare old and new record dictionaries.
    Returns list of {"field": key, "old": old_val, "new": new_val}.
    """
    ignored = {
        "id", "created_at", "created_by", "updated_at", "updated_by",
        "version_number", "is_deleted", "deleted_at", "deleted_by",
        "status", "_sub", "_deletedSub", "_key", "_id", "_editing"
    }
    if skip_keys:
        ignored.update(skip_keys)

    changes = []
    for key, new_val in new_data.items():
        if key in ignored or key.startswith("_"):
            continue
        old_val = old_data.get(key)
        if not _are_values_equal(old_val, new_val):
            changes.append({
                "field": key,
                "old": serialize_audit_val(old_val),
                "new": serialize_audit_val(new_val),
            })
    return changes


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
