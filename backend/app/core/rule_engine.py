"""
Form rule engine — runs cfg_form_rules after a form record is saved.

Auto-mapping: every :param in the SQL is matched to record.param_name.
Reserved system params:
    :__record_id  → record.id
    :__user_id    → record.updated_by (most recent actor)
    :__today      → today's date (string YYYY-MM-DD)
    :__event      → the event name (after_create / after_update / ...)
"""
from __future__ import annotations
import re
from datetime import date
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text


def _extract_params(sql: str) -> list[str]:
    return list(dict.fromkeys(re.findall(r':(\w+)', sql)))


def _evaluate_condition(record, field: str, operator: str, value: str) -> bool:
    field_val = getattr(record, field, None)
    op = operator.strip().upper()
    if op == 'IS NULL':
        return field_val is None
    if op == 'IS NOT NULL':
        return field_val is not None
    if field_val is None:
        return False
    try:
        fv = float(str(field_val))
        cv = float(value)
        if op == '=':   return fv == cv
        if op == '!=':  return fv != cv
        if op == '>':   return fv > cv
        if op == '<':   return fv < cv
        if op == '>=':  return fv >= cv
        if op == '<=':  return fv <= cv
    except (ValueError, TypeError):
        sv = str(field_val)
        cv = str(value)
        if op == '=':   return sv == cv
        if op == '!=':  return sv != cv
    return False


def _record_to_payload(record, event: str, status_to: str | None) -> dict:
    payload = {}
    try:
        for col in record.__table__.columns:
            payload[col.key] = getattr(record, col.key, None)
    except Exception:
        payload = {'id': record.id}
    payload['_event'] = event
    payload['_status_to'] = status_to
    return payload


async def run_form_rules(
    form_code: str,
    event: str,
    db: AsyncSession,
    record,
    status_to: str | None = None,
) -> None:
    from app.models.config_models import CfgFormRule

    q = select(CfgFormRule).where(
        CfgFormRule.form_code == form_code,
        CfgFormRule.is_active == True,  # noqa: E712
    ).order_by(CfgFormRule.order_index)
    rules = (await db.execute(q)).scalars().all()

    today_str = date.today().isoformat()

    for rule in rules:
        # Match event
        if rule.event == 'after_create_or_update':
            if event not in ('after_create', 'after_update'):
                continue
        elif rule.event == 'after_status_change':
            if event != 'after_status_change':
                continue
            if rule.status_to and rule.status_to != status_to:
                continue
        else:
            if rule.event != event:
                continue

        # Evaluate condition
        if rule.condition_field and rule.condition_operator:
            if not _evaluate_condition(record, rule.condition_field, rule.condition_operator, rule.condition_value or ''):
                continue

        action_type = getattr(rule, 'action_type', 'SQL') or 'SQL'

        if action_type == 'FIRE_EVENT':
            event_code = getattr(rule, 'notif_event_code', None)
            if event_code:
                from app.notifications.event_bus import fire_event as _fe
                payload = _record_to_payload(record, event, status_to)
                await _fe(event_code, payload, db, tenant_id=getattr(record, 'tenant_id', None))
            continue

        # SQL action
        if not rule.sql:
            continue
        param_names = _extract_params(rule.sql)
        params: dict = {}
        for p in param_names:
            if p == '__record_id':
                params[p] = record.id
            elif p == '__user_id':
                params[p] = getattr(record, 'updated_by', None) or getattr(record, 'created_by', None)
            elif p == '__today':
                params[p] = today_str
            elif p == '__event':
                params[p] = event
            else:
                params[p] = getattr(record, p, None)

        await db.execute(text(rule.sql), params)
    await db.commit()
