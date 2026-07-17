from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel
from typing import Optional
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgFormRule, CfgGenTable, CfgModule

router = APIRouter(prefix="/admin/form-rules", tags=["Form Rules"])


class FormRuleIn(BaseModel):
    form_code: str
    event: str                              # after_create | after_update | after_create_or_update | after_status_change
    status_to: Optional[str] = None        # for after_status_change
    condition_field: Optional[str] = None
    condition_operator: Optional[str] = None
    condition_value: Optional[str] = None
    action_type: str = 'SQL'               # SQL | FIRE_EVENT
    notif_event_code: Optional[str] = None # used when action_type = FIRE_EVENT
    sql: Optional[str] = None
    description: Optional[str] = None
    order_index: int = 0
    is_active: bool = True


def _to_dict(r: CfgFormRule) -> dict:
    return {
        "id": r.id,
        "form_code": r.form_code,
        "event": r.event,
        "status_to": r.status_to,
        "condition_field": r.condition_field,
        "condition_operator": r.condition_operator,
        "condition_value": r.condition_value,
        "action_type": getattr(r, "action_type", "SQL") or "SQL",
        "notif_event_code": getattr(r, "notif_event_code", None),
        "sql": r.sql,
        "description": r.description,
        "order_index": r.order_index,
        "is_active": r.is_active,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
    }


@router.get("")
async def list_rules(
    form_code: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    q = select(CfgFormRule).order_by(CfgFormRule.form_code, CfgFormRule.order_index)
    if form_code:
        q = q.where(CfgFormRule.form_code == form_code)
    rows = (await db.execute(q)).scalars().all()
    return [_to_dict(r) for r in rows]


@router.get("/forms")
async def list_forms(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    """Return all generated forms with rule counts for the form picker."""
    rows = (await db.execute(
        select(CfgGenTable)
        .where(CfgGenTable.is_generated == True, CfgGenTable.is_active == True)  # noqa: E712
        .order_by(CfgGenTable.display_name)
    )).scalars().all()
    # Rule counts per form
    counts_res = await db.execute(
        select(CfgFormRule.form_code, func.count(CfgFormRule.id).label("cnt"))
        .group_by(CfgFormRule.form_code)
    )
    count_map = {r.form_code: r.cnt for r in counts_res.all()}
    # Module code → display name lookup for the picker's module filter
    mods_res = await db.execute(select(CfgModule.module_code, CfgModule.module_name))
    mod_map = {mc: mn for mc, mn in mods_res.all()}
    return [
        {
            "table_code":  t.table_code,
            "display_name": t.display_name,
            "rule_count":  count_map.get(t.table_code, 0),
            "module_code": t.module_code or "",
            "module_name": mod_map.get(t.module_code, t.module_code) or "Ungrouped",
        }
        for t in rows
    ]


@router.post("", status_code=201)
async def create_rule(payload: FormRuleIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    r = CfgFormRule(**payload.model_dump())
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return _to_dict(r)


@router.put("/{rule_id}")
async def update_rule(rule_id: int, payload: FormRuleIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    r = (await db.execute(select(CfgFormRule).where(CfgFormRule.id == rule_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(404, "Rule not found")
    for k, v in payload.model_dump().items():
        setattr(r, k, v)
    await db.commit()
    await db.refresh(r)
    return _to_dict(r)


@router.delete("/{rule_id}", status_code=204)
async def delete_rule(rule_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    r = (await db.execute(select(CfgFormRule).where(CfgFormRule.id == rule_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(404, "Rule not found")
    await db.delete(r)
    await db.commit()
