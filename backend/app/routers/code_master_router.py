"""
Code Master — admin CRUD for reference / lookup data.

Group convention: each group has a header record with identify_code=0, parent_flag='Y'.
Its code_desc holds the group name. It is excluded from the codes list.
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

_IS_HEADER = (CodeMaster.identify_code == 0) & (CodeMaster.parent_flag == 'Y')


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

class GroupIn(BaseModel):
    group_name: str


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


# ─── Groups — list with name + count ─────────────────────────────────────────

@router.get("/groups")
async def list_groups(
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    # Fetch header records (group name)
    hdr_res = await db.execute(
        select(CodeMaster.code_group_id, CodeMaster.code_desc)
        .where(_IS_HEADER, CodeMaster.code_group_id.isnot(None))
    )
    name_map = {r[0]: r[1] for r in hdr_res.all()}

    # Count non-header codes per group
    cnt_res = await db.execute(
        select(CodeMaster.code_group_id, func.count(CodeMaster.code_mst_id).label("cnt"))
        .where(CodeMaster.code_group_id.isnot(None), ~_IS_HEADER)
        .group_by(CodeMaster.code_group_id)
    )
    count_map = {r[0]: r[1] for r in cnt_res.all()}

    # Merge: all group IDs that appear in either header or codes
    all_ids = sorted(set(name_map) | set(count_map))
    return [
        {
            "code_group_id": gid,
            "group_name":    name_map.get(gid, f"Group {gid}"),
            "count":         count_map.get(gid, 0),
        }
        for gid in all_ids
    ]


# ─── Groups — create (auto-increments group ID) ───────────────────────────────

@router.post("/groups", status_code=201)
async def create_group(
    body: GroupIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    if not body.group_name.strip():
        raise HTTPException(400, "group_name is required")

    # Auto-increment group ID
    max_res = await db.execute(
        select(func.coalesce(func.max(CodeMaster.code_group_id), 0))
    )
    next_id = max_res.scalar() + 1

    header = CodeMaster(
        code_group_id=next_id,
        identify_code=0,
        parent_flag='Y',
        fix_flag='Y',
        active_flag='Y',
        code_desc=body.group_name.strip(),
        enter_user_id=_cu.user_id,
    )
    db.add(header)
    await db.commit()
    return {"code_group_id": next_id, "group_name": body.group_name.strip(), "count": 0}


# ─── List codes (excludes group header records) ───────────────────────────────

@router.get("")
async def list_codes(
    code_group_id: Optional[int]  = None,
    active_flag:   Optional[str]  = None,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    q = (
        select(CodeMaster)
        .where(~_IS_HEADER)
        .order_by(CodeMaster.code_group_id, CodeMaster.print_position, CodeMaster.code_mst_id)
    )
    if code_group_id is not None:
        q = q.where(CodeMaster.code_group_id == code_group_id)
    if active_flag is not None:
        q = q.where(CodeMaster.active_flag == active_flag)
    result = await db.execute(q)
    return [_row(c) for c in result.scalars().all()]


# ─── Create code ──────────────────────────────────────────────────────────────

@router.post("", status_code=201)
async def create_code(
    body: CodeMasterIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    obj = CodeMaster(**body.model_dump(), enter_user_id=_cu.user_id)
    db.add(obj)
    await db.commit()
    await db.refresh(obj)
    return _row(obj)


# ─── Update code ──────────────────────────────────────────────────────────────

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


# ─── Delete code ──────────────────────────────────────────────────────────────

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
        .where(
            CodeMaster.code_group_id == group_id,
            CodeMaster.active_flag == 'Y',
            ~_IS_HEADER,
        )
        .order_by(CodeMaster.print_position, CodeMaster.identify_code)
    )
    return [_row(c) for c in result.scalars().all()]
