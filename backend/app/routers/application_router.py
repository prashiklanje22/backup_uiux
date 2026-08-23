from __future__ import annotations
from typing import List, Optional
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, func, and_, or_, text
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import (
    CfgWorkflow, CfgWorkflowStage, CfgWorkflowForms, CfgGenTable,
    CfgWorkflowTransition,
    AppApplication, AppFormRecord, AppStageTracking,
)
from app.models.auth_models import Role, UserRole, PortalUser, PortalUserSystemRole

router = APIRouter(prefix="/applications", tags=["Applications"])


# ─── Pydantic ─────────────────────────────────────────────────────────────────

class ApplicationCreate(BaseModel):
    workflow_code: str


class ApplicationFormRecord(BaseModel):
    form_code: str
    record_id: int


class StageSubmit(BaseModel):
    assignee_id: int                    # which user to send to next stage
    remarks: Optional[str] = None
    transition_id: Optional[int] = None  # if multiple transitions available, which one to use


class StageAction(BaseModel):
    action_code: str           # APPROVE / RETURN / REJECT / FORWARD
    remarks: Optional[str] = None
    next_assignee_id: Optional[int] = None   # for FORWARD: pick next-stage user


# ─── Helpers ─────────────────────────────────────────────────────────────────

def _sla_status(app: AppApplication) -> str:
    """Return SLA status: ON_TRACK / AT_RISK / BREACHED / NONE."""
    if not app.sla_due_at:
        return "NONE"
    now = datetime.now(timezone.utc)
    due = app.sla_due_at
    if due.tzinfo is None:
        due = due.replace(tzinfo=timezone.utc)
    if now > due:
        return "BREACHED"
    # find tracking row for current stage
    remaining_seconds = (due - now).total_seconds()
    total_seconds_day = (app.sla_due_at - app.submitted_at).total_seconds() if app.submitted_at else None
    if total_seconds_day and total_seconds_day > 0:
        pct_remaining = remaining_seconds / total_seconds_day * 100
        if pct_remaining <= 25:
            return "AT_RISK"
    return "ON_TRACK"


def _app_dict(
    app: AppApplication,
    tracking: list = None,
    next_stage_code: str = None,
    available_transitions: list = None,
) -> dict:
    sla_status = _sla_status(app)
    return {
        "id":                    app.id,
        "application_number":    app.application_number,
        "workflow_code":         app.workflow_code,
        "current_stage_code":    app.current_stage_code,
        "next_stage_code":       next_stage_code,
        "available_transitions": available_transitions or [],
        "current_assignee_id":   app.current_assignee_id,
        "status":                app.status,
        "created_by":            app.created_by,
        "created_at":            app.created_at.isoformat() if app.created_at else None,
        "updated_at":            app.updated_at.isoformat() if app.updated_at else None,
        "submitted_at":          app.submitted_at.isoformat() if app.submitted_at else None,
        "sla_due_at":            app.sla_due_at.isoformat() if app.sla_due_at else None,
        "sla_status":            sla_status,
        "tracking":              tracking or [],
    }


async def _generate_app_number(db: AsyncSession, workflow_code: str) -> str:
    """Generate a unique application number like APP-SANCTION-2026-00001."""
    year = datetime.now().year
    prefix = f"APP-{workflow_code[:8]}-{year}-"
    result = await db.execute(
        select(func.count()).select_from(AppApplication)
        .where(AppApplication.workflow_code == workflow_code)
        .where(AppApplication.application_number.like(f"{prefix}%"))
    )
    count = result.scalar_one() + 1
    return f"{prefix}{count:05d}"


async def _get_stage_sla_days(db: AsyncSession, workflow_code: str, stage_code: str) -> Optional[int]:
    """Fetch configured SLA days for a stage."""
    result = await db.execute(
        select(CfgWorkflowStage).where(
            CfgWorkflowStage.workflow_code == workflow_code,
            CfgWorkflowStage.stage_code == stage_code,
        )
    )
    ws = result.scalar_one_or_none()
    return ws.sla_days if ws else None


async def _get_workflow_stages_ordered(db: AsyncSession, workflow_code: str) -> list:
    """Return workflow stages ordered by order_index."""
    result = await db.execute(
        select(CfgWorkflowStage)
        .where(CfgWorkflowStage.workflow_code == workflow_code, CfgWorkflowStage.is_active == True)  # noqa: E712
        .order_by(CfgWorkflowStage.order_index)
    )
    return result.scalars().all()


async def _compute_next_stage(db: AsyncSession, workflow_code: str, current_stage_code: str) -> Optional[str]:
    """Linear next stage using CfgWorkflowStage then CfgGenTable as fallback."""
    stages = await _get_workflow_stages_ordered(db, workflow_code)
    stage_codes = [s.stage_code for s in stages]

    if not stage_codes:
        gen_r = await db.execute(
            select(CfgGenTable)
            .where(CfgGenTable.workflow_code == workflow_code)
            .order_by(CfgGenTable.order_index)
        )
        seen: list[str] = []
        for f in gen_r.scalars().all():
            for sc in (f.active_stages or '').split(','):
                sc = sc.strip()
                if sc and sc not in seen:
                    seen.append(sc)
        stage_codes = seen

    try:
        idx = stage_codes.index(current_stage_code)
        if idx < len(stage_codes) - 1:
            return stage_codes[idx + 1]
    except ValueError:
        pass
    return None


async def _build_form_context(db: AsyncSession, app_id: int, form_code: str) -> dict:
    """Read the latest form record for this app and return its column values as a flat dict."""
    fr_r = await db.execute(
        select(AppFormRecord).where(
            AppFormRecord.application_id == app_id,
            AppFormRecord.form_code == form_code,
        ).order_by(AppFormRecord.created_at.desc())
    )
    fr = fr_r.scalars().first()
    if not fr:
        return {}
    # Dynamically query the generated table
    try:
        result = await db.execute(
            text(f"SELECT * FROM {form_code} WHERE id = :rid"),
            {"rid": fr.record_id},
        )
        row = result.mappings().first()
        return dict(row) if row else {}
    except Exception:
        return {}


async def _load_user_roles(db: AsyncSession, user_id: int, is_portal_user: bool = False) -> set:
    """Load user's current role codes from DB (never from JWT which can be stale)."""
    if is_portal_user:
        r = await db.execute(
            select(Role.role_code)
            .join(PortalUserSystemRole, PortalUserSystemRole.role_id == Role.id)
            .where(PortalUserSystemRole.portal_user_id == user_id)
        )
    else:
        r = await db.execute(
            select(Role.role_code)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user_id)
        )
    return {row[0] for row in r.fetchall()}


def _role_match(user_roles: set, required_role_csv: str | None) -> bool:
    """True if user has any role in required_role_csv.
    Normalises both sides to lowercase without 'role_' prefix so that
    'APPROVER', 'role_APPROVER', and 'approver' all match each other.
    """
    if not required_role_csv:
        return True  # no restriction

    def _n(s: str) -> str:
        s = s.strip().lower()
        return s[len("role_"):] if s.startswith("role_") else s

    allowed_n = {_n(r) for r in required_role_csv.split(",") if r.strip()}
    user_n    = {_n(r) for r in user_roles}
    return bool(user_n & allowed_n)


async def _get_available_transitions(
    db: AsyncSession,
    app: AppApplication,
    user=None,
) -> list:
    """
    Return transitions eligible from the current stage, with conditions evaluated.
    Each item: {id, action_label, to_stage_code, to_status, requires_remarks, has_condition}.
    Falls back to linear next-stage if no cfg_workflow_transitions exist for this stage.
    Only transitions the current user's role can perform are included.
    """
    # Determine from_status based on current status and stage
    # Transitions use from_status (workflow status), not stage_code
    current_status = app.status  # DRAFT / SUBMITTED / RETURNED etc.

    tr_r = await db.execute(
        select(CfgWorkflowTransition).where(
            CfgWorkflowTransition.workflow_code == app.workflow_code,
            CfgWorkflowTransition.from_status == current_status,
            CfgWorkflowTransition.is_active == True,  # noqa: E712
        ).order_by(CfgWorkflowTransition.order_index)
    )
    transitions = tr_r.scalars().all()

    # Compute linear next stage (used for to_stage_code on all transitions)
    default_next = await _compute_next_stage(db, app.workflow_code, app.current_stage_code)

    if not transitions:
        # No transitions configured → fall back to linear next-stage SUBMIT
        if default_next:
            return [{
                "id":             None,
                "action_code":    "SUBMIT",
                "action_label":   "Send to Next Stage",
                "to_stage_code":  default_next,
                "to_status":      "SUBMITTED",
                "requires_remarks": False,
                "has_condition":  False,
            }]
        return []

    # Evaluate conditions and build candidate list (required_role kept for filtering)
    candidates: list[tuple[str | None, dict]] = []
    form_cache: dict = {}

    for tr in transitions:
        if tr.has_condition and tr.condition_form:
            if tr.condition_form not in form_cache:
                form_cache[tr.condition_form] = await _build_form_context(db, app.id, tr.condition_form)
            ctx = form_cache.get(tr.condition_form, {})
            if not _evaluate_condition(tr, ctx):
                continue

        candidates.append((tr.required_role, {
            "id":               tr.id,
            "action_code":      tr.action_code,
            "action_label":     tr.action_label,
            "to_stage_code":    default_next,
            "to_status":        tr.to_status,
            "requires_remarks": tr.requires_remarks,
            "has_condition":    tr.has_condition,
        }))

    if not user or user.is_superuser:
        return [d for _, d in candidates]

    # Role filter — use fresh DB roles (JWT can be stale)
    db_roles    = await _load_user_roles(db, user.id, is_portal_user=getattr(user, 'is_portal_user', False))
    is_assignee = (user.id == app.current_assignee_id)

    filtered = []
    for rr, tr_dict in candidates:
        ac = tr_dict.get("action_code", "").upper()
        # Assigned user can always SUBMIT/FORWARD (forward-type actions bypass role check)
        if is_assignee and ac in ("SUBMIT", "FORWARD"):
            filtered.append(tr_dict)
        elif _role_match(db_roles, rr):
            filtered.append(tr_dict)

    # Fallback: if role config wiped out all transitions for the current assignee
    # (e.g. required_role was accidentally overwritten to "role_ADMIN" only),
    # show only the transitions that have NO stage-specific restriction.
    # Transitions explicitly assigned to another stage (e.g. REJECT → role_CHECKER)
    # are NOT shown — those restrictions are intentional.
    if not filtered and is_assignee:
        def _has_stage_role(rr: str | None) -> bool:
            """True if required_role contains any non-admin stage role."""
            if not rr:
                return False
            for r in rr.split(","):
                r = r.strip().lower()
                if r.startswith("role_"):
                    r = r[len("role_"):]
                if r and r != "admin":
                    return True
            return False

        filtered = [d for rr, d in candidates if not _has_stage_role(rr)]

    return filtered


def _evaluate_condition(transition, record_data: dict) -> bool:
    """Evaluate a transition condition against form record data. Returns True if condition passes."""
    if not getattr(transition, 'has_condition', False):
        return True
    form_code = getattr(transition, 'condition_form', None)
    field    = getattr(transition, 'condition_field', None)
    operator = getattr(transition, 'condition_operator', 'EQ')
    value    = getattr(transition, 'condition_value', None)
    value2   = getattr(transition, 'condition_value2', None)

    if not field:
        return True

    raw = record_data.get(field)
    if raw is None:
        return False

    try:
        # Try numeric comparison
        v = float(str(raw))
        c = float(str(value))
        c2 = float(str(value2)) if value2 else None
    except (ValueError, TypeError):
        v = str(raw)
        c = str(value)
        c2 = str(value2) if value2 else None

    if operator == 'EQ':     return v == c
    if operator == 'NEQ':    return v != c
    if operator == 'GT':     return v > c
    if operator == 'GTE':    return v >= c
    if operator == 'LT':     return v < c
    if operator == 'LTE':    return v <= c
    if operator == 'IN':
        vals = [s.strip() for s in str(value).split(',')]
        return str(raw) in vals
    if operator == 'BETWEEN' and c2 is not None:
        return c <= v <= c2
    return True


# ─── Application Endpoints ────────────────────────────────────────────────────

@router.post("", status_code=201)
async def create_application(
    payload: ApplicationCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Create a new application for an inbox-mode workflow."""
    # Verify workflow exists and is inbox_mode
    wf_r = await db.execute(
        select(CfgWorkflow).where(CfgWorkflow.workflow_code == payload.workflow_code)
    )
    wf = wf_r.scalar_one_or_none()
    if not wf:
        raise HTTPException(404, f"Workflow '{payload.workflow_code}' not found")
    if not wf.inbox_mode:
        raise HTTPException(400, f"Workflow '{payload.workflow_code}' is not an inbox-mode workflow")

    # Find first stage
    stages = await _get_workflow_stages_ordered(db, payload.workflow_code)
    if not stages:
        raise HTTPException(400, "Workflow has no stages configured")
    first_stage = stages[0].stage_code

    app = AppApplication(
        workflow_code=payload.workflow_code,
        current_stage_code=first_stage,
        current_assignee_id=user.id,
        status="DRAFT",
        created_by=user.id,
        submitted_at=None,
        sla_due_at=None,
    )
    db.add(app)
    await db.flush()

    # Generate number
    app.application_number = await _generate_app_number(db, payload.workflow_code)

    # Create stage tracking row
    sla_days = await _get_stage_sla_days(db, payload.workflow_code, first_stage)
    sla_due = (
        datetime.now(timezone.utc) + timedelta(days=sla_days)
        if sla_days else None
    )
    tracking = AppStageTracking(
        application_id=app.id,
        stage_code=first_stage,
        assignee_id=user.id,
        sla_days=sla_days,
        sla_due_at=sla_due,
    )
    db.add(tracking)

    # Set application SLA from first stage
    if sla_due:
        app.sla_due_at = sla_due

    await db.commit()
    await db.refresh(app)
    return _app_dict(app)


def _date_bounds(date_from: Optional[str], date_to: Optional[str]):
    """Parse 'YYYY-MM-DD' (or 'DD-MM-YYYY') into a [start, end_exclusive) UTC range
    for filtering created_at server-side. Returns (start, end_exclusive), either None."""
    def _p(s):
        if not s:
            return None
        for fmt in ("%Y-%m-%d", "%d-%m-%Y"):
            try:
                return datetime.strptime(s.strip(), fmt).replace(tzinfo=timezone.utc)
            except ValueError:
                continue
        return None
    start = _p(date_from)
    end = _p(date_to)
    return start, (end + timedelta(days=1)) if end else None


@router.get("")
async def list_my_applications(
    status: Optional[str] = None,
    workflow_code: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List applications created by or currently assigned to the current user."""
    q = select(AppApplication).where(
        or_(
            AppApplication.created_by == user.id,
            AppApplication.current_assignee_id == user.id,
        )
    ).order_by(AppApplication.created_at.desc())

    if status:
        q = q.where(AppApplication.status == status)
    if workflow_code:
        q = q.where(AppApplication.workflow_code == workflow_code)
    _start, _end = _date_bounds(date_from, date_to)
    if _start:
        q = q.where(AppApplication.created_at >= _start)
    if _end:
        q = q.where(AppApplication.created_at < _end)

    result = await db.execute(q)
    return [_app_dict(a) for a in result.scalars().all()]


@router.get("/inbox")
async def get_inbox(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return applications currently assigned to this user (their inbox)."""
    q = select(AppApplication).where(
        AppApplication.current_assignee_id == user.id,
        AppApplication.status.notin_(["APPROVED", "REJECTED", "CANCELLED"]),
    ).order_by(AppApplication.sla_due_at.asc().nullslast(), AppApplication.created_at.desc())

    _start, _end = _date_bounds(date_from, date_to)
    if _start:
        q = q.where(AppApplication.created_at >= _start)
    if _end:
        q = q.where(AppApplication.created_at < _end)

    result = await db.execute(q)
    apps = result.scalars().all()

    out = []
    for app in apps:
        # Fetch tracking rows
        tr_r = await db.execute(
            select(AppStageTracking)
            .where(AppStageTracking.application_id == app.id)
            .order_by(AppStageTracking.started_at.asc())
        )
        tracking = [
            {
                "stage_code":    t.stage_code,
                "assignee_id":   t.assignee_id,
                "started_at":    t.started_at.isoformat() if t.started_at else None,
                "completed_at":  t.completed_at.isoformat() if t.completed_at else None,
                "sla_days":      t.sla_days,
                "sla_due_at":    t.sla_due_at.isoformat() if t.sla_due_at else None,
                "action_taken":  t.action_taken,
                "remarks":       t.remarks,
            }
            for t in tr_r.scalars().all()
        ]
        out.append(_app_dict(app, tracking))
    return out


@router.get("/inbox-form-codes")
async def get_inbox_form_codes(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return form codes that belong to inbox-mode workflows (via Form Assignments)."""
    result = await db.execute(
        select(CfgGenTable.table_code)
        .join(CfgWorkflow, CfgWorkflow.workflow_code == CfgGenTable.workflow_code)
        .where(CfgWorkflow.inbox_mode == True)  # noqa: E712
    )
    return [r[0] for r in result.fetchall()]


@router.get("/{app_id}")
async def get_application(
    app_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Get application detail with tracking + form records."""
    result = await db.execute(
        select(AppApplication).where(AppApplication.id == app_id)
    )
    app = result.scalar_one_or_none()
    if not app:
        raise HTTPException(404, f"Application {app_id} not found")

    # Check access: created_by OR current_assignee OR previous stage assignee OR superuser
    if not user.is_superuser:
        # Check if user is current assignee, creator, or was ever an assignee
        tr_r = await db.execute(
            select(AppStageTracking.assignee_id)
            .where(AppStageTracking.application_id == app_id)
        )
        assignee_ids = {r[0] for r in tr_r.fetchall() if r[0]}
        allowed = {app.created_by, app.current_assignee_id} | assignee_ids
        if user.id not in allowed:
            raise HTTPException(403, "Access denied")

    # Fetch tracking
    tr_r = await db.execute(
        select(AppStageTracking)
        .where(AppStageTracking.application_id == app_id)
        .order_by(AppStageTracking.started_at.asc())
    )
    tracking = []
    for t in tr_r.scalars().all():
        tracking.append({
            "stage_code":   t.stage_code,
            "assignee_id":  t.assignee_id,
            "started_at":   t.started_at.isoformat() if t.started_at else None,
            "completed_at": t.completed_at.isoformat() if t.completed_at else None,
            "sla_days":     t.sla_days,
            "sla_due_at":   t.sla_due_at.isoformat() if t.sla_due_at else None,
            "action_taken": t.action_taken,
            "remarks":      t.remarks,
        })

    # Fetch form records
    fr_r = await db.execute(
        select(AppFormRecord)
        .where(AppFormRecord.application_id == app_id)
        .order_by(AppFormRecord.created_at.asc())
    )
    form_records = [
        {
            "id":           r.id,
            "form_code":    r.form_code,
            "record_id":    r.record_id,
            "stage_code":   r.stage_code,
            "created_at":   r.created_at.isoformat() if r.created_at else None,
        }
        for r in fr_r.scalars().all()
    ]

    # Prefer cfg_workflow_forms ordering when it has entries for this workflow,
    # otherwise fall back to expanding cfg_gen_tables.active_stages.
    wf_forms_r = await db.execute(
        select(CfgWorkflowForms)
        .where(CfgWorkflowForms.workflow_code == app.workflow_code)
        .order_by(CfgWorkflowForms.stage_code, CfgWorkflowForms.order_index)
    )
    wf_forms = wf_forms_r.scalars().all()
    if wf_forms:
        configured_forms = [
            {
                "form_code":   f.form_code,
                "stage_code":  f.stage_code,
                "order_index": f.order_index,
                "is_required": f.is_required,
            }
            for f in wf_forms
        ]
    else:
        # Fallback: expand cfg_gen_tables.active_stages
        gen_tables_r = await db.execute(
            select(CfgGenTable)
            .where(CfgGenTable.workflow_code == app.workflow_code)
            .order_by(CfgGenTable.order_index)
        )
        configured_forms = []
        for f in gen_tables_r.scalars().all():
            stages_csv = f.active_stages or ''
            stage_codes = [s.strip() for s in stages_csv.split(',') if s.strip()]
            for idx, stage_code in enumerate(stage_codes):
                configured_forms.append({
                    "form_code":   f.table_code,
                    "stage_code":  stage_code,
                    "order_index": idx,
                    "is_required": True,
                })

    # Compute available transitions and next stage
    available_transitions = await _get_available_transitions(db, app, user)
    # next_stage_code: prefer from transitions, fall back to linear stage order
    # (ensures the frontend always has the next stage even if transitions are role-filtered)
    next_stage_code = (
        available_transitions[0]["to_stage_code"] if available_transitions
        else await _compute_next_stage(db, app.workflow_code, app.current_stage_code)
    )

    d = _app_dict(app, tracking, next_stage_code=next_stage_code, available_transitions=available_transitions)
    d["form_records"] = form_records
    d["configured_forms"] = configured_forms
    return d


@router.post("/{app_id}/form-records", status_code=201)
async def link_form_record(
    app_id: int,
    payload: ApplicationFormRecord,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Link a generated form record to an application (called after saving a form)."""
    result = await db.execute(
        select(AppApplication).where(AppApplication.id == app_id)
    )
    app = result.scalar_one_or_none()
    if not app:
        raise HTTPException(404, f"Application {app_id} not found")

    if app.current_assignee_id != user.id and not user.is_superuser:
        raise HTTPException(403, "Only the current assignee can add form records")

    # Upsert: update if same form_code + stage already exists
    existing_r = await db.execute(
        select(AppFormRecord).where(
            AppFormRecord.application_id == app_id,
            AppFormRecord.form_code == payload.form_code,
            AppFormRecord.stage_code == app.current_stage_code,
        )
    )
    existing = existing_r.scalar_one_or_none()
    if existing:
        existing.record_id = payload.record_id
    else:
        db.add(AppFormRecord(
            application_id=app_id,
            form_code=payload.form_code,
            record_id=payload.record_id,
            stage_code=app.current_stage_code,
        ))
    await db.commit()
    return {"ok": True, "form_code": payload.form_code, "record_id": payload.record_id}


# Forms that must pass a budget-availability check before they can be submitted.
#   form_code → (table, head_col, office_col, amount_col, calling_module)
_BUDGET_CONSUMERS = {
    "sanction_request": ("tb_sanction_request", "account_head_id", "office_id", "proposed_amount", "SANCTION"),
    "bill":             ("tb_bill",             "account_head_id", "office_id", "net_amount",      "BILL"),
}

async def _budget_precheck(db: AsyncSession, app):
    """Block submit/approve when the linked record has no budget availability (HARD_STOP).
    Spec §9.2 step 3 — Sanction validates budget availability before proceeding."""
    fr = (await db.execute(
        select(AppFormRecord).where(AppFormRecord.application_id == app.id)
    )).scalars().first()
    if not fr or fr.form_code not in _BUDGET_CONSUMERS:
        return
    tbl, head_c, off_c, amt_c, module = _BUDGET_CONSUMERS[fr.form_code]
    row = (await db.execute(text(f"SELECT * FROM {tbl} WHERE id=:id"), {"id": fr.record_id})).mappings().first()
    if not row or not row.get(head_c) or not row.get(amt_c):
        return
    fy = (await db.execute(text("SELECT id FROM financial_years WHERE is_current LIMIT 1"))).scalar()
    if not fy:
        return
    from app.routers.budget_control_router import availability_verdict
    v = await availability_verdict(db, fy, row[head_c], row.get(off_c), None, None, module, row[amt_c])
    if v["verdict"] == "HARD_STOP":
        hint = " Raise a Budget Control Override Request to proceed." if v["override_allowed"] else ""
        raise HTTPException(400, f"Budget check failed — {v['message']}{hint}")


_NOTIF_PREFIX = {"BUDGET_STD": "budget", "SANCTION_STD": "sanction", "BILL_STD": "bill"}

async def _fire_budget_notif(db: AsyncSession, app, action_event: str):
    """Fire a workflow notification event (best-effort) for BUDGET_STD / SANCTION_STD apps.
    action_event is the bare action ('submitted'|'approved'|'returned'|'rejected'); the module
    prefix is derived from the workflow so budget.* and sanction.* rules both fire."""
    prefix = _NOTIF_PREFIX.get(getattr(app, "workflow_code", None))
    if not prefix:
        return
    try:
        from app.notifications.event_bus import fire_event
        fr = (await db.execute(
            select(AppFormRecord).where(AppFormRecord.application_id == app.id)
        )).scalars().first()
        payload = {
            "application_number": app.application_number,
            "created_by": app.created_by,
            "form_code": (fr.form_code if fr else None),
            "record_id": (fr.record_id if fr else None),
            "status": app.status,
        }
        await fire_event(f"{prefix}.{action_event}", payload, db, tenant_id=None)
    except Exception:
        pass  # notifications are best-effort; never block the workflow


@router.post("/{app_id}/submit")
async def submit_to_next_stage(
    app_id: int,
    payload: StageSubmit,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Submit application to next stage, assigning to a specific user."""
    app_r = await db.execute(
        select(AppApplication).where(AppApplication.id == app_id)
    )
    app = app_r.scalar_one_or_none()
    if not app:
        raise HTTPException(404, f"Application {app_id} not found")

    if app.current_assignee_id != user.id and not user.is_superuser:
        raise HTTPException(403, "Only the current assignee can submit")

    # Allow DRAFT/RETURNED (maker submits) and SUBMITTED (intermediate stage forwarding)
    if app.status not in ("DRAFT", "RETURNED", "SUBMITTED"):
        raise HTTPException(400, f"Cannot forward from status '{app.status}'")

    # Budget availability gate (e.g. Sanction Request) — blocks submit on HARD_STOP
    await _budget_precheck(db, app)

    # Resolve eligible transitions with condition evaluation
    available = await _get_available_transitions(db, app, user)
    if not available:
        raise HTTPException(400, "No eligible transitions from current stage")

    # Pick the requested transition (or the first one if only one)
    if payload.transition_id:
        chosen = next((t for t in available if t["id"] == payload.transition_id), None)
        if not chosen:
            raise HTTPException(400, f"Transition {payload.transition_id} not eligible from current state")
    else:
        chosen = available[0]

    next_stage_code = chosen["to_stage_code"]
    if not next_stage_code:
        raise HTTPException(400, "Transition has no target stage — already at final stage?")

    # Always use SUBMITTED when forwarding between stages (the transition's to_status
    # like APPROVED is only for final-stage actions that go through /action)
    next_status = "SUBMITTED"

    # Close current tracking row
    tr_r = await db.execute(
        select(AppStageTracking).where(
            AppStageTracking.application_id == app_id,
            AppStageTracking.stage_code == app.current_stage_code,
            AppStageTracking.completed_at.is_(None),
        )
    )
    current_track = tr_r.scalars().first()
    if current_track:
        current_track.completed_at = datetime.now(timezone.utc)
        current_track.action_taken = "FORWARD"
        current_track.remarks = payload.remarks
        current_track.completed_by = user.id

    # Create next stage tracking
    sla_days = await _get_stage_sla_days(db, app.workflow_code, next_stage_code)
    sla_due = datetime.now(timezone.utc) + timedelta(days=sla_days) if sla_days else None

    db.add(AppStageTracking(
        application_id=app_id,
        stage_code=next_stage_code,
        assignee_id=payload.assignee_id,
        sla_days=sla_days,
        sla_due_at=sla_due,
    ))

    # Advance application
    app.current_stage_code = next_stage_code
    app.current_assignee_id = payload.assignee_id
    app.status = next_status
    app.submitted_at = datetime.now(timezone.utc)
    app.sla_due_at = sla_due

    # Hold-Edit-Until-Approve — if the target stage is configured lock_on_entry,
    # flip is_locked=TRUE on every form row attached to this application.
    try:
        st = (await db.execute(
            select(CfgWorkflowStage).where(
                CfgWorkflowStage.workflow_code == app.workflow_code,
                CfgWorkflowStage.stage_code == next_stage_code,
            )
        )).scalar_one_or_none()
        if st and getattr(st, "lock_on_entry", False):
            _fr = (await db.execute(
                select(AppFormRecord).where(AppFormRecord.application_id == app_id)
            )).scalars().all()
            for _rec in _fr:
                await db.execute(
                    text(f'UPDATE "form_{_rec.form_code}" SET is_locked=TRUE WHERE id=:i'),
                    {"i": _rec.record_id},
                )
    except Exception:
        pass

    await db.commit()
    await db.refresh(app)
    await _fire_budget_notif(db, app, "submitted")
    return _app_dict(app)


@router.post("/{app_id}/action")
async def perform_action(
    app_id: int,
    payload: StageAction,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Perform APPROVE / RETURN / REJECT / FORWARD on an application at current stage."""
    app_r = await db.execute(
        select(AppApplication).where(AppApplication.id == app_id)
    )
    app = app_r.scalar_one_or_none()
    if not app:
        raise HTTPException(404, f"Application {app_id} not found")

    if app.current_assignee_id != user.id and not user.is_superuser:
        raise HTTPException(403, "You are not assigned to this application")

    action = payload.action_code.upper()

    # Close current tracking row
    tr_r = await db.execute(
        select(AppStageTracking).where(
            AppStageTracking.application_id == app_id,
            AppStageTracking.stage_code == app.current_stage_code,
            AppStageTracking.completed_at.is_(None),
        )
    )
    current_track = tr_r.scalars().first()
    if current_track:
        current_track.completed_at = datetime.now(timezone.utc)
        current_track.action_taken = action
        current_track.remarks = payload.remarks
        current_track.completed_by = user.id

    if action == "APPROVE":
        app.status = "APPROVED"
        app.current_assignee_id = None
        # Budget Availability Control Engine — post approved budget movements to the ledger
        try:
            from app.services import budget_ledger
            _fr = (await db.execute(
                select(AppFormRecord).where(AppFormRecord.application_id == app_id)
            )).scalars().all()
            for _rec in _fr:
                await budget_ledger.on_application_approved(db, _rec.form_code, _rec.record_id, user.id)
        except Exception:
            pass  # ledger posting is best-effort; never block the approval

        # Hold-Edit-Until-Approve — settle staged edits from `pending_edits` into the row.
        try:
            from app.routers.pending_edits_router import settle_pending_on_workflow_approve
            _fr2 = (await db.execute(
                select(AppFormRecord).where(AppFormRecord.application_id == app_id)
            )).scalars().all()
            for _rec in _fr2:
                await settle_pending_on_workflow_approve(db, _rec.form_code, _rec.record_id, user.id)
                # Also unlock the row so post-approval edits by the owner work.
                await db.execute(text(f'UPDATE "form_{_rec.form_code}" SET is_locked=FALSE WHERE id=:i'),
                                  {"i": _rec.record_id})
        except Exception:
            pass

    elif action == "REJECT":
        app.status = "REJECTED"
        app.current_assignee_id = None
        # Discard staged edits — they are kept as REJECTED for audit but not applied.
        try:
            from app.routers.pending_edits_router import discard_pending_on_workflow_reject
            _fr3 = (await db.execute(
                select(AppFormRecord).where(AppFormRecord.application_id == app_id)
            )).scalars().all()
            for _rec in _fr3:
                await discard_pending_on_workflow_reject(db, _rec.form_code, _rec.record_id, user.id)
                await db.execute(text(f'UPDATE "form_{_rec.form_code}" SET is_locked=FALSE WHERE id=:i'),
                                  {"i": _rec.record_id})
        except Exception:
            pass

    elif action == "RETURN":
        # Return to stage 1 (creator)
        stages = await _get_workflow_stages_ordered(db, app.workflow_code)
        first_stage = stages[0].stage_code if stages else app.current_stage_code

        sla_days = await _get_stage_sla_days(db, app.workflow_code, first_stage)
        sla_due = datetime.now(timezone.utc) + timedelta(days=sla_days) if sla_days else None

        db.add(AppStageTracking(
            application_id=app_id,
            stage_code=first_stage,
            assignee_id=app.created_by,
            sla_days=sla_days,
            sla_due_at=sla_due,
        ))
        app.current_stage_code = first_stage
        app.current_assignee_id = app.created_by
        app.status = "RETURNED"
        app.sla_due_at = sla_due

    elif action == "FORWARD":
        if not payload.next_assignee_id:
            raise HTTPException(400, "FORWARD action requires next_assignee_id")
        stages = await _get_workflow_stages_ordered(db, app.workflow_code)
        stage_codes = [s.stage_code for s in stages]
        try:
            current_idx = stage_codes.index(app.current_stage_code)
        except ValueError:
            raise HTTPException(400, "Stage not found in workflow")

        if current_idx >= len(stage_codes) - 1:
            raise HTTPException(400, "Already at the last stage")

        next_stage_code = stage_codes[current_idx + 1]
        sla_days = await _get_stage_sla_days(db, app.workflow_code, next_stage_code)
        sla_due = datetime.now(timezone.utc) + timedelta(days=sla_days) if sla_days else None

        db.add(AppStageTracking(
            application_id=app_id,
            stage_code=next_stage_code,
            assignee_id=payload.next_assignee_id,
            sla_days=sla_days,
            sla_due_at=sla_due,
        ))
        app.current_stage_code = next_stage_code
        app.current_assignee_id = payload.next_assignee_id
        app.status = "SUBMITTED"
        app.sla_due_at = sla_due
    else:
        raise HTTPException(400, f"Unknown action '{action}'. Use APPROVE/REJECT/RETURN/FORWARD")

    await db.commit()
    await db.refresh(app)
    _notif_map = {"APPROVE": "approved", "RETURN": "returned", "REJECT": "rejected"}
    if action in _notif_map:
        await _fire_budget_notif(db, app, _notif_map[action])
    return _app_dict(app)


# ─── Workflow Forms (admin: configure which forms in which stage) ─────────────

@router.get("/workflow-forms/{workflow_code}")
async def get_workflow_forms(
    workflow_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Get the form-stage mapping for an inbox-mode workflow."""
    result = await db.execute(
        select(CfgWorkflowForms)
        .where(CfgWorkflowForms.workflow_code == workflow_code)
        .order_by(CfgWorkflowForms.stage_code, CfgWorkflowForms.order_index)
    )
    return [
        {
            "id":          r.id,
            "form_code":   r.form_code,
            "stage_code":  r.stage_code,
            "order_index": r.order_index,
            "is_required": r.is_required,
        }
        for r in result.scalars().all()
    ]


class WorkflowFormsPayload(BaseModel):
    forms: List[dict]   # [{"form_code": str, "stage_code": str, "order_index": int, "is_required": bool}]


@router.put("/workflow-forms/{workflow_code}")
async def set_workflow_forms(
    workflow_code: str,
    payload: WorkflowFormsPayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Replace the form-stage mapping for a workflow."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    await db.execute(
        delete(CfgWorkflowForms).where(CfgWorkflowForms.workflow_code == workflow_code)
    )
    for f in payload.forms:
        db.add(CfgWorkflowForms(
            workflow_code=workflow_code,
            form_code=f.get("form_code"),
            stage_code=f.get("stage_code"),
            order_index=f.get("order_index", 0),
            is_required=f.get("is_required", True),
        ))
    await db.commit()
    return {"ok": True, "workflow_code": workflow_code, "count": len(payload.forms)}


# ─── Users for stage (who can be assigned next) ──────────────────────────────

@router.get("/stage-users/{workflow_code}/{stage_code}")
async def get_stage_users(
    workflow_code: str,
    stage_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return users who can handle the given stage (have the stage role)."""
    from app.models.auth_models import AppUser, Role, UserRole, PortalUser, PortalUserSystemRole
    from sqlalchemy import text as _text

    # Find roles associated with this stage via cfg_stage_role
    stage_roles_r = await db.execute(
        _text("SELECT role_code FROM cfg_stage_role WHERE stage_code = :sc"),
        {"sc": stage_code.upper()},
    )
    stage_role_codes = [r[0] for r in stage_roles_r.fetchall()]

    if not stage_role_codes:
        # Fallback: look for generic role_STAGECODE
        stage_role_codes = [f"role_{stage_code.upper()}"]

    # Find app_users with any of these roles
    users_r = await db.execute(
        select(AppUser)
        .join(UserRole, UserRole.user_id == AppUser.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            Role.role_code.in_(stage_role_codes),
            AppUser.is_active == True,  # noqa: E712
        )
        .distinct()
        .order_by(AppUser.full_name)
    )
    result = [
        {"id": u.id, "full_name": u.full_name, "login_id": u.login_id, "is_portal_user": False}
        for u in users_r.scalars().all()
    ]

    # Also include portal_users with any of these roles via portal_user_system_roles
    portal_r = await db.execute(
        select(PortalUser)
        .join(PortalUserSystemRole, PortalUserSystemRole.portal_user_id == PortalUser.id)
        .join(Role, Role.id == PortalUserSystemRole.role_id)
        .where(
            Role.role_code.in_(stage_role_codes),
            PortalUser.is_active == True,  # noqa: E712
        )
        .distinct()
        .order_by(PortalUser.full_name)
    )
    for pu in portal_r.scalars().all():
        result.append({"id": pu.id, "full_name": pu.full_name, "login_id": pu.login_id, "is_portal_user": True})

    return sorted(result, key=lambda x: x["full_name"])
