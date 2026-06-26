from __future__ import annotations
from typing import Optional
from sqlalchemy import String, Integer, Text, DateTime, ForeignKey
from sqlalchemy.orm import mapped_column, Mapped
from sqlalchemy.sql import func
from app.models.base import Base


class GenWorkflowHistory(Base):
    """
    Generic workflow history for all code-generated form tables.
    Written by every workflow action endpoint in the generated routers.
    """
    __tablename__ = "gen_workflow_history"

    id:           Mapped[int]           = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code:   Mapped[str]           = mapped_column(String(50), nullable=False, index=True)
    record_id:    Mapped[int]           = mapped_column(Integer, nullable=False, index=True)
    action_code:  Mapped[str]           = mapped_column(String(30), nullable=False)
    action_label: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    from_status:  Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    to_status:    Mapped[str]           = mapped_column(String(30), nullable=False)
    action_by:    Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("app_users.id"), nullable=True)
    action_by_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    remarks:      Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    action_at:    Mapped[DateTime]      = mapped_column(DateTime(timezone=True), server_default=func.now())
