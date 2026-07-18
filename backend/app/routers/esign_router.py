"""
E-signing API — admin config (global + per-form) and user sign/verify actions.
"""
from __future__ import annotations
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core import esign as esign_core
from app.models.esign_models import CfgEsignConfig, RecordSignature, GLOBAL_SCOPE

router = APIRouter(prefix="/esign", tags=["E-Signing"])


class EsignConfigIn(BaseModel):
    scope_code: str = GLOBAL_SCOPE           # '__GLOBAL__' or a form table_code
    enabled: bool = False
    level: str = "L1"                        # L1 | L2 | L3
    provider: Optional[str] = None
    provider_config: Optional[dict] = None
    require_on_status: Optional[str] = None


def _cfg(row: CfgEsignConfig) -> dict:
    return {
        "scope_code": row.scope_code, "enabled": row.enabled, "level": row.level,
        "provider": row.provider, "provider_config": row.provider_config or {},
        "require_on_status": row.require_on_status,
    }


@router.get("/config")
async def list_config(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    """All e-sign config rows (global + per-form)."""
    rows = (await db.execute(select(CfgEsignConfig))).scalars().all()
    return [_cfg(r) for r in rows]


@router.get("/config/{scope_code}")
async def get_config(scope_code: str, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = (await db.execute(select(CfgEsignConfig).where(CfgEsignConfig.scope_code == scope_code))).scalar_one_or_none()
    return _cfg(row) if row else {"scope_code": scope_code, "enabled": False, "level": "L1",
                                  "provider": None, "provider_config": {}, "require_on_status": None}


@router.put("/config")
async def upsert_config(payload: EsignConfigIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    if payload.level not in ("L1", "L2", "L3"):
        raise HTTPException(400, "level must be L1, L2 or L3")
    row = (await db.execute(
        select(CfgEsignConfig).where(CfgEsignConfig.scope_code == payload.scope_code)
    )).scalar_one_or_none()
    if row:
        row.enabled = payload.enabled
        row.level = payload.level
        row.provider = payload.provider
        row.provider_config = payload.provider_config
        row.require_on_status = payload.require_on_status
    else:
        row = CfgEsignConfig(**payload.model_dump())
        db.add(row)
    await db.commit()
    await db.refresh(row)
    return _cfg(row)


@router.get("/status/{table_code}/{record_id}")
async def esign_status(table_code: str, record_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    """Effective config + current signature/verify status for a record."""
    cfg = await esign_core.resolve_config(db, table_code)
    verify = await esign_core.verify_record(db, table_code, record_id)
    return {"config": cfg, **verify}


@router.post("/sign/{table_code}/{record_id}")
async def sign(table_code: str, record_id: int, request: Request,
               db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    res = await esign_core.sign_record(db, table_code, record_id, user=user, request=request)
    if not res.get("ok"):
        raise HTTPException(400, res.get("error", "Signing failed"))
    return res


@router.get("/verify/{table_code}/{record_id}")
async def verify(table_code: str, record_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    return await esign_core.verify_record(db, table_code, record_id)
