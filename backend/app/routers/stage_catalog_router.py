"""
Stage Catalog — global stage definitions that admins can manage.
System stages (MAKER, CHECKER, APPROVER, AUDITOR) cannot be deleted.
Custom stages can be added for forms with special workflows.

Also manages stage→role mapping: which roles can perform a given stage's work.
"""
from __future__ import annotations
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgStageCatalog, CfgStageRole, CfgGenTable, CfgWorkflowStage

router = APIRouter(prefix="/admin/stages", tags=["Stage Catalog"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class StageCreate(BaseModel):
    stage_code: str
    stage_name: str
    stage_color: str = "bg-slate-100 text-slate-700 border-slate-300"
    order_index: int = 10


class StageUpdate(BaseModel):
    stage_name: Optional[str] = None
    stage_color: Optional[str] = None
    order_index: Optional[int] = None


class StageRolePayload(BaseModel):
    role_codes: List[str]

class ReorderItem(BaseModel):
    stage_code: str
    order_index: int


# ── Helpers ───────────────────────────────────────────────────────────────────

def _to_dict(s: CfgStageCatalog) -> dict:
    return {
        "id":          s.id,
        "stage_code":  s.stage_code,
        "stage_name":  s.stage_name,
        "stage_color": s.stage_color,
        "is_system":   s.is_system,
        "order_index": s.order_index,
    }


# ── Stage CRUD ────────────────────────────────────────────────────────────────

@router.get("")
async def list_stages(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        select(CfgStageCatalog).order_by(CfgStageCatalog.order_index, CfgStageCatalog.stage_code)
    )
    return [_to_dict(s) for s in result.scalars().all()]


@router.post("", status_code=201)
async def create_stage(
    payload: StageCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    code = payload.stage_code.strip().upper()
    ex = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == code))
    if ex.scalar_one_or_none():
        raise HTTPException(400, f"Stage '{code}' already exists")
    stage = CfgStageCatalog(
        stage_code=code,
        stage_name=payload.stage_name.strip(),
        stage_color=payload.stage_color,
        is_system=False,
        order_index=payload.order_index,
    )
    db.add(stage)
    await db.commit()
    await db.refresh(stage)
    return _to_dict(stage)


@router.put("/reorder")
async def reorder_stages(
    items: List[ReorderItem],
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Bulk-update order_index for all stages AND cascade the new order
    across the entire system:
      1. Update CfgStageCatalog.order_index
      2. Re-sort active_stages strings on every cfg_gen_tables row
      3. Re-sort CfgWorkflowStage.order_index for every workflow
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    # ── 1. Apply the new order_index values ──────────────────────────────────
    for item in items:
        result = await db.execute(
            select(CfgStageCatalog).where(CfgStageCatalog.stage_code == item.stage_code.upper())
        )
        stage = result.scalar_one_or_none()
        if stage:
            stage.order_index = item.order_index
    await db.commit()

    # ── 2. Build canonical order map from the updated catalog ─────────────────
    cat_r = await db.execute(
        select(CfgStageCatalog).order_by(CfgStageCatalog.order_index, CfgStageCatalog.stage_code)
    )
    catalog = cat_r.scalars().all()
    order_map = {s.stage_code: i for i, s in enumerate(catalog)}  # code → position

    # ── 3. Re-sort active_stages on every form ────────────────────────────────
    forms_r = await db.execute(
        select(CfgGenTable).where(or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'))
    )
    for form in forms_r.scalars().all():
        if not form.active_stages:
            continue
        codes = [c.strip().upper() for c in form.active_stages.split(",") if c.strip()]
        if codes:
            codes.sort(key=lambda c: order_map.get(c, 9999))
            form.active_stages = ",".join(codes)

    # ── 4. Re-sort CfgWorkflowStage.order_index for every workflow ────────────
    wf_stages_r = await db.execute(select(CfgWorkflowStage))
    wf_stages = wf_stages_r.scalars().all()

    # Group by workflow_code
    from collections import defaultdict
    by_workflow: dict = defaultdict(list)
    for ws in wf_stages:
        by_workflow[ws.workflow_code].append(ws)

    for wf_code, rows in by_workflow.items():
        # Sort this workflow's stage rows by catalog order
        rows.sort(key=lambda r: order_map.get(r.stage_code, 9999))
        # Re-assign sequential order_index (1, 2, 3 …)
        for new_idx, row in enumerate(rows, start=1):
            row.order_index = new_idx

    await db.commit()
    return {"ok": True, "updated_stages": len(items), "updated_workflows": len(by_workflow)}


@router.put("/{code}")
async def update_stage(
    code: str,
    payload: StageUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == code.upper()))
    stage = result.scalar_one_or_none()
    if not stage:
        raise HTTPException(404, f"Stage '{code}' not found")
    if payload.stage_name is not None:
        stage.stage_name = payload.stage_name.strip()
    if payload.stage_color is not None:
        stage.stage_color = payload.stage_color
    if payload.order_index is not None:
        stage.order_index = payload.order_index
    await db.commit()
    await db.refresh(stage)
    return _to_dict(stage)


@router.delete("/{code}", status_code=204)
async def delete_stage(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    result = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == code.upper()))
    stage = result.scalar_one_or_none()
    if not stage:
        raise HTTPException(404, f"Stage '{code}' not found")
    if stage.is_system:
        raise HTTPException(400, f"Cannot delete system stage '{code}'")
    await db.delete(stage)
    await db.commit()


# ── Stage → Role mapping ──────────────────────────────────────────────────────

@router.get("/{code}/roles")
async def get_stage_roles(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all role_codes mapped to a stage."""
    result = await db.execute(
        select(CfgStageRole).where(CfgStageRole.stage_code == code.upper())
    )
    return [{"role_code": r.role_code} for r in result.scalars().all()]


@router.get("/{code}/forms")
async def get_stage_forms(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all generated forms with has_stage flag — whether this stage is in their active_stages."""
    stage_code = code.upper()
    sr = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == stage_code))
    if not sr.scalar_one_or_none():
        raise HTTPException(404, f"Stage '{code}' not found")

    forms_r = await db.execute(
        select(CfgGenTable)
        .where(
            CfgGenTable.is_generated == True,  # noqa: E712
            or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'),
        )
        .order_by(CfgGenTable.module_code, CfgGenTable.table_code)
    )
    forms = forms_r.scalars().all()

    return [
        {
            "table_code":   f.table_code,
            "display_name": f.display_name or f.table_name,
            "module_code":  f.module_code,
            "active_stages": f.active_stages or "MAKER,APPROVER",
            "has_stage":    stage_code in [s.strip() for s in (f.active_stages or "").split(",") if s.strip()],
        }
        for f in forms
    ]


class FormStagePatch(BaseModel):
    form_codes: List[str]   # form table_codes that should have this stage


@router.put("/{code}/forms")
async def set_stage_forms(
    code: str,
    payload: FormStagePatch,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Set which forms include this stage in their active_stages.
    Stages are kept in catalog order (by order_index) after update."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    stage_code = code.upper()

    # Verify stage exists
    sr = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == stage_code))
    if not sr.scalar_one_or_none():
        raise HTTPException(404, f"Stage '{code}' not found")

    # Full stage catalog ordered — used to re-sort active_stages after edit
    catalog_r = await db.execute(select(CfgStageCatalog).order_by(CfgStageCatalog.order_index))
    ordered_codes = [s.stage_code for s in catalog_r.scalars().all()]

    # All generated forms — exclude LINES sub-tables
    forms_r = await db.execute(
        select(CfgGenTable).where(
            CfgGenTable.is_generated == True,  # noqa: E712
            or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'),
        )
    )
    all_forms = forms_r.scalars().all()

    should_have = set(payload.form_codes)

    for form in all_forms:
        current = {s.strip() for s in (form.active_stages or "").split(",") if s.strip()}
        if form.table_code in should_have:
            current.add(stage_code)
        else:
            current.discard(stage_code)

        # Keep at least MAKER and APPROVER
        if not current:
            current = {"MAKER", "APPROVER"}

        # Re-sort by catalog order
        sorted_stages = [c for c in ordered_codes if c in current]
        form.active_stages = ",".join(sorted_stages)

    await db.commit()
    return {"ok": True, "stage_code": stage_code, "form_count": len(should_have)}


@router.put("/{code}/roles")
async def set_stage_roles(
    code: str,
    payload: StageRolePayload,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Replace all role mappings for a stage (bulk set)."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    # Verify stage exists
    res = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == code.upper()))
    if not res.scalar_one_or_none():
        raise HTTPException(404, f"Stage '{code}' not found")

    await db.execute(delete(CfgStageRole).where(CfgStageRole.stage_code == code.upper()))
    for role_code in {rc.strip().upper() for rc in payload.role_codes if rc.strip()}:
        db.add(CfgStageRole(stage_code=code.upper(), role_code=role_code))
    await db.commit()

    result = await db.execute(
        select(CfgStageRole).where(CfgStageRole.stage_code == code.upper())
    )
    return [{"role_code": r.role_code} for r in result.scalars().all()]
