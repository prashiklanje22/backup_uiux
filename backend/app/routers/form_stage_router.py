"""
Form Stage Manager — configure per-form workflow stages.

Each form has a workflow_code. This router lets admin set which stages
(MAKER / CHECKER / APPROVER) the form passes through.

When stages are saved:
  - A dedicated workflow is created for the form (wf_{table_code})
  - cfg_workflow_transitions are re-generated for that workflow
  - The form's workflow_code is updated to point at the new workflow
"""
from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, text as _text
from pydantic import BaseModel
from typing import List
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenTable, CfgWorkflowTransition, CfgStageCatalog


async def _load_stage_role_maps(db: AsyncSession):
    """
    Build lookups from cfg_stage_role:
      role_to_stage  — {role_code: stage_code}
      stage_to_roles — {stage_code: [role_codes]}
    """
    rows = (await db.execute(_text("SELECT stage_code, role_code FROM cfg_stage_role"))).fetchall()
    role_to_stage: dict[str, str]        = {}
    stage_to_roles: dict[str, list[str]] = {}
    for stage_code, role_code in rows:
        role_to_stage[role_code] = stage_code
        stage_to_roles.setdefault(stage_code, []).append(role_code)
    return role_to_stage, stage_to_roles

router = APIRouter(prefix="/admin/forms", tags=["Form Stage Manager"])


class StageConfig(BaseModel):
    stages: List[str]  # ordered list e.g. ["MAKER", "CHECKER", "APPROVER"] or ["MAKER", "APPROVER"]


class StageTransitionUpdate(BaseModel):
    transitions: List[dict]  # [{"id": int, "assigned_stages": ["MAKER"]}]




@router.get("/{table_code}/stages")
async def get_stages(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return the current stage configuration for a form, sorted by catalog order."""
    tbl_r = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == table_code))
    tbl = tbl_r.scalar_one_or_none()
    if not tbl:
        raise HTTPException(404, f"Form '{table_code}' not found")

    raw = tbl.active_stages or "MAKER,APPROVER"
    codes = [s.strip().upper() for s in raw.split(",") if s.strip()]

    # Always return in catalog order — defensive sort so stale data is still correct
    cat_r = await db.execute(
        select(CfgStageCatalog).order_by(CfgStageCatalog.order_index, CfgStageCatalog.stage_code)
    )
    catalog_order = [s.stage_code for s in cat_r.scalars().all()]
    order_map = {code: i for i, code in enumerate(catalog_order)}
    codes.sort(key=lambda c: order_map.get(c, 9999))

    return {"table_code": table_code, "workflow_code": tbl.workflow_code, "stages": codes}


@router.put("/{table_code}/stages")
async def set_stages(
    table_code: str,
    payload: StageConfig,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Configure stages for a form. Creates a dedicated per-form workflow."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    tbl_r = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == table_code))
    tbl = tbl_r.scalar_one_or_none()
    if not tbl:
        raise HTTPException(404, f"Form '{table_code}' not found")

    stages = payload.stages
    # Store stage selection on the form and point it at GLOBAL workflow
    tbl.active_stages = ",".join(stages)
    tbl.workflow_code  = "GLOBAL"
    await db.commit()

    return {"table_code": table_code, "workflow_code": "GLOBAL", "stages": stages, "ok": True}


@router.get("/{table_code}/stage-transitions")
async def get_stage_transitions(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all workflow transitions for a form, with per-transition assigned_stages."""
    tbl_r = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == table_code))
    tbl = tbl_r.scalar_one_or_none()
    if not tbl:
        raise HTTPException(404, f"Form '{table_code}' not found")

    wf_code = tbl.workflow_code
    if not wf_code:
        return {"workflow_code": None, "stages": [], "transitions": []}

    # All available stages from catalog
    stages_r = await db.execute(
        select(CfgStageCatalog).order_by(CfgStageCatalog.order_index)
    )
    all_stages = stages_r.scalars().all()

    # All transitions for this workflow, ordered
    trans_r = await db.execute(
        select(CfgWorkflowTransition)
        .where(CfgWorkflowTransition.workflow_code == wf_code)
        .order_by(CfgWorkflowTransition.order_index)
    )
    transitions = trans_r.scalars().all()

    role_to_stage, _ = await _load_stage_role_maps(db)

    def parse_assigned_stages(required_role: str) -> List[str]:
        """Map role codes → stage codes via cfg_stage_role lookup (supports custom roles)."""
        if not required_role:
            return []
        stages = set()
        for r in required_role.split(","):
            r = r.strip()
            if r and r in role_to_stage:
                stages.add(role_to_stage[r])
        return sorted(stages)

    return {
        "workflow_code": wf_code,
        "stages": [
            {
                "stage_code": s.stage_code,
                "stage_name": s.stage_name,
                "stage_color": s.stage_color,
            }
            for s in all_stages
        ],
        "transitions": [
            {
                "id": t.id,
                "from_status": t.from_status,
                "to_status": t.to_status,
                "action_code": t.action_code,
                "action_label": t.action_label,
                "required_role": t.required_role,
                "assigned_stages": parse_assigned_stages(t.required_role),
                "order_index": t.order_index,
                "is_active": t.is_active,
                "is_global": t.workflow_code == "GLOBAL",
            }
            for t in transitions
        ],
    }


@router.put("/{table_code}/stage-transitions")
async def set_stage_transitions(
    table_code: str,
    payload: StageTransitionUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update required_role for individual transitions by setting assigned_stages."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    tbl_r = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == table_code))
    tbl = tbl_r.scalar_one_or_none()
    if not tbl:
        raise HTTPException(404, f"Form '{table_code}' not found")

    wf_code = tbl.workflow_code
    if not wf_code:
        raise HTTPException(400, f"Form '{table_code}' has no workflow configured")

    _, stage_to_roles = await _load_stage_role_maps(db)

    # Collect all roles currently in use across this workflow's transitions
    all_tr_r = await db.execute(
        select(CfgWorkflowTransition.required_role)
        .where(CfgWorkflowTransition.workflow_code == wf_code)
    )
    workflow_roles: set[str] = set()
    for (rr,) in all_tr_r.fetchall():
        if rr:
            for r in rr.split(","):
                r = r.strip()
                if r and r != "role_ADMIN":
                    workflow_roles.add(r)

    for item in payload.transitions:
        transition_id = item.get("id")
        assigned_stages = item.get("assigned_stages", [])

        trans_r = await db.execute(
            select(CfgWorkflowTransition).where(CfgWorkflowTransition.id == transition_id)
        )
        transition = trans_r.scalar_one_or_none()
        if not transition:
            raise HTTPException(404, f"Transition id={transition_id} not found")

        role_codes: set[str] = {"role_ADMIN"}
        for stage in assigned_stages:
            stage_roles = set(stage_to_roles.get(stage, []))
            relevant = stage_roles & workflow_roles
            if relevant:
                role_codes.update(relevant)
            else:
                role_codes.add(f"role_{stage}")
        transition.required_role = ",".join(sorted(role_codes))

    await db.commit()

    # Return updated transitions in the same shape as GET
    stages_r = await db.execute(
        select(CfgStageCatalog).order_by(CfgStageCatalog.order_index)
    )
    all_stages = stages_r.scalars().all()

    trans_r = await db.execute(
        select(CfgWorkflowTransition)
        .where(CfgWorkflowTransition.workflow_code == wf_code)
        .order_by(CfgWorkflowTransition.order_index)
    )
    transitions = trans_r.scalars().all()

    # Reload maps for the return serialisation (stage_to_roles was already loaded above)
    role_to_stage_ret, _ = await _load_stage_role_maps(db)

    def parse_assigned_stages(required_role: str) -> List[str]:
        """Map role codes → stage codes via cfg_stage_role lookup (supports custom roles)."""
        if not required_role:
            return []
        stages = set()
        for r in required_role.split(","):
            r = r.strip()
            if r and r in role_to_stage_ret:
                stages.add(role_to_stage_ret[r])
        return sorted(stages)

    return {
        "workflow_code": wf_code,
        "stages": [
            {
                "stage_code": s.stage_code,
                "stage_name": s.stage_name,
                "stage_color": s.stage_color,
            }
            for s in all_stages
        ],
        "transitions": [
            {
                "id": t.id,
                "from_status": t.from_status,
                "to_status": t.to_status,
                "action_code": t.action_code,
                "action_label": t.action_label,
                "required_role": t.required_role,
                "assigned_stages": parse_assigned_stages(t.required_role),
                "order_index": t.order_index,
                "is_active": t.is_active,
                "is_global": t.workflow_code == "GLOBAL",
            }
            for t in transitions
        ],
    }
