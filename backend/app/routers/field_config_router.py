"""
Field Config Router — CRUD for per-field validations and dependency rules.
These feed the generator to produce smart validation + auto-fill logic.
"""
from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenValidation, CfgGenDependency

router = APIRouter(prefix="/field-config", tags=["Field Config"])


# ══════════════════════════════════════════════════════════════════════════════
# VALIDATIONS
# ══════════════════════════════════════════════════════════════════════════════
# rule_type values:
#   MIN               — minimum value  (NUMERIC/INTEGER/DATE)
#   MAX               — maximum value
#   REGEX             — pattern match  (VARCHAR/TEXT)
#   CANNOT_EXCEED     — value ≤ another field's value
#   REQUIRED_IF       — required when another field has a specific value
#   MIN_LENGTH        — minimum character count
#   MAX_LENGTH        — maximum character count
# ──────────────────────────────────────────────────────────────────────────────

class ValidationIn(BaseModel):
    column_code:   str
    rule_type:     str
    rule_value:    Optional[str] = None   # the threshold/pattern/field_code
    error_message: Optional[str] = None


@router.get("/tables/{table_code}/validations")
async def list_validations(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgGenValidation).where(CfgGenValidation.table_code == table_code)
    )
    return [_v(r) for r in result.scalars().all()]


@router.post("/tables/{table_code}/validations", status_code=201)
async def add_validation(
    table_code: str,
    payload: ValidationIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    row = CfgGenValidation(table_code=table_code, **payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _v(row)


@router.put("/tables/{table_code}/validations/{val_id}")
async def update_validation(
    table_code: str,
    val_id: int,
    payload: ValidationIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgGenValidation).where(CfgGenValidation.id == val_id, CfgGenValidation.table_code == table_code)
    )
    row = result.scalar_one_or_none()
    if not row: raise HTTPException(404, "Validation not found")
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _v(row)


@router.delete("/tables/{table_code}/validations/{val_id}", status_code=204)
async def delete_validation(
    table_code: str, val_id: int,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    await db.execute(delete(CfgGenValidation).where(
        CfgGenValidation.id == val_id, CfgGenValidation.table_code == table_code
    ))
    await db.commit()


def _v(r: CfgGenValidation) -> dict:
    return {
        "id": r.id, "table_code": r.table_code,
        "column_code": r.column_code, "rule_type": r.rule_type,
        "rule_value": r.rule_value, "error_message": r.error_message,
    }


# ══════════════════════════════════════════════════════════════════════════════
# DEPENDENCIES
# ══════════════════════════════════════════════════════════════════════════════
# action values:
#   AUTOFILL        — when source changes, copy source_field value to target
#   LOCK            — when source has a value, make target read-only
#   HIDE            — when source has a truthy value, hide target
#   SHOW            — target is hidden by default; shown only when source is truthy (use for checkboxes)
#   CASCADE_FILTER  — when source changes, filter target dropdown by source value
#   CANNOT_EXCEED   — target value must ≤ source_field value
# ──────────────────────────────────────────────────────────────────────────────

class DependencyIn(BaseModel):
    source_column: str          # the field that triggers the rule
    target_column: str          # the field that is affected
    action:        str          # AUTOFILL / LOCK / HIDE / CASCADE_FILTER
    source_field:  Optional[str] = None   # for AUTOFILL: which sub-field to copy


@router.get("/tables/{table_code}/dependencies")
async def list_dependencies(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgGenDependency).where(CfgGenDependency.table_code == table_code)
    )
    return [_d(r) for r in result.scalars().all()]


@router.post("/tables/{table_code}/dependencies", status_code=201)
async def add_dependency(
    table_code: str,
    payload: DependencyIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    row = CfgGenDependency(table_code=table_code, **payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _d(row)


@router.put("/tables/{table_code}/dependencies/{dep_id}")
async def update_dependency(
    table_code: str, dep_id: int,
    payload: DependencyIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    result = await db.execute(
        select(CfgGenDependency).where(CfgGenDependency.id == dep_id, CfgGenDependency.table_code == table_code)
    )
    row = result.scalar_one_or_none()
    if not row: raise HTTPException(404, "Dependency not found")
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _d(row)


@router.delete("/tables/{table_code}/dependencies/{dep_id}", status_code=204)
async def delete_dependency(
    table_code: str, dep_id: int,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    await db.execute(delete(CfgGenDependency).where(
        CfgGenDependency.id == dep_id, CfgGenDependency.table_code == table_code
    ))
    await db.commit()


def _d(r: CfgGenDependency) -> dict:
    return {
        "id": r.id, "table_code": r.table_code,
        "source_column": r.source_column, "target_column": r.target_column,
        "action": r.action, "source_field": r.source_field,
    }
