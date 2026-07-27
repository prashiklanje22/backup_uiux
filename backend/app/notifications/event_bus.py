"""
Notification Event Bus.

Call fire_event() after any significant business action.
It evaluates admin-configured rules, resolves recipients,
renders templates, and writes rows to notif_outbox.
"""
from __future__ import annotations
import time
import logging
from decimal import Decimal
from datetime import date, datetime
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from app.models.notification_models import CfgNotificationRule, NotifOutbox

logger = logging.getLogger(__name__)


def _json_safe(obj):
    """Recursively convert a payload into JSON-serializable values so it can be
    stored in the notif_outbox.metadata JSONB column (Decimals/dates → primitives)."""
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    if isinstance(obj, Decimal):
        return float(obj)
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    return obj

# TTL-based in-process cache — cleared via clear_rules_cache() when admin edits rules
_rules_cache: dict[str, tuple[list, float]] = {}
CACHE_TTL = 60  # seconds


async def fire_event(
    event_code: str,
    payload: dict,
    db: AsyncSession,
    tenant_id: Optional[int] = None,
) -> int:
    """
    Fire a named event. Writes one notif_outbox row per rule × recipient.
    Returns the number of rows created.

    Example:
        await fire_event("sanction.approved", {
            "sanction_id": 5, "amount": 50000,
            "applicant_name": "Ravi Kumar", "created_by": 12,
        }, db, tenant_id=user.tenant_id)
    """
    rules = await _load_rules(event_code, db)
    created = 0

    for rule in rules:
        try:
            if not _check_condition(rule.condition_expr, payload):
                continue
            recipients = await _resolve_audience(rule, payload, db)
            for uid in recipients:
                rendered = _render_template(rule, payload)
                db.add(NotifOutbox(
                    event_code=event_code,
                    rule_id=rule.id,
                    channel=rule.channel,
                    user_id=uid,
                    title=rendered["title"],
                    body=rendered["body"],
                    notif_metadata=_json_safe(payload),
                    status="PENDING",
                    tenant_id=tenant_id,
                ))
                created += 1
        except Exception as exc:
            logger.error("fire_event rule=%s event=%s error=%s", rule.id, event_code, exc)

    if created:
        await db.commit()

    return created


# ── Internal helpers ──────────────────────────────────────────────────────────

async def _load_rules(event_code: str, db: AsyncSession) -> list[CfgNotificationRule]:
    now = time.monotonic()
    if event_code in _rules_cache:
        rules, ts = _rules_cache[event_code]
        if (now - ts) < CACHE_TTL:
            return rules

    result = await db.execute(
        select(CfgNotificationRule)
        .where(CfgNotificationRule.event_code == event_code, CfgNotificationRule.is_active.is_(True))
        .order_by(CfgNotificationRule.priority.desc())
    )
    rules = list(result.scalars().all())
    _rules_cache[event_code] = (rules, now)
    return rules


def clear_rules_cache(event_code: Optional[str] = None) -> None:
    if event_code:
        _rules_cache.pop(event_code, None)
    else:
        _rules_cache.clear()


def _check_condition(condition_expr: Optional[dict], payload: dict) -> bool:
    if not condition_expr:
        return True
    try:
        val       = _resolve_path(condition_expr.get("field", ""), payload)
        op        = condition_expr.get("op", "eq")
        threshold = condition_expr.get("value")

        if op == "gt":     return float(val or 0) > float(threshold)
        if op == "lt":     return float(val or 0) < float(threshold)
        if op == "gte":    return float(val or 0) >= float(threshold)
        if op == "lte":    return float(val or 0) <= float(threshold)
        if op == "eq":     return str(val) == str(threshold)
        if op == "neq":    return str(val) != str(threshold)
        if op == "in":
            lst = threshold if isinstance(threshold, list) else [threshold]
            return val in lst
        if op == "not_in":
            lst = threshold if isinstance(threshold, list) else [threshold]
            return val not in lst
    except Exception:
        pass
    return True  # on eval failure, allow the notification through


async def _resolve_audience(rule: CfgNotificationRule, payload: dict, db: AsyncSession) -> list[int]:
    atype, aval = rule.audience_type, (rule.audience_value or "")

    if atype == "USER":
        try:
            return [int(aval)]
        except ValueError:
            return []

    if atype == "ROLE":
        rows = await db.execute(text("""
            SELECT DISTINCT u.id FROM app_users u
            JOIN user_roles ur ON ur.user_id = u.id
            JOIN roles r ON r.id = ur.role_id
            WHERE r.role_code = :role AND u.is_active = TRUE
        """), {"role": aval})
        return [r.id for r in rows.all()]

    if atype == "DYNAMIC_FIELD":
        uid = _resolve_path(aval, payload)
        try:
            return [int(uid)] if uid is not None else []
        except (ValueError, TypeError):
            return []

    return []


def _render_template(rule: CfgNotificationRule, payload: dict) -> dict:
    flat    = _flatten(payload)
    body    = rule.template_body or ""
    subject = rule.template_subject or rule.rule_name

    for key, val in flat.items():
        token   = f"{{{{{key}}}}}"
        display = str(val) if val is not None else ""
        body    = body.replace(token, display)
        subject = subject.replace(token, display)

    # Drop any tokens the payload didn't provide, so the reader never sees raw {{placeholders}}
    import re as _re
    body    = _re.sub(r"\{\{[^}]+\}\}", "", body).strip()
    subject = _re.sub(r"\{\{[^}]+\}\}", "", subject).strip()

    return {"title": subject, "body": body}


def _resolve_path(path: str, obj: dict):
    """Resolve 'a.b.c' dotted path against a dict."""
    cur = obj
    for part in path.split("."):
        if isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
    return cur


def _flatten(d: dict, prefix: str = "") -> dict:
    """Flatten nested dict so templates can use {{amount}} or {{sanction.amount}}."""
    result = {}
    for k, v in d.items():
        full = f"{prefix}.{k}" if prefix else k
        result[full] = v
        result[k] = v  # also accessible without parent prefix
        if isinstance(v, dict):
            result.update(_flatten(v, full))
    return result
