from __future__ import annotations
from typing import Optional
from datetime import datetime
from sqlalchemy import Integer, String, Boolean, Text, BigInteger, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from app.models.base import Base


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    record_id: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(30), nullable=False)  # CREATE UPDATE DELETE STAGE_CHANGE DOC_UPLOAD DOC_VERIFY
    changed_by_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    changed_by_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    changed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    stage_from: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    stage_to: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    changes: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class CfgAuditConfig(Base):
    __tablename__ = "cfg_audit_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    # LOW = lifecycle only | MID = + field diffs | FORENSIC = + docs, IP, full snapshot
    audit_level: Mapped[str] = mapped_column(String(20), default='MID', server_default='MID')
    capture_field_changes: Mapped[bool] = mapped_column(Boolean, default=True)
    capture_stage_changes: Mapped[bool] = mapped_column(Boolean, default=True)
    capture_doc_events: Mapped[bool] = mapped_column(Boolean, default=True)
    retention_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # NULL = forever
    created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
