"""
Code Master — admin CRUD for reference / lookup data.

Data model:
  Parent record  : parent_flag='Y', code_group_id=1 (master group),
                   code_sub_group_id=N  ← the group_id where its children live.
  Value records  : parent_flag='N', code_group_id=N, parent_flag='N'.
  identify_code on values = parent's code_mst_id (back-reference).

Backward-compat: old parents with code_sub_group_id=NULL → children are in
  their own code_group_id (same as the parent record's code_group_id).
"""
from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, text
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
    entity:            Optional[str]   = None
    varchar_1:         Optional[str]   = None
    varchar_2:         Optional[str]   = None
    varchar_3:         Optional[str]   = None

class GroupIn(BaseModel):
    group_name: str
    entity: Optional[str] = None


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
        "entity":            c.entity,
        "varchar_1":         c.varchar_1,
        "varchar_2":         c.varchar_2,
        "varchar_3":         c.varchar_3,
    }


def _children_gid(p: CodeMaster) -> int:
    """Determine the code_group_id where this parent's children live."""
    return p.code_sub_group_id if p.code_sub_group_id else p.code_group_id


# ─── Groups — list ───────────────────────────────────────────────────────────

@router.get("/groups")
async def list_groups(
    entity: Optional[str]  = None,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    q = (
        select(CodeMaster)
        .where(CodeMaster.parent_flag == 'Y')
        .order_by(CodeMaster.code_group_id, CodeMaster.print_position, CodeMaster.code_mst_id)
    )
    if entity:
        q = q.where(CodeMaster.entity == entity)
    result = await db.execute(q)
    parents = result.scalars().all()

    out = []
    for p in parents:
        cgid = _children_gid(p)
        cnt  = await db.scalar(
            select(func.count(CodeMaster.code_mst_id))
            .where(
                CodeMaster.code_group_id == cgid,
                CodeMaster.parent_flag   != 'Y',
            )
        )
        out.append({
            "code_mst_id":       p.code_mst_id,
            "code_group_id":     p.code_group_id,
            "code_sub_group_id": p.code_sub_group_id,
            "children_group_id": cgid,
            "group_name":        p.code_desc,
            "entity":            p.entity,
            "count":             cnt or 0,
        })
    return out


# ─── Groups — create ─────────────────────────────────────────────────────────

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

    # The children will live in a new code_group_id = max + 1
    next_children_gid = (
        await db.scalar(
            select(func.coalesce(func.max(CodeMaster.code_group_id), 0))
        )
    ) + 1

    parent = CodeMaster(
        code_group_id=1,                      # master group holds all parents
        code_sub_group_id=next_children_gid,  # children live here
        parent_flag='Y',
        identify_code=0,
        active_flag='Y',
        fix_flag='Y',
        code_desc=body.group_name.strip(),
        entity=body.entity or None,
        enter_user_id=_cu.id,
    )
    db.add(parent)
    await db.commit()
    await db.refresh(parent)
    return {
        "code_mst_id":       parent.code_mst_id,
        "code_group_id":     1,
        "code_sub_group_id": next_children_gid,
        "children_group_id": next_children_gid,
        "group_name":        body.group_name.strip(),
        "entity":            parent.entity,
        "count":             0,
    }


# ─── Groups — rename / update ────────────────────────────────────────────────

@router.put("/groups/{code_mst_id}")
async def update_group(
    code_mst_id: int,
    body: GroupIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    """Rename a code group (updates the parent record's code_desc)."""
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    if not body.group_name.strip():
        raise HTTPException(400, "group_name is required")

    result = await db.execute(
        select(CodeMaster).where(
            CodeMaster.code_mst_id == code_mst_id,
            CodeMaster.parent_flag == 'Y',
        )
    )
    parent = result.scalar_one_or_none()
    if not parent:
        raise HTTPException(404, f"Code group {code_mst_id} not found")

    parent.code_desc = body.group_name.strip()
    if body.entity is not None:
        parent.entity = body.entity or None
    await db.commit()
    await db.refresh(parent)

    cgid = _children_gid(parent)
    cnt = await db.scalar(
        select(func.count(CodeMaster.code_mst_id)).where(
            CodeMaster.code_group_id == cgid,
            CodeMaster.parent_flag   != 'Y',
        )
    )
    return {
        "code_mst_id":       parent.code_mst_id,
        "code_group_id":     parent.code_group_id,
        "code_sub_group_id": parent.code_sub_group_id,
        "children_group_id": cgid,
        "group_name":        parent.code_desc,
        "entity":            parent.entity,
        "count":             cnt or 0,
    }


# ─── List codes (excludes parent/group records) ───────────────────────────────

@router.get("")
async def list_codes(
    code_group_id: Optional[int]  = None,
    active_flag:   Optional[str]  = None,
    entity:        Optional[str]  = None,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    q = (
        select(CodeMaster)
        .where(CodeMaster.parent_flag != 'Y')
        .order_by(CodeMaster.code_group_id, CodeMaster.print_position, CodeMaster.code_mst_id)
    )
    if code_group_id is not None:
        q = q.where(CodeMaster.code_group_id == code_group_id)
    if active_flag is not None:
        q = q.where(CodeMaster.active_flag == active_flag)
    if entity is not None:
        q = q.where(CodeMaster.entity == entity)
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
    obj = CodeMaster(**body.model_dump(), enter_user_id=_cu.id)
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


# ─── Import TSV ───────────────────────────────────────────────────────────────

class TsvImportIn(BaseModel):
    tsv_data: str
    entity: Optional[str] = None

@router.post("/import-tsv")
async def import_tsv(
    body: TsvImportIn,
    db:   AsyncSession = Depends(get_db),
    _cu:  AuthUser     = Depends(get_current_user),
):
    if not _cu.is_superuser:
        raise HTTPException(403, "Superuser only")
    lines = [l for l in body.tsv_data.splitlines() if l.strip()]
    inserted = skipped = 0
    errors: list[str] = []
    for lineno, line in enumerate(lines, 1):
        cols = line.split('\t')
        if len(cols) < 10:
            errors.append(f"Line {lineno}: too few columns ({len(cols)})")
            skipped += 1
            continue
        try:
            raw_id = cols[0].strip()
            if not raw_id:
                skipped += 1
                continue
            code_mst_id       = int(raw_id)
            code_group_id     = int(cols[1].strip()) if cols[1].strip() else None
            code_sub_group_id = int(cols[2].strip()) if cols[2].strip() else None
            code_desc         = (cols[3].strip() or '')[:200]
            code_desc_ol      = cols[4].strip() if len(cols) > 4 else ''
            print_position    = float(cols[7].strip()) if len(cols) > 7 and cols[7].strip() else 0.0
            active_flag       = (cols[8].strip() or 'Y') if len(cols) > 8 else 'Y'
            parent_flag       = (cols[9].strip() or 'N') if len(cols) > 9 else 'N'
            if not code_desc:
                skipped += 1
                continue
            await db.execute(text("""
                INSERT INTO code_master
                  (code_mst_id, code_group_id, code_sub_group_id,
                   code_desc, code_desc_ol, print_position,
                   active_flag, parent_flag, identify_code, fix_flag, entity)
                VALUES
                  (:id, :gid, :sgid, :desc, :ol, :pp, :af, :pf, 0, 'Y', :entity)
                ON CONFLICT (code_mst_id) DO NOTHING
            """), {
                'id':     code_mst_id,
                'gid':    code_group_id,
                'sgid':   code_sub_group_id,
                'desc':   code_desc,
                'ol':     code_desc_ol or None,
                'pp':     print_position,
                'af':     active_flag,
                'pf':     parent_flag,
                'entity': body.entity or None,
            })
            inserted += 1
        except Exception as exc:
            errors.append(f"Line {lineno}: {exc}")
            skipped += 1

    # Reset sequence so next autoincrement doesn't collide with imported IDs
    await db.execute(text("""
        SELECT setval(
            pg_get_serial_sequence('code_master', 'code_mst_id'),
            COALESCE((SELECT MAX(code_mst_id) FROM code_master), 1)
        )
    """))
    await db.commit()
    return {"inserted": inserted, "skipped": skipped, "errors": errors[:20]}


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


# ─── Resolve a single code_mst_id → display name (used by list-page cells) ──

@router.get("/resolve/{code_mst_id}")
async def resolve_code(
    code_mst_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    result = await db.execute(select(CodeMaster).where(CodeMaster.code_mst_id == code_mst_id))
    c = result.scalars().first()
    if not c:
        return {"id": code_mst_id, "display": str(code_mst_id)}
    display = f"{c.code_desc} ({c.display_code})" if c.display_code else c.code_desc
    return {"id": code_mst_id, "display": display}


# ─── Public — fetch by group_id (used by forms for dropdowns) ────────────────

@router.get("/by-group/{group_id}")
async def codes_by_group(
    group_id: int,
    db:  AsyncSession = Depends(get_db),
    _cu: AuthUser     = Depends(get_current_user),
):
    from sqlalchemy import or_, null
    q = (
        select(CodeMaster)
        .where(
            CodeMaster.code_group_id == group_id,
            CodeMaster.active_flag   == 'Y',
            CodeMaster.parent_flag   != 'Y',
        )
        .order_by(CodeMaster.print_position, CodeMaster.identify_code)
    )
    # Non-SUPER users only see universal rows (entity IS NULL) + their own entity rows
    if _cu.entity_id is not None and not _cu.is_superuser:
        q = q.where(
            or_(CodeMaster.entity == None, CodeMaster.entity == str(_cu.entity_id))
        )
    result = await db.execute(q)
    return [_row(c) for c in result.scalars().all()]
