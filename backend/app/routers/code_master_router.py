"""
Code Master — admin CRUD for reference / lookup data.
"""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel

from app.core.database import get_db
from app.core.dependencies import get_current_user, AuthUser
from app.models.config_models import CodeMaster

router = APIRouter(prefix="/code-master", tags=["Code Master"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class CodeMasterIn(BaseModel):
    code_group_id:     Optional[int]   = None
    code_sub_group_id: Optional[int]   = None
    code_desc:         str
    code_desc_ol:      Optional[str]   = None
    display_code:      Optional[str]   = None
    identify_code:     int             = 0
    print_position:    float           = 0.0
    active_flag:       Optional[str]   = 'Y'
    parent_flag:       str             = 'N'
    fix_flag:          Optional[str]   = 'Y'
    enter_desc:        Optional[str]   = None
    pass_desc:         Optional[str]   = None
    varchar_1:         Optional[str]   = None
    varchar_2:         Optional[str]   = None
    varchar_3:         Optional[str]   = None


# ─── Serialiser ───────────────────────────────────────────────────────────────

def _row(c: CodeMaster) -> dict:
    return {
        "code_mst_id":       c.code_mst_id,
        "code_group_id":     c.code_group_id,
        "code_sub_group_id": c.code_sub_group_id,
        "code_desc":         c.code_desc,
        "code_desc_ol":      c.code_desc_ol,
        "display_code":      c.display_code,
        "identify_code":     c.identify_code,
        "print_position":    float(c.print_position) if c.print_position is not None else 0.0,
        "active_flag":       c.active_flag,
        "parent_flag":       c.parent_flag,
        "fix_flag":          c.fix_flag,
        "enter_user_id":     c.enter_user_id,
        "enter_desc":        c.enter_desc,
        "pass_user_id":      c.pass_user_id,
        "pass_desc":         c.pass_desc,
        "varchar_1":         c.varchar_1,
        "varchar_2":         c.varchar_2,
        "varchar_3":         c.varchar_3,
    }


# ─── List ─────────────────────────────────────────────────────────────────────

@router.get("")
async def list_codes(
    code_group_id: Optional[int]  = None,
    active_flag:   Optional[str]  = None,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    q = select(CodeMaster).order_by(CodeMaster.code_group_id, CodeMaster.print_position, CodeMaster.code_mst_id)
    if code_group_id is not None:
        q = q.where(CodeMaster.code_group_id == code_group_id)
    if active_flag is not None:
        q = q.where(CodeMaster.active_flag == active_flag)
    result = await db.execute(q)
    return [_row(c) for c in result.scalars().all()]


# ─── Groups with counts ────────────────────────────────────────────────────────

@router.get("/groups")
async def list_groups(
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    result = await db.execute(
        select(CodeMaster.code_group_id, func.count(CodeMaster.code_mst_id).label("cnt"))
        .where(CodeMaster.code_group_id.isnot(None))
        .group_by(CodeMaster.code_group_id)
        .order_by(CodeMaster.code_group_id)
    )
    return [{"code_group_id": r[0], "count": r[1]} for r in result.all()]


# ─── Create ───────────────────────────────────────────────────────────────────

@router.post("", status_code=201)
async def create_code(
    body: CodeMasterIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    obj = CodeMaster(
        **body.model_dump(),
        enter_user_id=_cu.user_id,
    )
    db.add(obj)
    await db.commit()
    await db.refresh(obj)
    return _row(obj)


# ─── Update ───────────────────────────────────────────────────────────────────

@router.put("/{code_mst_id}")
async def update_code(
    code_mst_id: int,
    body: CodeMasterIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    result = await db.execute(select(CodeMaster).where(CodeMaster.code_mst_id == code_mst_id))
    obj = result.scalar_one_or_none()
    if not obj:
        raise HTTPException(404, "Not found")
    for k, v in body.model_dump().items():
        setattr(obj, k, v)
    await db.commit()
    await db.refresh(obj)
    return _row(obj)


# ─── Delete ───────────────────────────────────────────────────────────────────

@router.delete("/{code_mst_id}", status_code=204)
async def delete_code(
    code_mst_id: int,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    result = await db.execute(select(CodeMaster).where(CodeMaster.code_mst_id == code_mst_id))
    obj = result.scalar_one_or_none()
    if not obj:
        raise HTTPException(404, "Not found")
    if obj.fix_flag == 'Y':
        raise HTTPException(400, "Cannot delete a fixed record (fix_flag = Y)")
    await db.delete(obj)
    await db.commit()


# ─── Public — fetch by group_id (used by forms) ───────────────────────────────

@router.get("/by-group/{group_id}")
async def codes_by_group(
    group_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    result = await db.execute(
        select(CodeMaster)
        .where(CodeMaster.code_group_id == group_id, CodeMaster.active_flag == 'Y')
        .order_by(CodeMaster.print_position, CodeMaster.identify_code)
    )
    return [_row(c) for c in result.scalars().all()]
