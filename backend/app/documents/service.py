"""
Document service — resolve a template + record, render, and (optionally) persist.

Data source resolution:
  - template.data_sql  -> run it with a :record_id param (use for joins / related data)
  - template.table_code -> resolve to the physical table via cfg_gen_tables and
                            SELECT * FROM <table> WHERE id = :record_id
"""
from __future__ import annotations

import datetime as _dt
from typing import Optional

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.documents import renderer
from app.models.config_models import CfgGenTable
from app.models.doc_template_models import CfgDocTemplate


class DocError(ValueError):
    """Raised for missing template / record — mapped to 404 at the router."""


async def get_template(db: AsyncSession, code: str) -> CfgDocTemplate:
    tmpl = (
        await db.execute(select(CfgDocTemplate).where(CfgDocTemplate.code == code))
    ).scalar_one_or_none()
    if not tmpl or not tmpl.is_active:
        raise DocError(f"Document template '{code}' not found or inactive")
    return tmpl


async def _physical_table(db: AsyncSession, table_code: str) -> str:
    """Resolve a form's physical DB table, matching the generator's db_table_name rule:
    TABLE-source forms use source_tables[0]; standard forms use form_<table_code>."""
    row = (
        await db.execute(
            select(CfgGenTable.source_type, CfgGenTable.source_tables).where(
                CfgGenTable.table_code == table_code
            )
        )
    ).first()
    if not row:
        return table_code
    source_type, source_tables = row
    if source_type == "TABLE" and source_tables:
        return source_tables[0]
    return f"form_{table_code}"


async def fetch_record(db: AsyncSession, tmpl: CfgDocTemplate, record_id: int) -> dict:
    if tmpl.data_sql:
        row = (
            await db.execute(text(tmpl.data_sql), {"record_id": record_id})
        ).mappings().first()
    elif tmpl.table_code:
        tbl = await _physical_table(db, tmpl.table_code)
        row = (
            await db.execute(
                text(f"SELECT * FROM {tbl} WHERE id = :record_id"), {"record_id": record_id}
            )
        ).mappings().first()
    else:
        raise DocError(f"Template '{tmpl.code}' has neither table_code nor data_sql")

    if not row:
        raise DocError(f"Record {record_id} not found for template '{tmpl.code}'")
    return dict(row)


async def render_document(db: AsyncSession, code: str, record_id: int) -> tuple[str, bytes, str]:
    """Return (filename, bytes, mime_type)."""
    tmpl = await get_template(db, code)
    record = await fetch_record(db, tmpl, record_id)

    context = {
        "record": record,
        "template": {"code": tmpl.code, "name": tmpl.name, "doc_type": tmpl.doc_type},
        "now": _dt.datetime.now(),
        "record_id": record_id,
    }
    html = renderer.render_html(tmpl.html_template, context)

    if (tmpl.output_format or "PDF").upper() == "HTML":
        fname = tmpl.filename_pattern.format(code=tmpl.code, record_id=record_id)
        if not fname.lower().endswith(".html"):
            fname = f"{tmpl.code}_{record_id}.html"
        return fname, html.encode("utf-8"), "text/html"

    pdf = renderer.html_to_pdf(html, tmpl.page_size, tmpl.orientation)
    fname = tmpl.filename_pattern.format(code=tmpl.code, record_id=record_id)
    if not fname.lower().endswith(".pdf"):
        fname = f"{tmpl.code}_{record_id}.pdf"
    return fname, pdf, "application/pdf"


_SAMPLE_HTML = """
<h2 style="margin:0 0 4px 0">{{ template.name }}</h2>
<div style="color:#666;font-size:11px;margin-bottom:10px">
  {{ template.doc_type or '' }} &middot; Record #{{ record_id }}
  &middot; Generated {{ now.strftime('%d-%b-%Y %H:%M') }}
</div>
<table width="100%" border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:12px">
  {% for k, v in record.items() %}
  <tr>
    <td style="background:#f4f4f4;width:35%"><b>{{ k }}</b></td>
    <td>{{ v if v is not none else '' }}</td>
  </tr>
  {% endfor %}
</table>
"""


async def ensure_sample_template(db: AsyncSession) -> None:
    """Seed one demo template if the table is empty (feature discoverability)."""
    existing = (await db.execute(select(CfgDocTemplate.id).limit(1))).first()
    if existing:
        return
    db.add(CfgDocTemplate(
        code="budget_allocation_sheet",
        name="Budget Allocation Sheet",
        doc_type="RECORD_SHEET",
        table_code="budget_allocation",
        html_template=_SAMPLE_HTML,
        output_format="PDF",
        filename_pattern="budget_allocation_{record_id}.pdf",
    ))
    await db.commit()
