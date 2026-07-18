"""
Access-Control history logger.

`log_ac` stages one history row on the session (db.add) — it does NOT commit,
so it participates in the caller's own transaction and is atomic with the
change it records. Best-effort: any failure is swallowed so it can never break
an access-control operation.
"""
from __future__ import annotations
from typing import Optional


async def log_ac(
    db,
    *,
    action: str,
    entity_type: str,
    entity_code: Optional[str] = None,
    entity_name: Optional[str] = None,
    target_code: Optional[str] = None,
    target_name: Optional[str] = None,
    details: Optional[dict] = None,
    user=None,
    request=None,
) -> None:
    try:
        from app.models.ac_history_models import AccessControlHistory
        ip = None
        try:
            if request is not None and request.client:
                ip = request.client.host
        except Exception:
            ip = None
        db.add(AccessControlHistory(
            action=action,
            entity_type=entity_type,
            entity_code=entity_code,
            entity_name=entity_name,
            target_code=target_code,
            target_name=target_name,
            details=details,
            performed_by_id=getattr(user, "id", None),
            performed_by_name=getattr(user, "full_name", None),
            ip_address=ip,
        ))
    except Exception:
        # History is best-effort — never block the access-control operation
        pass
