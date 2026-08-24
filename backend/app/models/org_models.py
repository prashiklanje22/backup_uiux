from __future__ import annotations
from typing import Optional
from sqlalchemy import String, Integer, Boolean, Text, DateTime, ForeignKey, Date, Numeric, BigInteger, SmallInteger, UniqueConstraint
from sqlalchemy.orm import mapped_column, Mapped, relationship
from sqlalchemy.sql import func
from app.models.base import Base


class TenantMaster(Base):
    __tablename__ = "tenant_master"

    tenant_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    tenant_code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    tenant_name: Mapped[str] = mapped_column(String(200), nullable=False)
    tenant_status: Mapped[str] = mapped_column(String(20), default="ACTIVE")
    subscription_plan: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class EntityMaster(Base):
    __tablename__ = "entity_master"
    __table_args__ = (UniqueConstraint("tenant_id", "entity_code", name="uq_entity_tenant_code"),)

    entity_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("tenant_master.tenant_id"), nullable=False)
    entity_code: Mapped[str] = mapped_column(String(30), nullable=False)
    entity_name: Mapped[str] = mapped_column(String(250), nullable=False)
    legal_name: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    short_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    entity_type: Mapped[str] = mapped_column(String(30), default="COMPANY")
    pan_no: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    gstin: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    phone_no: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    email_id: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    addr_line1: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    city_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    state_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pin_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    fiscal_year_start_month: Mapped[int] = mapped_column(SmallInteger, default=4)
    timezone_name: Mapped[str] = mapped_column(String(100), default="Asia/Kolkata")
    is_head_entity: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class BranchMaster(Base):
    __tablename__ = "branch_master"
    __table_args__ = (UniqueConstraint("tenant_id", "entity_id", "branch_code", name="uq_branch_tenant_entity_code"),)

    branch_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("tenant_master.tenant_id"), nullable=False)
    entity_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("entity_master.entity_id"), nullable=False)
    branch_code: Mapped[str] = mapped_column(String(30), nullable=False)
    branch_name: Mapped[str] = mapped_column(String(250), nullable=False)
    branch_short_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    branch_type: Mapped[str] = mapped_column(String(30), default="BRANCH")
    parent_branch_id: Mapped[Optional[int]] = mapped_column(BigInteger, ForeignKey("branch_master.branch_id"), nullable=True)
    is_head_office: Mapped[bool] = mapped_column(Boolean, default=False)
    phone_no: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    email_id: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    addr_line1: Mapped[Optional[str]] = mapped_column(String(250), nullable=True)
    city_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    state_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pin_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    manager_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dept_code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    dept_name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    parent_department_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("departments.id"), nullable=True)
    head_office_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("offices.id"), nullable=True)
    accounting_entity_flag: Mapped[bool] = mapped_column(Boolean, default=False)
    workflow_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Office(Base):
    __tablename__ = "offices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    office_code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    office_name: Mapped[str] = mapped_column(String(150), nullable=False)
    office_type: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    parent_office_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("offices.id"), nullable=True)
    department_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("departments.id"), nullable=True)
    ddo_code: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    treasury_unit: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    district: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pin_code: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FinancialYear(Base):
    __tablename__ = "financial_years"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    year_code: Mapped[str] = mapped_column(String(10), unique=True, nullable=False)
    year_name: Mapped[str] = mapped_column(String(50), nullable=False)
    start_date: Mapped[Date] = mapped_column(Date, nullable=False)
    end_date: Mapped[Date] = mapped_column(Date, nullable=False)
    is_current: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="OPEN")
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BudgetHead(Base):
    __tablename__ = "budget_heads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    head_code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    head_name: Mapped[str] = mapped_column(String(200), nullable=False)
    head_type: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    parent_head_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("budget_heads.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# AccountHead / ProgramCategory moved to custom masters
# (master_account_heads, master_program_categories) — see custom_master_router.


class Country(Base):
    __tablename__ = "countries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    country_code: Mapped[str] = mapped_column(String(3), unique=True, nullable=False)
    country_name: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class State(Base):
    __tablename__ = "states"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    state_code: Mapped[str] = mapped_column(String(10), unique=True, nullable=False)
    state_name: Mapped[str] = mapped_column(String(100), nullable=False)
    country_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("countries.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class City(Base):
    __tablename__ = "cities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    city_name: Mapped[str] = mapped_column(String(100), nullable=False)
    city_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    state_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("states.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DocSeries(Base):
    __tablename__ = "doc_series"

    id:                   Mapped[int]            = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    tenant_id:            Mapped[Optional[int]]   = mapped_column(BigInteger, ForeignKey("tenant_master.tenant_id"), nullable=True)
    series_name:          Mapped[Optional[str]]   = mapped_column(String(100), nullable=True)
    trans_type_code:      Mapped[Optional[str]]   = mapped_column(String(20),  nullable=True)
    form_code:            Mapped[Optional[str]]   = mapped_column(String(50),  nullable=True)
    prefix:               Mapped[str]             = mapped_column(String(20),  nullable=False)
    separator:            Mapped[str]             = mapped_column(String(5),   nullable=False, default='/')
    zero_padding:         Mapped[int]             = mapped_column(Integer,     nullable=False, default=5)
    start_from:           Mapped[int]             = mapped_column(Integer,     nullable=False, default=1)
    reset_period:         Mapped[str]             = mapped_column(String(20),  nullable=False)
    fy_start_month:       Mapped[int]             = mapped_column(Integer,     nullable=False, default=4)
    reset_day:            Mapped[int]             = mapped_column(Integer,     nullable=False, default=1)   # day-of-month the MONTHLY bucket rolls over
    include_period_in_no: Mapped[bool]            = mapped_column(Boolean,     nullable=False, default=True)
    period_format:        Mapped[str]             = mapped_column(String(20),  nullable=False, default='YYYY-MM')
    custom_field_code:    Mapped[Optional[str]]   = mapped_column(String(50),  nullable=True)   # payload field whose value is embedded in the number
    custom_field_position:Mapped[Optional[str]]   = mapped_column(String(20),  nullable=True)   # AFTER_PREFIX | AFTER_PERIOD
    custom_field_ref_column: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)   # for a reference custom field: which column of the referenced table to use (e.g. office_code)
    scope_level:          Mapped[str]             = mapped_column(String(20),  nullable=False, default='TENANT')
    scope_entity_id:      Mapped[Optional[int]]   = mapped_column(BigInteger,  nullable=True)
    scope_branch_id:      Mapped[Optional[int]]   = mapped_column(BigInteger,  nullable=True)
    target_column:        Mapped[Optional[str]]   = mapped_column(String(50),  nullable=True)
    # Numbering strategy: SEQUENCE (PG sequence, default, existing) | MAX_PLUS_ONE
    # (read MAX of target_column from the form's physical table, add 1, race-safe
    # via pg_advisory_xact_lock keyed by series+bucket)
    series_mode:          Mapped[str]             = mapped_column(String(20),  nullable=False, default='SEQUENCE', server_default='SEQUENCE')
    is_locked:            Mapped[bool]            = mapped_column(Boolean,     nullable=False, default=False)
    is_active:            Mapped[bool]            = mapped_column(Boolean,     nullable=False, default=True)
    # Deactivation model: ACTIVE (generates) | WINDING_DOWN (soft — generates until the
    # captured period closes, then auto-flips to INACTIVE) | INACTIVE (hard — stops now).
    # is_active is kept as a derived mirror (True unless INACTIVE) for backward-compat queries.
    series_status:        Mapped[str]             = mapped_column(String(20),  nullable=False, default='ACTIVE', server_default='ACTIVE')
    wind_down_period_key: Mapped[Optional[str]]   = mapped_column(String(80),  nullable=True)   # period key captured when soft-deactivated
    created_at:           Mapped[DateTime]        = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at:           Mapped[DateTime]        = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class DocSeriesCounter(Base):
    __tablename__ = "doc_series_counter"
    __table_args__ = (UniqueConstraint("series_id", "period_key", name="uq_doc_series_counter"),)

    id:           Mapped[int]          = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    series_id:    Mapped[int]          = mapped_column(BigInteger, ForeignKey("doc_series.id", ondelete="CASCADE"), nullable=False)
    period_key:   Mapped[str]          = mapped_column(String(80), nullable=False)   # "2025-06" / "2025-26" / "ALL" / "2025_06__MUM" (per-value bucket)
    seq_name:     Mapped[str]          = mapped_column(String(100), nullable=False)  # PG sequence name
    reset_at:     Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reset_reason: Mapped[Optional[str]]      = mapped_column(String(500), nullable=True)
    created_at:   Mapped[DateTime]     = mapped_column(DateTime(timezone=True), server_default=func.now())


class TCode(Base):
    __tablename__ = "t_code"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    tenant_id: Mapped[Optional[int]] = mapped_column(BigInteger, ForeignKey("tenant_master.tenant_id"), nullable=True)
    entity_id: Mapped[Optional[int]] = mapped_column(BigInteger, ForeignKey("entity_master.entity_id"), nullable=True)
    trans_type_code: Mapped[str] = mapped_column(String(10), nullable=False)
    trans_type_name: Mapped[str] = mapped_column(String(100), nullable=False)
    trans_nature: Mapped[str] = mapped_column(String(20), nullable=False)
    module_name: Mapped[str] = mapped_column(String(30), nullable=False)
    inventory_effect: Mapped[str] = mapped_column(String(20), nullable=False, default="NONE")
    accounting_effect: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    document_flow_stage: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    source_party_type: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    requires_approval: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    requires_reference: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
