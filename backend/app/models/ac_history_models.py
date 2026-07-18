"""
Access-Control History — a dedicated audit trail for everything that happens
in the Access Control screen: roles created/updated/toggled, users assigned to
or removed from roles, form permissions granted/revoked, and user
lifecycle events (create/update/activate/deactivate/password-reset).

Kept in its own table (separate from the generic audit_log) so it can be
queried and retained independently.
"""
from __future__ import annotations
from typing import Optional
from datetime import datetime
from sqlalchemy import Integer, String, BigInteger, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from app.models.base import Base


class AccessControlHistory(Base):
    __tablename__ = "access_control_history"

    id:          Mapped[int]           = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    action:      Mapped[str]           = mapped_column(String(40), nullable=False, index=True)
    entity_type: Mapped[str]           = mapped_column(String(20), nullable=False, index=True)  # ROLE | USER | PERMISSION
    entity_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, index=True)  # role_code / login_id / form_code
    entity_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    target_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)              # secondary subject (affected user / role / form)
    target_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    details:     Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)                   # arbitrary — changed fields, granted/revoked perms
    performed_by_id:   Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    performed_by_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    ip_address:  Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    created_at:  Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
