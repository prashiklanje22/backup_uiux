from __future__ import annotations
from typing import Optional
from sqlalchemy import Integer, String, Boolean, Text, DateTime, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base


class CfgNotificationEvent(Base):
    """Registry of named events that can trigger notifications."""
    __tablename__ = "cfg_notification_events"

    id:             Mapped[int]            = mapped_column(Integer, primary_key=True, autoincrement=True)
    code:           Mapped[str]            = mapped_column(String(100), unique=True, nullable=False)
    label:          Mapped[str]            = mapped_column(String(200), nullable=False)
    module_code:    Mapped[Optional[str]]  = mapped_column(String(50),  nullable=True)
    description:    Mapped[Optional[str]]  = mapped_column(Text,        nullable=True)
    payload_schema: Mapped[Optional[dict]] = mapped_column(JSONB,       nullable=True)
    is_active:      Mapped[bool]           = mapped_column(Boolean,     default=True)
    created_at:     Mapped[DateTime]       = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgNotificationRule(Base):
    """Admin-defined rules: event → channel → audience → template."""
    __tablename__ = "cfg_notification_rules"

    id:               Mapped[int]            = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_code:       Mapped[str]            = mapped_column(String(100), nullable=False)
    rule_name:        Mapped[str]            = mapped_column(String(200), nullable=False)
    channel:          Mapped[str]            = mapped_column(String(20),  nullable=False)  # IN_APP | EMAIL | WHATSAPP | SMS
    template_subject: Mapped[Optional[str]]  = mapped_column(String(500), nullable=True)
    template_body:    Mapped[str]            = mapped_column(Text,        nullable=False)
    audience_type:    Mapped[str]            = mapped_column(String(20),  nullable=False)  # ROLE | USER | DYNAMIC_FIELD
    audience_value:   Mapped[str]            = mapped_column(String(200), nullable=False)
    condition_expr:   Mapped[Optional[dict]] = mapped_column(JSONB,       nullable=True)
    is_active:        Mapped[bool]           = mapped_column(Boolean,     default=True)
    priority:         Mapped[int]            = mapped_column(Integer,     default=0)
    created_by:       Mapped[Optional[int]]  = mapped_column(Integer,     nullable=True)
    created_at:       Mapped[DateTime]       = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at:       Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), onupdate=func.now(), nullable=True)


class NotifOutbox(Base):
    """Single outbox for all notification channels. IN_APP served by GFP; others consumed by external system."""
    __tablename__ = "notif_outbox"

    id:             Mapped[int]            = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_code:     Mapped[Optional[str]]  = mapped_column(String(100), nullable=True)
    rule_id:        Mapped[Optional[int]]  = mapped_column(Integer,     nullable=True)
    channel:        Mapped[str]            = mapped_column(String(20),  nullable=False)   # IN_APP | EMAIL | WHATSAPP | SMS
    user_id:        Mapped[int]            = mapped_column(Integer,     nullable=False)
    recipient_ref:  Mapped[Optional[str]]  = mapped_column(String(500), nullable=True)   # email / phone for external channels
    title:          Mapped[str]            = mapped_column(String(500), nullable=False)
    body:           Mapped[str]            = mapped_column(Text,        nullable=False)
    notif_metadata: Mapped[Optional[dict]] = mapped_column("metadata",  JSONB, nullable=True)
    status:         Mapped[str]            = mapped_column(String(20),  default="PENDING")  # PENDING | DELIVERED | FAILED | READ
    failure_reason: Mapped[Optional[str]]  = mapped_column(Text,        nullable=True)
    delivered_at:   Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    read_at:        Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    tenant_id:      Mapped[Optional[int]]  = mapped_column(Integer,     nullable=True)
    created_at:     Mapped[DateTime]       = mapped_column(DateTime(timezone=True), server_default=func.now())
