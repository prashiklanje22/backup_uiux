"""
Server-side Excel/CSV export — full dataset for a generated form.

Client-side SheetJS handles "export what's on screen"; this endpoint exports the
*entire* table (optionally filtered by status), which the browser can't do because
it only holds the current page.

    GET /api/forms/{table_code}/export?format=xlsx|csv&status=APPROVED
"""
from __future__ import annotations

import csv
import datetime as _dt
import io

# This is add for downloading file

from app.services.report_export import (
    generate_pdf,
    generate_docx,
    generate_excel,
)

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenTable

router = APIRouter(prefix="/api/forms", tags=["export"])


async def _physical_table(db: AsyncSession, table_code: str) -> str | None:
    row = (
        await db.execute(
            select(CfgGenTable.source_type, CfgGenTable.source_tables).where(
                CfgGenTable.table_code == table_code
            )
        )
    ).first()
    if not row:
        return None
    source_type, source_tables = row
    if source_type == "TABLE" and source_tables:
        return source_tables[0]
    return f"form_{table_code}"


async def _table_columns(db: AsyncSession, table: str) -> list[str]:
    rows = (
        await db.execute(
            text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = :t ORDER BY ordinal_position"
            ),
            {"t": table},
        )
    ).scalars().all()
    return list(rows)


async def _fetch_rows(db: AsyncSession, table_code: str, status: str | None) -> tuple[list[str], list[dict]]:
    tbl = await _physical_table(db, table_code)
    if not tbl:
        raise HTTPException(status_code=404, detail=f"Form '{table_code}' not found")
    cols = await _table_columns(db, tbl)
    if not cols:
        raise HTTPException(status_code=404, detail=f"Table for '{table_code}' has no columns")

    params: dict = {}
    sql = f"SELECT * FROM {tbl}"
    if status and "status" in cols:
        sql += " WHERE status = :status"
        params["status"] = status
    order = "id" if "id" in cols else cols[0]
    sql += f" ORDER BY {order}"

    rows = (await db.execute(text(sql), params)).mappings().all()
    return cols, [dict(r) for r in rows]


def _cell(v):
    if v is None:
        return ""
    if isinstance(v, (dict, list)):
        import json
        return json.dumps(v, default=str)
    # openpyxl rejects tz-aware datetimes/times — make them naive
    if isinstance(v, (_dt.datetime, _dt.time)) and getattr(v, "tzinfo", None) is not None:
        return v.replace(tzinfo=None)
    return v


@router.get("/{table_code}/export")
async def export_records(
    table_code: str,
    format: str = Query("xlsx", pattern="^(xlsx|csv)$"),
    status: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    cols, rows = await _fetch_rows(db, table_code, status)
    stamp = _dt.datetime.now().strftime("%Y%m%d_%H%M")
    base = f"{table_code}_{stamp}"

    if format == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(cols)
        for r in rows:
            w.writerow([_cell(r.get(c)) for c in cols])
        data = buf.getvalue().encode("utf-8-sig")  # BOM so Excel opens UTF-8 correctly
        return StreamingResponse(
            io.BytesIO(data),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{base}.csv"'},
        )

    # xlsx via openpyxl (in-memory workbook — avoids write-only temp-file locks on Windows)
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = table_code[:31]
    ws.append(cols)
    for r in rows:
        ws.append([_cell(r.get(c)) for c in cols])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{base}.xlsx"'},
    )
