"""
Notification Router

User endpoints:
  GET  /notif/inbox           — paginated in-app inbox
  GET  /notif/inbox/count     — unread badge count
  PUT  /notif/inbox/{id}/read — mark one read
  PUT  /notif/inbox/read-all  — mark all read

Admin endpoints:
  GET/POST/PUT /notif/admin/events         — event registry
  GET/POST/PUT/PATCH/DELETE /notif/admin/rules — notification rules
  GET  /notif/admin/outbox                 — full outbox log (all channels)
  PATCH /notif/admin/outbox/{id}/status    — for external system to update delivery status
  POST /notif/admin/cache/clear            — invalidate rules cache
"""
from __future__ import annotations
from typing import Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.notification_models import CfgNotificationEvent, CfgNotificationRule, NotifOutbox
from app.notifications.event_bus import clear_rules_cache

router = APIRouter(prefix="/notif", tags=["Notifications"])


# ══════════════════════════════════════════════════════════════════════════════
# USER INBOX
# ══════════════════════════════════════════════════════════════════════════════

@router.get("/inbox")
async def get_inbox(
    page:      int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(NotifOutbox)
        .where(NotifOutbox.user_id == user.id, NotifOutbox.channel == "IN_APP")
        .order_by(NotifOutbox.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return [_n(r) for r in result.scalars().all()]


@router.get("/inbox/count")
async def get_unread_count(
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(func.count()).where(
            NotifOutbox.user_id == user.id,
            NotifOutbox.channel == "IN_APP",
            NotifOutbox.status == "PENDING",
        )
    )
    return {"unread": result.scalar_one()}


@router.put("/inbox/read-all")
async def mark_all_read(
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    await db.execute(
        update(NotifOutbox)
        .where(
            NotifOutbox.user_id == user.id,
            NotifOutbox.channel == "IN_APP",
            NotifOutbox.status == "PENDING",
        )
        .values(status="READ", read_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return {"ok": True}


@router.put("/inbox/{notif_id}/read")
async def mark_read(
    notif_id: int,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(NotifOutbox).where(NotifOutbox.id == notif_id, NotifOutbox.user_id == user.id)
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(404, "Notification not found")
    notif.status = "READ"
    notif.read_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True}


# ══════════════════════════════════════════════════════════════════════════════
# ADMIN — Event Registry
# ══════════════════════════════════════════════════════════════════════════════

class EventIn(BaseModel):
    code:           str
    label:          str
    module_code:    Optional[str]  = None
    description:    Optional[str]  = None
    payload_schema: Optional[dict] = None
    is_active:      bool           = True


@router.get("/admin/events")
async def list_events(
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgNotificationEvent)
        .order_by(CfgNotificationEvent.module_code, CfgNotificationEvent.label)
    )
    return [_ev(r) for r in result.scalars().all()]


@router.post("/admin/events", status_code=201)
async def create_event(
    payload: EventIn,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    ev = CfgNotificationEvent(**payload.model_dump())
    db.add(ev)
    await db.commit()
    await db.refresh(ev)
    return _ev(ev)


@router.put("/admin/events/{event_id}")
async def update_event(
    event_id: int,
    payload:  EventIn,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(CfgNotificationEvent).where(CfgNotificationEvent.id == event_id))
    ev = result.scalar_one_or_none()
    if not ev:
        raise HTTPException(404, "Event not found")
    for k, v in payload.model_dump().items():
        setattr(ev, k, v)
    await db.commit()
    await db.refresh(ev)
    return _ev(ev)


# ══════════════════════════════════════════════════════════════════════════════
# ADMIN — Notification Rules
# ══════════════════════════════════════════════════════════════════════════════

class RuleIn(BaseModel):
    event_code:       str
    rule_name:        str
    channel:          str
    template_subject: Optional[str]  = None
    template_body:    str
    audience_type:    str
    audience_value:   str
    condition_expr:   Optional[dict] = None
    is_active:        bool           = True
    priority:         int            = 0


@router.get("/admin/rules")
async def list_rules(
    event_code: Optional[str] = Query(None),
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    q = select(CfgNotificationRule).order_by(
        CfgNotificationRule.event_code, CfgNotificationRule.priority.desc()
    )
    if event_code:
        q = q.where(CfgNotificationRule.event_code == event_code)
    result = await db.execute(q)
    return [_rule(r) for r in result.scalars().all()]


@router.post("/admin/rules", status_code=201)
async def create_rule(
    payload: RuleIn,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    rule = CfgNotificationRule(**payload.model_dump(), created_by=user.id)
    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    clear_rules_cache(payload.event_code)
    return _rule(rule)


@router.put("/admin/rules/{rule_id}")
async def update_rule(
    rule_id: int,
    payload: RuleIn,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(CfgNotificationRule).where(CfgNotificationRule.id == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(404, "Rule not found")
    old_code = rule.event_code
    for k, v in payload.model_dump().items():
        setattr(rule, k, v)
    await db.commit()
    await db.refresh(rule)
    clear_rules_cache(old_code)
    clear_rules_cache(payload.event_code)
    return _rule(rule)


@router.patch("/admin/rules/{rule_id}/toggle")
async def toggle_rule(
    rule_id: int,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(CfgNotificationRule).where(CfgNotificationRule.id == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(404, "Rule not found")
    rule.is_active = not rule.is_active
    await db.commit()
    clear_rules_cache(rule.event_code)
    return {"is_active": rule.is_active}


@router.delete("/admin/rules/{rule_id}", status_code=204)
async def delete_rule(
    rule_id: int,
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(CfgNotificationRule).where(CfgNotificationRule.id == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(404, "Rule not found")
    clear_rules_cache(rule.event_code)
    await db.delete(rule)
    await db.commit()


# ══════════════════════════════════════════════════════════════════════════════
# ADMIN — Outbox Log
# ══════════════════════════════════════════════════════════════════════════════

@router.get("/admin/outbox")
async def list_outbox(
    channel:    Optional[str] = Query(None),
    status:     Optional[str] = Query(None),
    event_code: Optional[str] = Query(None),
    date_from:  Optional[str] = Query(None),   # inclusive, YYYY-MM-DD
    date_to:    Optional[str] = Query(None),   # inclusive, YYYY-MM-DD
    page:       int = Query(1, ge=1),
    page_size:  int = Query(50, ge=1, le=200),
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    q = select(NotifOutbox).order_by(NotifOutbox.created_at.desc())
    if channel:    q = q.where(NotifOutbox.channel    == channel)
    if status:     q = q.where(NotifOutbox.status     == status)
    if event_code: q = q.where(NotifOutbox.event_code == event_code)
    from datetime import datetime, timedelta
    if date_from:
        try:
            q = q.where(NotifOutbox.created_at >= datetime.strptime(date_from, "%Y-%m-%d"))
        except ValueError:
            pass
    if date_to:
        try:
            # inclusive of the whole end day
            q = q.where(NotifOutbox.created_at < datetime.strptime(date_to, "%Y-%m-%d") + timedelta(days=1))
        except ValueError:
            pass
    q = q.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(q)
    return [_n(r) for r in result.scalars().all()]


@router.patch("/admin/outbox/{notif_id}/status")
async def update_outbox_status(
    notif_id:       int,
    status:         str           = Query(...),
    failure_reason: Optional[str] = Query(None),
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """Called by the external notification system to report delivery status."""
    if status not in ("PENDING", "DELIVERED", "FAILED"):
        raise HTTPException(400, "status must be PENDING | DELIVERED | FAILED")
    result = await db.execute(select(NotifOutbox).where(NotifOutbox.id == notif_id))
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(404, "Notification not found")
    notif.status = status
    if status == "DELIVERED":
        notif.delivered_at = datetime.now(timezone.utc)
    if failure_reason:
        notif.failure_reason = failure_reason
    await db.commit()
    return _n(notif)


@router.post("/admin/cache/clear")
async def clear_cache(
    event_code: Optional[str] = Query(None),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    clear_rules_cache(event_code)
    return {"cleared": event_code or "all"}


# ══════════════════════════════════════════════════════════════════════════════
# Serializers
# ══════════════════════════════════════════════════════════════════════════════

def _ev(r: CfgNotificationEvent) -> dict:
    return {
        "id": r.id, "code": r.code, "label": r.label,
        "module_code": r.module_code, "description": r.description,
        "payload_schema": r.payload_schema, "is_active": r.is_active,
        "created_at": r.created_at,
    }


def _rule(r: CfgNotificationRule) -> dict:
    return {
        "id": r.id, "event_code": r.event_code, "rule_name": r.rule_name,
        "channel": r.channel, "template_subject": r.template_subject,
        "template_body": r.template_body, "audience_type": r.audience_type,
        "audience_value": r.audience_value, "condition_expr": r.condition_expr,
        "is_active": r.is_active, "priority": r.priority,
        "created_by": r.created_by,
        "created_at": r.created_at, "updated_at": r.updated_at,
    }


def _n(r: NotifOutbox) -> dict:
    return {
        "id": r.id, "event_code": r.event_code, "rule_id": r.rule_id,
        "channel": r.channel, "user_id": r.user_id,
        "recipient_ref": r.recipient_ref, "title": r.title, "body": r.body,
        "metadata": r.notif_metadata, "status": r.status,
        "failure_reason": r.failure_reason,
        "delivered_at": r.delivered_at, "read_at": r.read_at,
        "tenant_id": r.tenant_id, "created_at": r.created_at,
    }
