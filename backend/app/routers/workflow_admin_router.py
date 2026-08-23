from __future__ import annotations
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, func, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import (
    CfgWorkflow, CfgWorkflowTransition, CfgGenTable, CfgWorkflowStage,
    CfgStageCatalog, CfgWorkflowDocuments, CfgDocType, CfgWorkflowForms,
)

router = APIRouter(prefix="/workflow-admin", tags=["Workflow Admin"])


# ─── Pydantic Schemas ─────────────────────────────────────────────────────────

class WorkflowCreate(BaseModel):
    workflow_code: str
    workflow_name: str
    initial_status: str = "DRAFT"
    inbox_mode: bool = False
    is_active: bool = True
    copy_from_workflow: Optional[str] = None  # if set, clone stages + transitions from this workflow


class WorkflowUpdate(BaseModel):
    workflow_name: str
    initial_status: Optional[str] = None
    inbox_mode: bool = False
    is_active: Optional[bool] = None


class TransitionCreate(BaseModel):
    from_status: str
    to_status: str
    action_code: str
    action_label: str
    required_role: Optional[str] = None
    requires_remarks: bool = False
    is_active: bool = True
    order_index: int = 0
    # Conditional routing
    has_condition: bool = False
    condition_form: Optional[str] = None
    condition_field: Optional[str] = None
    condition_operator: Optional[str] = None
    condition_value: Optional[str] = None
    condition_value2: Optional[str] = None
    # Notification hook
    hook_event_code: Optional[str] = None


class TransitionUpdate(BaseModel):
    from_status: str
    to_status: str
    action_code: str
    action_label: str
    required_role: Optional[str] = None
    requires_remarks: bool = False
    is_active: bool = True
    order_index: int = 0
    # Conditional routing
    has_condition: bool = False
    condition_form: Optional[str] = None
    condition_field: Optional[str] = None
    condition_operator: Optional[str] = None
    condition_value: Optional[str] = None
    condition_value2: Optional[str] = None
    # Notification hook
    hook_event_code: Optional[str] = None


class ReorderItem(BaseModel):
    id: int
    order_index: int


# ─── Helper serializers ───────────────────────────────────────────────────────

def _wf(row: CfgWorkflow) -> dict:
    return {
        "id":             row.id,
        "workflow_code":  row.workflow_code,
        "workflow_name":  row.workflow_name,
        "initial_status": row.initial_status,
        "inbox_mode":     getattr(row, "inbox_mode", False) or False,
        "is_active":      row.is_active,
        "created_at":     row.created_at.isoformat() if row.created_at else None,
    }


def _tr(row: CfgWorkflowTransition) -> dict:
    return {
        "id":                row.id,
        "workflow_code":     row.workflow_code,
        "from_status":       row.from_status,
        "to_status":         row.to_status,
        "action_code":       row.action_code,
        "action_label":      row.action_label,
        "required_role":     row.required_role,
        "requires_remarks":  row.requires_remarks,
        "is_active":         row.is_active,
        "order_index":       row.order_index,
        "has_condition":     getattr(row, "has_condition", False) or False,
        "condition_form":    getattr(row, "condition_form", None),
        "condition_field":   getattr(row, "condition_field", None),
        "condition_operator": getattr(row, "condition_operator", None),
        "condition_value":   getattr(row, "condition_value", None),
        "condition_value2":  getattr(row, "condition_value2", None),
        "hook_event_code":   getattr(row, "hook_event_code", None),
    }


# ─── Internal helpers ─────────────────────────────────────────────────────────

async def _get_wf_or_404(code: str, db: AsyncSession) -> CfgWorkflow:
    result = await db.execute(
        select(CfgWorkflow).where(CfgWorkflow.workflow_code == code)
    )
    wf = result.scalar_one_or_none()
    if not wf:
        raise HTTPException(404, f"Workflow '{code}' not found")
    return wf


async def _get_tr_or_404(tr_id: int, code: str, db: AsyncSession) -> CfgWorkflowTransition:
    result = await db.execute(
        select(CfgWorkflowTransition).where(
            CfgWorkflowTransition.id == tr_id,
            CfgWorkflowTransition.workflow_code == code,
        )
    )
    tr = result.scalar_one_or_none()
    if not tr:
        raise HTTPException(404, f"Transition {tr_id} not found in workflow '{code}'")
    return tr


# ─── Workflow Endpoints ───────────────────────────────────────────────────────

@router.get("/workflows")
async def list_workflows(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all workflows with transition count per workflow."""
    wf_result = await db.execute(
        select(CfgWorkflow).order_by(CfgWorkflow.workflow_code)
    )
    workflows = wf_result.scalars().all()

    out = []
    for wf in workflows:
        count_result = await db.execute(
            select(func.count()).select_from(CfgWorkflowTransition).where(
                CfgWorkflowTransition.workflow_code == wf.workflow_code
            )
        )
        transition_count = count_result.scalar_one()
        d = _wf(wf)
        d["transition_count"] = transition_count
        out.append(d)
    return out


@router.post("/workflows", status_code=201)
async def create_workflow(
    payload: WorkflowCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Create a new workflow.
    If copy_from_workflow is provided, clones both stages and transitions from that workflow
    as a starting point. Pass copy_from_workflow=null to start completely blank.
    """
    exists = await db.execute(
        select(CfgWorkflow).where(CfgWorkflow.workflow_code == payload.workflow_code)
    )
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Workflow code '{payload.workflow_code}' already exists")

    # Build the workflow record (exclude copy_from_workflow — not a DB column)
    wf = CfgWorkflow(
        workflow_code  = payload.workflow_code,
        workflow_name  = payload.workflow_name,
        initial_status = payload.initial_status,
        inbox_mode     = payload.inbox_mode,
        is_active      = payload.is_active,
    )
    db.add(wf)
    await db.flush()

    cloned_transitions = 0
    cloned_stages      = 0
    copy_from          = payload.copy_from_workflow

    if copy_from:
        # Verify the source workflow exists
        src_r = await db.execute(select(CfgWorkflow).where(CfgWorkflow.workflow_code == copy_from))
        if not src_r.scalar_one_or_none():
            raise HTTPException(400, f"Source workflow '{copy_from}' not found")

        # ── Clone stages (in order) ─────────────────────────────────────
        stages_r = await db.execute(
            select(CfgWorkflowStage)
            .where(CfgWorkflowStage.workflow_code == copy_from)
            .order_by(CfgWorkflowStage.order_index)
        )
        for s in stages_r.scalars().all():
            db.add(CfgWorkflowStage(
                workflow_code = payload.workflow_code,
                stage_code    = s.stage_code,
                order_index   = s.order_index,
                is_active     = s.is_active,
            ))
            cloned_stages += 1

        # ── Clone transitions ───────────────────────────────────────────
        tr_r = await db.execute(
            select(CfgWorkflowTransition)
            .where(CfgWorkflowTransition.workflow_code == copy_from)
            .order_by(CfgWorkflowTransition.from_status, CfgWorkflowTransition.order_index)
        )
        for t in tr_r.scalars().all():
            db.add(CfgWorkflowTransition(
                workflow_code    = payload.workflow_code,
                from_status      = t.from_status,
                to_status        = t.to_status,
                action_code      = t.action_code,
                action_label     = t.action_label,
                required_role    = t.required_role,
                requires_remarks = t.requires_remarks,
                is_active        = t.is_active,
                order_index      = t.order_index,
            ))
            cloned_transitions += 1

    await db.commit()
    await db.refresh(wf)

    d = _wf(wf)
    d["cloned_transitions"] = cloned_transitions
    d["cloned_stages"]      = cloned_stages
    d["copied_from"]        = copy_from
    return d


# ─── GLOBAL Workflow — seed 2-stage defaults ──────────────────────────────────
# NOTE: this literal-path POST must be registered BEFORE any /workflows/{code}/…
# routes so FastAPI's router matches it before trying the parameterised paths.

_GLOBAL_STAGES = ["MAKER", "APPROVER"]

_GLOBAL_TRANSITIONS = [
    # Stage 1 — MAKER: can Save (always) and Submit for approval
    dict(from_status="DRAFT",     to_status="SUBMITTED", action_code="SUBMIT",
         action_label="Send for Approval", required_role="MAKER",    requires_remarks=False, order_index=1),
    # Stage 2 — APPROVER: can Approve, Return, or Reject
    dict(from_status="SUBMITTED", to_status="APPROVED",  action_code="APPROVE",
         action_label="Approve",           required_role="APPROVER", requires_remarks=False, order_index=1),
    dict(from_status="SUBMITTED", to_status="RETURNED",  action_code="RETURN",
         action_label="Return",            required_role="APPROVER", requires_remarks=True,  order_index=2),
    dict(from_status="SUBMITTED", to_status="REJECTED",  action_code="REJECT",
         action_label="Reject",            required_role="APPROVER", requires_remarks=True,  order_index=3),
]


@router.post("/workflows/GLOBAL/seed-defaults", status_code=200)
async def seed_global_defaults(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Initialise GLOBAL workflow with 2 canonical stages and 4 standard transitions.

    Stage 1 — MAKER   : Save (always available) + Send for Approval (SUBMIT)
    Stage 2 — APPROVER: Approve / Return / Reject

    Safe to call multiple times — fully replaces existing stages and transitions.
    All other workflows that cloned from GLOBAL are NOT affected.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    # Ensure GLOBAL workflow exists
    await _get_wf_or_404("GLOBAL", db)

    # Verify required catalog stages exist
    cat_r = await db.execute(
        select(CfgStageCatalog).where(CfgStageCatalog.stage_code.in_(_GLOBAL_STAGES))
    )
    found = {s.stage_code for s in cat_r.scalars().all()}
    missing = set(_GLOBAL_STAGES) - found
    if missing:
        raise HTTPException(
            400,
            f"Stage(s) {', '.join(sorted(missing))} not found in catalog. "
            f"Create them in Stage Catalog first."
        )

    # 1. Replace stages — MAKER first, APPROVER second
    await db.execute(delete(CfgWorkflowStage).where(CfgWorkflowStage.workflow_code == "GLOBAL"))
    for idx, stage_code in enumerate(_GLOBAL_STAGES):
        db.add(CfgWorkflowStage(
            workflow_code="GLOBAL",
            stage_code=stage_code,
            order_index=idx + 1,
            is_active=True,
        ))

    # 2. Replace transitions
    await db.execute(
        delete(CfgWorkflowTransition).where(CfgWorkflowTransition.workflow_code == "GLOBAL")
    )
    for t in _GLOBAL_TRANSITIONS:
        db.add(CfgWorkflowTransition(workflow_code="GLOBAL", is_active=True, **t))

    await db.commit()
    return {
        "ok": True,
        "stages": _GLOBAL_STAGES,
        "transitions": len(_GLOBAL_TRANSITIONS),
        "message": "GLOBAL workflow initialized with 2-stage defaults",
    }


@router.get("/workflows/{code}")
async def get_workflow(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Get a single workflow with all its transitions."""
    wf = await _get_wf_or_404(code, db)
    tr_result = await db.execute(
        select(CfgWorkflowTransition)
        .where(CfgWorkflowTransition.workflow_code == code)
        .order_by(CfgWorkflowTransition.from_status, CfgWorkflowTransition.order_index)
    )
    transitions = tr_result.scalars().all()
    d = _wf(wf)
    d["transitions"] = [_tr(t) for t in transitions]
    return d


@router.put("/workflows/{code}")
async def update_workflow(
    code: str,
    payload: WorkflowUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update workflow name, initial_status, and is_active."""
    wf = await _get_wf_or_404(code, db)
    wf.workflow_name = payload.workflow_name
    wf.inbox_mode = payload.inbox_mode
    if payload.initial_status is not None:
        wf.initial_status = payload.initial_status
    if payload.is_active is not None:
        wf.is_active = payload.is_active
    await db.commit()
    await db.refresh(wf)
    return _wf(wf)


@router.delete("/workflows/{code}", status_code=204)
async def delete_workflow(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Delete a workflow. Checks that no cfg_gen_tables references it first."""
    wf = await _get_wf_or_404(code, db)

    # Check no cfg_gen_tables uses this workflow
    used = await db.execute(
        select(CfgGenTable).where(CfgGenTable.workflow_code == code)
    )
    if used.scalar_one_or_none():
        raise HTTPException(
            400,
            f"Cannot delete workflow '{code}': it is referenced by one or more tables in cfg_gen_tables"
        )

    await db.execute(
        delete(CfgWorkflowTransition).where(CfgWorkflowTransition.workflow_code == code)
    )
    await db.delete(wf)
    await db.commit()


# ─── Transition Endpoints ─────────────────────────────────────────────────────

@router.get("/workflows/{code}/transitions")
async def list_transitions(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all transitions for a workflow ordered by from_status, order_index."""
    await _get_wf_or_404(code, db)
    result = await db.execute(
        select(CfgWorkflowTransition)
        .where(CfgWorkflowTransition.workflow_code == code)
        .order_by(CfgWorkflowTransition.from_status, CfgWorkflowTransition.order_index)
    )
    return [_tr(t) for t in result.scalars().all()]


@router.post("/workflows/{code}/transitions", status_code=201)
async def add_transition(
    code: str,
    payload: TransitionCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Add a transition to a workflow."""
    await _get_wf_or_404(code, db)
    tr = CfgWorkflowTransition(workflow_code=code, **payload.model_dump())
    db.add(tr)
    await db.commit()
    await db.refresh(tr)
    return _tr(tr)


@router.put("/workflows/{code}/transitions/{tr_id}")
async def update_transition(
    code: str,
    tr_id: int,
    payload: TransitionUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update a specific transition."""
    tr = await _get_tr_or_404(tr_id, code, db)
    for k, v in payload.model_dump().items():
        setattr(tr, k, v)
    await db.commit()
    await db.refresh(tr)
    return _tr(tr)


@router.delete("/workflows/{code}/transitions/{tr_id}", status_code=204)
async def delete_transition(
    code: str,
    tr_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Delete a specific transition."""
    tr = await _get_tr_or_404(tr_id, code, db)
    await db.delete(tr)
    await db.commit()


@router.put("/workflows/{code}/transitions/reorder")
async def reorder_transitions(
    code: str,
    items: List[ReorderItem],
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Reorder transitions by accepting a list of {id, order_index} pairs."""
    await _get_wf_or_404(code, db)
    updated = []
    for item in items:
        tr = await _get_tr_or_404(item.id, code, db)
        tr.order_index = item.order_index
        updated.append(_tr(tr))
    await db.commit()
    return {"reordered": len(updated), "transitions": updated}


# ─── Workflow Stage Endpoints ─────────────────────────────────────────────────

@router.get("/workflows/{code}/stages")
async def get_workflow_stages(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return ordered stages configured for this workflow, merged with full catalog."""
    await _get_wf_or_404(code, db)

    # Workflow's own stage rows
    wf_rows_r = await db.execute(
        select(CfgWorkflowStage)
        .where(CfgWorkflowStage.workflow_code == code)
        .order_by(CfgWorkflowStage.order_index)
    )
    wf_rows = {r.stage_code: r for r in wf_rows_r.scalars().all()}

    # Full stage catalog
    cat_r = await db.execute(select(CfgStageCatalog).order_by(CfgStageCatalog.order_index))
    catalog = cat_r.scalars().all()

    return [
        {
            "stage_code":  s.stage_code,
            "stage_name":  s.stage_name,
            "stage_color": s.stage_color,
            "order_index": s.order_index,   # always use catalog order — single source of truth
            "is_active":   wf_rows[s.stage_code].is_active if s.stage_code in wf_rows else False,
            "in_workflow": s.stage_code in wf_rows,
        }
        for s in catalog
    ]


class WorkflowStagesPayload(BaseModel):
    """stage_codes in desired order, all others become inactive."""
    stage_codes: List[str]


@router.put("/workflows/{code}/stages")
async def set_workflow_stages(
    code: str,
    payload: WorkflowStagesPayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Replace the stage list for a workflow. stage_codes are stored in order."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    await _get_wf_or_404(code, db)

    await db.execute(delete(CfgWorkflowStage).where(CfgWorkflowStage.workflow_code == code))
    for idx, stage_code in enumerate(payload.stage_codes):
        db.add(CfgWorkflowStage(
            workflow_code=code,
            stage_code=stage_code.upper(),
            order_index=idx + 1,
            is_active=True,
        ))
    await db.commit()
    return {"ok": True, "workflow_code": code, "stage_count": len(payload.stage_codes)}


# ─── Form Assignments Matrix ──────────────────────────────────────────────────

@router.get("/workflows/{code}/form-assignments")
async def get_form_assignments(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return stage list + all generated forms with their active stages for this workflow."""
    await _get_wf_or_404(code, db)

    # Active stages for this workflow — ordered by catalog sequence (single source of truth)
    stages_r = await db.execute(
        select(CfgWorkflowStage, CfgStageCatalog)
        .join(CfgStageCatalog, CfgWorkflowStage.stage_code == CfgStageCatalog.stage_code)
        .where(CfgWorkflowStage.workflow_code == code, CfgWorkflowStage.is_active == True)  # noqa: E712
        .order_by(CfgStageCatalog.order_index)
    )
    stages = [
        {"stage_code": ws.stage_code, "stage_name": sc.stage_name, "stage_color": sc.stage_color}
        for ws, sc in stages_r.all()
    ]
    stage_codes = [s["stage_code"] for s in stages]

    # All generated forms — show all so admin can assign them,
    # but only mark stages as active for forms that actually use THIS workflow.
    # Forms belonging to other workflows show with no stages checked.
    forms_r = await db.execute(
        select(CfgGenTable)
        .where(
            CfgGenTable.is_generated == True,  # noqa: E712
            or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'),
        )
        .order_by(CfgGenTable.module_code, CfgGenTable.table_code)
    )
    forms = [
        {
            "table_code":    f.table_code,
            "display_name":  f.display_name or f.table_name,
            "module_code":   f.module_code,
            "current_workflow": f.workflow_code,
            # Only expose active_stages if this form actually belongs to this workflow.
            # Otherwise return [] so checkboxes appear unchecked.
            # If active_stages is null/empty but workflow_code matches, default to ALL
            # stages of this workflow so the matrix shows the form as fully checked.
            "active_stages": (
                (
                    [s.strip() for s in (f.active_stages or "").split(",") if s.strip()]
                    or stage_codes           # null / empty → default to all workflow stages
                )
                if f.workflow_code == code
                else []
            ),
        }
        for f in forms_r.scalars().all()
    ]

    # Per-stage form ordering from cfg_workflow_forms
    wf_forms_r = await db.execute(
        select(CfgWorkflowForms)
        .where(CfgWorkflowForms.workflow_code == code)
        .order_by(CfgWorkflowForms.stage_code, CfgWorkflowForms.order_index)
    )
    stage_form_order: dict = {}
    for wf in wf_forms_r.scalars().all():
        stage_form_order.setdefault(wf.stage_code, []).append(wf.form_code)

    return {"workflow_code": code, "stages": stages, "forms": forms, "stage_form_order": stage_form_order}


class FormAssignmentRow(BaseModel):
    table_code: str
    stages: List[str]   # stage_codes that should be active for this form


class FormAssignmentsPayload(BaseModel):
    assignments: List[FormAssignmentRow]


@router.put("/workflows/{code}/form-assignments")
async def set_form_assignments(
    code: str,
    payload: FormAssignmentsPayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Bulk-update active_stages for all forms based on the assignment matrix."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    await _get_wf_or_404(code, db)

    # Catalog order for re-sorting
    cat_r = await db.execute(select(CfgStageCatalog).order_by(CfgStageCatalog.order_index))
    ordered_codes = [s.stage_code for s in cat_r.scalars().all()]

    assignment_map = {row.table_code: [s.upper() for s in row.stages] for row in payload.assignments}

    for table_code, stage_list in assignment_map.items():
        form_r = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == table_code))
        form = form_r.scalar_one_or_none()
        if not form:
            continue
        chosen = set(stage_list)
        if not chosen:
            # All stages unchecked — only unassign if this form actually belongs to THIS workflow.
            # Forms belonging to a different workflow are left completely untouched.
            if form.workflow_code == code:
                form.workflow_code = None
                form.active_stages = None
        else:
            # Sort stages by catalog order
            sorted_stages = [c for c in ordered_codes if c in chosen]
            form.active_stages = ",".join(sorted_stages)
            form.workflow_code = code

    await db.commit()

    # Sync cfg_workflow_forms to match the new assignments (preserve existing order_index)
    # Load existing entries for this workflow
    existing_r = await db.execute(
        select(CfgWorkflowForms).where(CfgWorkflowForms.workflow_code == code)
    )
    existing = {(e.form_code, e.stage_code): e for e in existing_r.scalars().all()}
    # Determine desired form→stage pairs from the updated assignment_map
    desired = set()
    for table_code, stage_list in assignment_map.items():
        for sc in stage_list:
            desired.add((table_code, sc))
    # Delete entries that are no longer assigned
    for key, entry in existing.items():
        if key not in desired:
            await db.delete(entry)
    # Add entries for newly assigned pairs (at end of stage; get max order per stage)
    stage_max: dict[str, int] = {}
    for (fc, sc), e in existing.items():
        if (fc, sc) in desired:
            stage_max[sc] = max(stage_max.get(sc, 0), e.order_index)
    for (fc, sc) in desired:
        if (fc, sc) not in existing:
            nxt = stage_max.get(sc, 0) + 10
            stage_max[sc] = nxt
            db.add(CfgWorkflowForms(
                workflow_code=code, form_code=fc, stage_code=sc,
                order_index=nxt, is_required=True,
            ))
    await db.commit()

    return {"ok": True, "updated": len(assignment_map)}


class FormStageOrderIn(BaseModel):
    stage_code: str
    forms: List[str]   # form_codes in desired display order


@router.put("/workflows/{code}/form-stage-order")
async def update_form_stage_order(
    code: str,
    body: FormStageOrderIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Replace cfg_workflow_forms order for a single stage of a workflow."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    await db.execute(
        delete(CfgWorkflowForms).where(
            CfgWorkflowForms.workflow_code == code,
            CfgWorkflowForms.stage_code == body.stage_code,
        )
    )
    for idx, form_code in enumerate(body.forms):
        db.add(CfgWorkflowForms(
            workflow_code=code,
            stage_code=body.stage_code,
            form_code=form_code,
            order_index=idx * 10,
            is_required=True,
        ))
    await db.commit()
    return {"ok": True, "stage_code": body.stage_code, "count": len(body.forms)}


# ─── Stage Action Assignment (shared GLOBAL transitions) ─────────────────────
# Transitions in cfg_workflow_transitions are shared across all workflows.
# These endpoints let admins toggle which stages can perform each action.

async def _load_stage_role_maps(db: AsyncSession):
    """
    Load cfg_stage_role and return two lookup dicts:
      role_to_stage  — {role_code: stage_code}   e.g. {'role_SANCTION_MAKER': 'MAKER'}
      stage_to_roles — {stage_code: [role_codes]} e.g. {'MAKER': ['role_MAKER','role_SANCTION_MAKER']}
    """
    from sqlalchemy import text as _text
    rows = (await db.execute(_text("SELECT stage_code, role_code FROM cfg_stage_role"))).fetchall()
    role_to_stage: dict[str, str]        = {}
    stage_to_roles: dict[str, list[str]] = {}
    for stage_code, role_code in rows:
        role_to_stage[role_code] = stage_code
        stage_to_roles.setdefault(stage_code, []).append(role_code)
    return role_to_stage, stage_to_roles


def _parse_assigned(required_role: str, role_to_stage: dict[str, str]) -> list[str]:
    """Return the stage codes represented in required_role using cfg_stage_role lookup.
    Handles prefix/case variations: 'APPROVER', 'role_APPROVER', 'approver' all match.
    """
    if not required_role:
        return []
    # Build a normalised lookup: strip role_ prefix, lowercase → stage_code
    norm_lookup: dict[str, str] = {}
    for role_code, stage_code in role_to_stage.items():
        n = role_code.lower()
        if n.startswith("role_"):
            n = n[len("role_"):]
        norm_lookup[n] = stage_code

    stages = set()
    for r in required_role.split(","):
        r = r.strip().lower()
        if r.startswith("role_"):
            r = r[len("role_"):]
        if r and r in norm_lookup:
            stages.add(norm_lookup[r])
    return sorted(stages)


@router.get("/stage-actions")
async def get_stage_actions(
    workflow_code: str = "GLOBAL",
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return transitions for the given workflow in StageActionsPanel format.
    Uses cfg_stage_role to map role codes → stage codes (supports custom roles).
    Defaults to GLOBAL if no workflow_code query param is supplied.
    """
    stages_r = await db.execute(
        select(CfgStageCatalog).order_by(CfgStageCatalog.order_index)
    )
    all_stages = stages_r.scalars().all()

    trans_r = await db.execute(
        select(CfgWorkflowTransition)
        .where(CfgWorkflowTransition.workflow_code == workflow_code)
        .order_by(CfgWorkflowTransition.order_index)
    )
    transitions = trans_r.scalars().all()

    role_to_stage, _ = await _load_stage_role_maps(db)

    return {
        "stages": [
            {"stage_code": s.stage_code, "stage_name": s.stage_name, "stage_color": s.stage_color}
            for s in all_stages
        ],
        "transitions": [
            {
                "id":              t.id,
                "from_status":     t.from_status,
                "to_status":       t.to_status,
                "action_code":     t.action_code,
                "action_label":    t.action_label,
                "required_role":   t.required_role,
                "assigned_stages": _parse_assigned(t.required_role, role_to_stage),
                "order_index":     t.order_index,
                "is_active":       t.is_active,
            }
            for t in transitions
        ],
    }


class StageActionUpdate(BaseModel):
    transitions: List[dict]   # [{"id": int, "assigned_stages": ["MAKER", "CHECKER"]}]


@router.put("/stage-actions")
async def set_stage_actions(
    payload: StageActionUpdate,
    workflow_code: str = "GLOBAL",
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update required_role on a workflow's transitions by setting assigned_stages.
    Only writes roles that are BOTH mapped to the stage in cfg_stage_role AND
    already in use somewhere in this workflow — preventing cross-module role bleed.
    Falls back to role_{STAGE} convention when no workflow-specific roles exist.
    Defaults to GLOBAL if no workflow_code query param is supplied.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    _, stage_to_roles = await _load_stage_role_maps(db)

    # Collect all roles currently in use across this workflow's transitions
    # (used to scope writes to workflow-relevant roles only)
    all_tr_r = await db.execute(
        select(CfgWorkflowTransition.required_role)
        .where(CfgWorkflowTransition.workflow_code == workflow_code)
    )
    workflow_roles: set[str] = set()
    for (rr,) in all_tr_r.fetchall():
        if rr:
            for r in rr.split(","):
                r = r.strip()
                if r and r != "role_ADMIN":
                    workflow_roles.add(r)

    for item in payload.transitions:
        tr_id = item.get("id")
        assigned = item.get("assigned_stages", [])
        trans_r = await db.execute(
            select(CfgWorkflowTransition).where(CfgWorkflowTransition.id == tr_id)
        )
        t = trans_r.scalar_one_or_none()
        if not t:
            continue

        role_codes: set[str] = {"role_ADMIN"}
        for stage in assigned:
            stage_roles = set(stage_to_roles.get(stage, []))
            # Intersect: roles for this stage that are already in this workflow
            relevant = stage_roles & workflow_roles
            if relevant:
                # Use only workflow-specific roles — no cross-module bleed
                role_codes.update(relevant)
            else:
                # Workflow uses generic roles — fall back to role_{STAGE}
                role_codes.add(f"role_{stage}")
        t.required_role = ",".join(sorted(role_codes))

    await db.commit()
    return {"ok": True}


# ─── Helper Lookup Endpoints ──────────────────────────────────────────────────

@router.get("/available-roles")
async def available_roles(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all role_codes from the roles table (for transition editor dropdowns)."""
    from app.models.auth_models import Role
    result = await db.execute(
        select(Role).where(Role.is_active == True).order_by(Role.role_code)
    )
    roles = result.scalars().all()
    return [{"role_code": r.role_code, "role_name": r.role_name} for r in roles]


# ─── SLA Config per Stage ─────────────────────────────────────────────────────

class SlaUpdate(BaseModel):
    sla_days: Optional[int] = None
    sla_warning_pct: int = 25
    # Hold-Edit-Until-Approve — new
    lock_on_entry: Optional[bool] = None
    unlock_on_exit: Optional[bool] = None


@router.put("/workflows/{code}/stages/{stage_code}/sla")
async def update_stage_sla(
    code: str,
    stage_code: str,
    payload: SlaUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update SLA + edit-lock config for a specific stage in this workflow."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    await _get_wf_or_404(code, db)

    result = await db.execute(
        select(CfgWorkflowStage).where(
            CfgWorkflowStage.workflow_code == code,
            CfgWorkflowStage.stage_code == stage_code.upper(),
        )
    )
    ws = result.scalar_one_or_none()
    if not ws:
        raise HTTPException(404, f"Stage '{stage_code}' not in workflow '{code}'")

    ws.sla_days = payload.sla_days
    ws.sla_warning_pct = payload.sla_warning_pct
    if payload.lock_on_entry is not None:
        ws.lock_on_entry = payload.lock_on_entry
    if payload.unlock_on_exit is not None:
        ws.unlock_on_exit = payload.unlock_on_exit
    await db.commit()
    return {
        "ok": True,
        "workflow_code": code,
        "stage_code": stage_code.upper(),
        "sla_days": ws.sla_days,
        "sla_warning_pct": ws.sla_warning_pct,
        "lock_on_entry": ws.lock_on_entry,
        "unlock_on_exit": ws.unlock_on_exit,
    }


@router.get("/workflows/{code}/stages/{stage_code}/sla")
async def get_stage_sla(
    code: str,
    stage_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Get SLA config for a stage."""
    await _get_wf_or_404(code, db)
    result = await db.execute(
        select(CfgWorkflowStage).where(
            CfgWorkflowStage.workflow_code == code,
            CfgWorkflowStage.stage_code == stage_code.upper(),
        )
    )
    ws = result.scalar_one_or_none()
    if not ws:
        raise HTTPException(404, f"Stage '{stage_code}' not in workflow '{code}'")
    return {
        "workflow_code":  code,
        "stage_code":     ws.stage_code,
        "sla_days":       ws.sla_days,
        "sla_warning_pct": ws.sla_warning_pct,
    }


# ─── Workflow Documents (doc types per stage) ─────────────────────────────────

class WorkflowDocumentItem(BaseModel):
    doc_type_code: str
    gate_type: str = "SAVE_ONLY"    # STAGE_GATE / SAVE_ONLY
    is_required: bool = False
    order_index: int = 0


class WorkflowDocumentsPayload(BaseModel):
    documents: List[WorkflowDocumentItem]


@router.get("/workflows/{code}/stages/{stage_code}/documents")
async def get_stage_documents(
    code: str,
    stage_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Get document types attached to a workflow stage."""
    result = await db.execute(
        select(CfgWorkflowDocuments, CfgDocType)
        .outerjoin(CfgDocType, CfgWorkflowDocuments.doc_type_code == CfgDocType.doc_type_code)
        .where(
            CfgWorkflowDocuments.workflow_code == code,
            CfgWorkflowDocuments.stage_code == stage_code.upper(),
        )
        .order_by(CfgWorkflowDocuments.order_index)
    )
    rows = result.all()
    return [
        {
            "id":             wd.id,
            "doc_type_code":  wd.doc_type_code,
            "doc_type_name":  dt.doc_type_name if dt else wd.doc_type_code,
            "gate_type":      wd.gate_type,
            "is_required":    wd.is_required,
            "order_index":    wd.order_index,
        }
        for wd, dt in rows
    ]


@router.put("/workflows/{code}/stages/{stage_code}/documents")
async def set_stage_documents(
    code: str,
    stage_code: str,
    payload: WorkflowDocumentsPayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Replace document type attachments for a workflow stage."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    await _get_wf_or_404(code, db)

    await db.execute(
        delete(CfgWorkflowDocuments).where(
            CfgWorkflowDocuments.workflow_code == code,
            CfgWorkflowDocuments.stage_code == stage_code.upper(),
        )
    )
    for doc in payload.documents:
        db.add(CfgWorkflowDocuments(
            workflow_code=code,
            stage_code=stage_code.upper(),
            doc_type_code=doc.doc_type_code.upper(),
            gate_type=doc.gate_type,
            is_required=doc.is_required,
            order_index=doc.order_index,
        ))
    await db.commit()
    return {"ok": True, "count": len(payload.documents)}


@router.get("/workflows/{code}/stage-documents")
async def get_all_stage_documents(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all stage→doctype assignments for a workflow, grouped by stage_code."""
    result = await db.execute(
        select(CfgWorkflowDocuments, CfgDocType)
        .outerjoin(CfgDocType, CfgWorkflowDocuments.doc_type_code == CfgDocType.doc_type_code)
        .where(CfgWorkflowDocuments.workflow_code == code)
        .order_by(CfgWorkflowDocuments.stage_code, CfgWorkflowDocuments.order_index)
    )
    grouped: dict = {}
    for wd, dt in result.all():
        grouped.setdefault(wd.stage_code, []).append({
            "id":            wd.id,
            "doc_type_code": wd.doc_type_code,
            "doc_type_name": dt.doc_type_name if dt else wd.doc_type_code,
            "gate_type":     wd.gate_type,
            "is_required":   wd.is_required,
            "order_index":   wd.order_index,
            "allowed_formats": dt.allowed_formats if dt else None,
            "max_size_mb":   dt.max_size_mb if dt else 10.0,
        })
    return grouped
