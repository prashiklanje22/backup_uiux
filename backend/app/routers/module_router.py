from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgModule, CfgGenTable

router = APIRouter(prefix="/modules", tags=["Modules"])


# ─── Schemas ─────────────────────────────────────────────────────────────────

class ModuleIn(BaseModel):
    module_code:  str
    module_name:  str
    parent_module_code: Optional[str] = None   # top-level when null; sub-module of that code otherwise
    icon:         Optional[str] = None
    description:  Optional[str] = None
    is_active:    bool = True
    order_index:  int = 0


class ModuleUpdate(BaseModel):
    module_name:  str
    parent_module_code: Optional[str] = None   # top-level when null; sub-module of that code otherwise
    icon:         Optional[str] = None
    description:  Optional[str] = None
    is_active:    bool = True
    order_index:  int = 0


# ─── Helpers ─────────────────────────────────────────────────────────────────

async def _get_module_or_404(code: str, db: AsyncSession) -> CfgModule:
    result = await db.execute(
        select(CfgModule).where(CfgModule.module_code == code)
    )
    mod = result.scalar_one_or_none()
    if not mod:
        raise HTTPException(404, f"Module '{code}' not found")
    return mod


def _module_to_dict(m: CfgModule, form_count: int = 0) -> dict:
    return {
        "id":          m.id,
        "module_code": m.module_code,
        "module_name": m.module_name,
        "parent_module_code": getattr(m, "parent_module_code", None),
        "icon":        m.icon,
        "description": m.description,
        "is_active":   m.is_active,
        "order_index": m.order_index,
        "form_count":  form_count,
        "created_at":  m.created_at.isoformat() if m.created_at else None,
    }


async def _validate_parent_module(parent_code: Optional[str], self_code: str, db: AsyncSession):
    """Enforce the two-level cap and no-self-parenting rule.

    Rules:
      1. Parent must exist.
      2. Parent must itself be a top-level module (parent_module_code IS NULL).
         Prevents grand-children.
      3. A module can't be its own parent, and setting a parent on a module that
         already has children (would become depth-3) is rejected.
    """
    if not parent_code:
        return
    if parent_code == self_code:
        raise HTTPException(400, "A module cannot be its own parent")
    parent = (await db.execute(select(CfgModule).where(CfgModule.module_code == parent_code))).scalar_one_or_none()
    if not parent:
        raise HTTPException(400, f"Parent module '{parent_code}' does not exist")
    if getattr(parent, "parent_module_code", None):
        raise HTTPException(400, f"Cannot nest under '{parent_code}' — it is already a sub-module. Hierarchy is limited to two levels.")
    # If this module already has children, it must stay top-level
    has_children = (await db.execute(
        select(func.count()).select_from(CfgModule).where(CfgModule.parent_module_code == self_code)
    )).scalar_one()
    if has_children:
        raise HTTPException(400, f"Cannot demote '{self_code}' to a sub-module — it already has {has_children} sub-module(s). Move those to another parent first.")


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("")
async def list_modules(
    all: bool = Query(False, description="If true, return all modules regardless of form count (used by admin Table Designer)"),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    List modules.
    - Default (all=false): only modules that have at least 1 generated form (sidebar navigation).
    - all=true: all modules in cfg_modules (admin Table Designer dropdown).
    """
    # Count forms per module (only count generated forms)
    count_result = await db.execute(
        select(CfgGenTable.module_code, func.count(CfgGenTable.id).label("cnt"))
        .where(CfgGenTable.is_generated == True)  # noqa: E712
        .group_by(CfgGenTable.module_code)
    )
    form_counts: dict[str, int] = {row.module_code: row.cnt for row in count_result.all()}

    if all:
        # Return every row in cfg_modules (for Table Designer dropdown)
        mod_result = await db.execute(
            select(CfgModule).order_by(CfgModule.order_index, CfgModule.module_code)
        )
    else:
        # Only return modules that have at least one generated form (for sidebar)
        mod_result = await db.execute(
            select(CfgModule)
            .where(CfgModule.module_code.in_(list(form_counts.keys())))
            .order_by(CfgModule.order_index, CfgModule.module_code)
        )
    modules = mod_result.scalars().all()

    # For any module_code with forms but no cfg_modules row, return a synthetic entry
    existing_codes = {m.module_code for m in modules}
    result = [_module_to_dict(m, form_counts.get(m.module_code, 0)) for m in modules]

    for code, cnt in form_counts.items():
        if code not in existing_codes:
            result.append({
                "id": None, "module_code": code,
                "module_name": code.replace("_", " ").title(),
                "icon": None, "description": None,
                "is_active": True, "order_index": 99,
                "form_count": cnt, "created_at": None,
            })

    result.sort(key=lambda x: (x["order_index"], x["module_code"]))
    return result


@router.post("", status_code=201)
async def create_module(
    payload: ModuleIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Create a new module. module_code must be unique."""
    exists = await db.execute(
        select(CfgModule).where(CfgModule.module_code == payload.module_code)
    )
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Module code '{payload.module_code}' already exists")

    await _validate_parent_module(payload.parent_module_code, payload.module_code, db)
    mod = CfgModule(**payload.model_dump())
    db.add(mod)
    await db.commit()
    await db.refresh(mod)
    return _module_to_dict(mod)


@router.put("/{code}")
async def update_module(
    code: str,
    payload: ModuleUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update module name, icon, description, is_active, order_index, and parent."""
    mod = await _get_module_or_404(code, db)
    await _validate_parent_module(payload.parent_module_code, code, db)
    for k, v in payload.model_dump().items():
        setattr(mod, k, v)
    await db.commit()
    await db.refresh(mod)
    return _module_to_dict(mod)


@router.put("/{code}/toggle")
async def toggle_module(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Toggle is_active for the module."""
    mod = await _get_module_or_404(code, db)
    mod.is_active = not mod.is_active
    await db.commit()
    await db.refresh(mod)
    return _module_to_dict(mod)


@router.get("/{code}/forms")
async def list_module_forms(
    code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all forms (cfg_gen_tables rows) that belong to this module. Excludes LINES sub-tables."""
    await _get_module_or_404(code, db)
    result = await db.execute(
        select(CfgGenTable)
        .where(
            CfgGenTable.module_code == code,
            or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'),
        )
        .order_by(CfgGenTable.order_index, CfgGenTable.table_code)
    )
    tables = result.scalars().all()
    return [
        {
            "id":           t.id,
            "table_code":   t.table_code,
            "table_name":   t.table_name,
            "display_name": t.display_name,
            "module_code":  t.module_code,
            "icon":         t.icon,
            "workflow_code":t.workflow_code,
            "is_generated": t.is_generated,
            "is_active":    t.is_active,
            "order_index":  t.order_index,
        }
        for t in tables
    ]
