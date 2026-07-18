"""
Digital signature / e-signing models.

Two levels of config resolution:
  • GLOBAL row  (scope_code = '__GLOBAL__')  — platform default
  • Per-form row (scope_code = <form table_code>) — overrides the global default

Signature levels:
  L1 — status + SHA-256 record hash (single signer, no PKI)
  L2 — multi-signer log + verify (tamper check via stored hash)
  L3 — external provider (Aadhaar eSign / DSC / DocuSign-style) via adapter
"""
from __future__ import annotations
from typing import Optional
from datetime import datetime
from sqlalchemy import String, Integer, Boolean, Text, DateTime, BigInteger, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from app.models.base import Base

GLOBAL_SCOPE = "__GLOBAL__"


class CfgEsignConfig(Base):
    """E-signing configuration — one GLOBAL row + optional per-form overrides."""
    __tablename__ = "cfg_esign_config"
    __table_args__ = (UniqueConstraint("scope_code", name="uq_esign_scope"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scope_code: Mapped[str] = mapped_column(String(100), nullable=False)   # '__GLOBAL__' or form table_code
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    level: Mapped[str] = mapped_column(String(4), default="L1")            # L1 | L2 | L3
    provider: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)   # L3 provider key
    provider_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)  # L3 provider settings
    require_on_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)  # e.g. sign required at APPROVED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class RecordSignature(Base):
    """One signature event on a form record."""
    __tablename__ = "record_signatures"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    record_id: Mapped[int] = mapped_column(BigInteger, nullable=False, index=True)
    signer_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    signer_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    signer_role: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    level: Mapped[str] = mapped_column(String(4), default="L1")
    status: Mapped[str] = mapped_column(String(20), default="SIGNED")     # SIGNED | FAILED | PENDING | REVOKED
    record_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)  # SHA-256 hex
    provider: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    provider_ref: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    signed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ip_address: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
