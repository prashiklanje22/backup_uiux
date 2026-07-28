"""Document generation API — render config-driven templates to PDF/HTML."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.documents import renderer, service
from app.models.doc_template_models import CfgDocTemplate

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.get("/engine")
async def pdf_engine(user=Depends(get_current_user)):
    """Which PDF engine is active (for diagnostics)."""
    return {"engine": renderer.active_engine()}


@router.get("/templates")
async def list_templates(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    rows = (
        await db.execute(select(CfgDocTemplate).order_by(CfgDocTemplate.code))
    ).scalars().all()
    return [
        {
            "id": t.id, "code": t.code, "name": t.name, "doc_type": t.doc_type,
            "table_code": t.table_code, "output_format": t.output_format,
            "is_active": t.is_active,
        }
        for t in rows
    ]


@router.get("/{code}/render/{record_id}")
async def render(
    code: str,
    record_id: int,
    download: bool = Query(False, description="attachment vs inline"),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    try:
        filename, data, mime = await service.render_document(db, code, record_id)
    except service.DocError as e:
        raise HTTPException(status_code=404, detail=str(e))
    disposition = "attachment" if download else "inline"
    return Response(
        content=data,
        media_type=mime,
        headers={"Content-Disposition": f'{disposition}; filename="{filename}"'},
    )
