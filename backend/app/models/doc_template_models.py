from __future__ import annotations
from typing import Optional
from datetime import datetime
from sqlalchemy import Integer, String, Boolean, Text, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func
from app.models.base import Base


class CfgDocTemplate(Base):
    """Config-driven document template — the doc-generation analogue of the form generator.

    A template renders a record (from `table_code`'s physical table, or an explicit
    `data_sql`) through its Jinja2 `html_template`, then to PDF (or raw HTML).
    """
    __tablename__ = "cfg_doc_templates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    doc_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)   # SANCTION_ORDER | VOUCHER | PO | ...

    # Data source: either bind to a generated form's table_code (resolved to its physical
    # table), OR provide an explicit SELECT with a :record_id param (for joins/related data).
    table_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    data_sql: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    html_template: Mapped[str] = mapped_column(Text, nullable=False)             # Jinja2 HTML+CSS
    output_format: Mapped[str] = mapped_column(String(10), default="PDF")        # PDF | HTML
    page_size: Mapped[str] = mapped_column(String(10), default="A4")             # A4 | A3 | Letter
    orientation: Mapped[str] = mapped_column(String(10), default="portrait")     # portrait | landscape
    filename_pattern: Mapped[str] = mapped_column(String(200), default="{code}_{record_id}.pdf")

    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
