from __future__ import annotations
from typing import Optional
from datetime import datetime
from sqlalchemy import Integer, String, Boolean, Float, Text, ForeignKey, BigInteger, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from app.models.base import Base


class CfgDocChecklist(Base):
    __tablename__ = "cfg_doc_checklist"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    checklist_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    document_name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    table_code: Mapped[str] = mapped_column(String(100), nullable=False)
    applicable_stage: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, default=True)
    allowed_types: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)
    max_size_mb: Mapped[float] = mapped_column(Float, default=10.0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    group_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    group_policy: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)  # ALL | ANY_ONE
    created_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class DocUpload(Base):
    __tablename__ = "doc_uploads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(100), nullable=False)
    record_id: Mapped[int] = mapped_column(Integer, nullable=False)
    checklist_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("cfg_doc_checklist.id", ondelete="SET NULL"), nullable=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    file_type: Mapped[str] = mapped_column(String(20), nullable=False)
    file_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    uploaded_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    uploaded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now())
    verification_status: Mapped[str] = mapped_column(String(20), default="PENDING")
    verified_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    verification_remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Phase 2 — application + compression columns (added via ALTER TABLE migration)
    application_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    doc_type_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    stage_code: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    original_size_bytes: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    stored_size_bytes: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    compression_applied: Mapped[bool] = mapped_column(Boolean, default=False)
    is_encrypted: Mapped[bool] = mapped_column(Boolean, default=False)  # file bytes stored encrypted
