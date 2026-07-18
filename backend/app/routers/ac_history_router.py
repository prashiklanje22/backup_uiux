"""
Access-Control History — read API for the Access Control → History tab.
"""
from __future__ import annotations
from typing import Optional
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.ac_history_models import AccessControlHistory

router = APIRouter(prefix="/access-control", tags=["Access Control History"])


def _row(h: AccessControlHistory) -> dict:
    return {
        "id":                h.id,
        "action":            h.action,
        "entity_type":       h.entity_type,
        "entity_code":       h.entity_code,
        "entity_name":       h.entity_name,
        "target_code":       h.target_code,
        "target_name":       h.target_name,
        "details":           h.details,
        "performed_by_id":   h.performed_by_id,
        "performed_by_name": h.performed_by_name,
        "ip_address":        h.ip_address,
        "created_at":        h.created_at.isoformat() if h.created_at else None,
    }


@router.get("/history")
async def list_history(
    entity_type: Optional[str] = Query(None),   # ROLE | USER | PERMISSION
    action:      Optional[str] = Query(None),
    search:      Optional[str] = Query(None),    # matches entity/target code or name
    date_from:   Optional[str] = Query(None),    # inclusive YYYY-MM-DD
    date_to:     Optional[str] = Query(None),    # inclusive YYYY-MM-DD
    limit:       int = Query(200, ge=1, le=1000),
    db:   AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    q = select(AccessControlHistory).order_by(AccessControlHistory.created_at.desc())
    if entity_type:
        q = q.where(AccessControlHistory.entity_type == entity_type)
    if action:
        q = q.where(AccessControlHistory.action == action)
    if search:
        like = f"%{search}%"
        q = q.where(or_(
            AccessControlHistory.entity_code.ilike(like),
            AccessControlHistory.entity_name.ilike(like),
            AccessControlHistory.target_code.ilike(like),
            AccessControlHistory.target_name.ilike(like),
            AccessControlHistory.performed_by_name.ilike(like),
        ))
    if date_from:
        try:
            q = q.where(AccessControlHistory.created_at >= datetime.strptime(date_from, "%Y-%m-%d"))
        except ValueError:
            pass
    if date_to:
        try:
            q = q.where(AccessControlHistory.created_at < datetime.strptime(date_to, "%Y-%m-%d") + timedelta(days=1))
        except ValueError:
            pass
    q = q.limit(limit)
    result = await db.execute(q)
    return [_row(h) for h in result.scalars().all()]
