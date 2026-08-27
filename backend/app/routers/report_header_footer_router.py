import json
from fastapi import APIRouter, Depends
from app.core.database import get_db
from app.core.dependencies import get_current_user
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

router = APIRouter(prefix="/api/report-header-footer", tags=["report-header-footer"])

@router.get("")
async def list_templates(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    rows = (await db.execute(text(
        "SELECT id, name, config, is_primary FROM report_header_footer_template ORDER BY id"
    ))).mappings().all()
    return [dict(r) for r in rows]

@router.post("")
async def create_template(payload: dict, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    count = (await db.execute(text("SELECT count(*) FROM report_header_footer_template"))).scalar()
    is_primary = count == 0  # first template created becomes primary automatically
    row = (await db.execute(text(
        "INSERT INTO report_header_footer_template (name, config, is_primary) VALUES (:name, :config, :is_primary) RETURNING id"
    ), {"name": payload["name"], "config": json.dumps(payload["config"]), "is_primary": is_primary})).first()
    await db.commit()
    return {"id": row[0]}

@router.put("/{template_id}")
async def update_template(template_id: int, payload: dict, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    await db.execute(text(
        "UPDATE report_header_footer_template SET name = :name, config = :config WHERE id = :id"
    ), {"name": payload["name"], "config": json.dumps(payload["config"]), "id": template_id})
    await db.commit()
    return {"ok": True}

@router.delete("/{template_id}")
async def delete_template(template_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    await db.execute(text("DELETE FROM report_header_footer_template WHERE id = :id"), {"id": template_id})
    await db.commit()
    return {"ok": True}

@router.put("/{template_id}/set-primary")
async def set_primary(template_id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    await db.execute(text("UPDATE report_header_footer_template SET is_primary = FALSE"))
    await db.execute(text("UPDATE report_header_footer_template SET is_primary = TRUE WHERE id = :id"), {"id": template_id})
    await db.commit()
    return {"ok": True}