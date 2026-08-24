from __future__ import annotations
from typing import Optional
from sqlalchemy import String, Integer, BigInteger, Boolean, Text, DateTime, ForeignKey, JSON, Float, Numeric
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import mapped_column, Mapped
from sqlalchemy.sql import func
from app.models.base import Base


# ─── Generator Metadata ───────────────────────────────────────────────────────

class CfgGenTable(Base):
    """Defines a form/table to be generated."""
    __tablename__ = "cfg_gen_tables"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    table_name: Mapped[str] = mapped_column(String(150), nullable=False)
    module_code: Mapped[str] = mapped_column(String(50), nullable=False)
    display_name: Mapped[str] = mapped_column(String(150), nullable=False)
    icon: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    workflow_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    number_prefix: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    active_stages: Mapped[Optional[str]] = mapped_column(String(150), nullable=True, default='MAKER,APPROVER')
    form_type: Mapped[str] = mapped_column(String(20), default='SINGLE')             # SINGLE | HEAD_LINES | WIZARD | TABBED | SHUTTLE | VARIANT | FILTER_GRID
    # Business role of the form — drives sidebar grouping (Masters/Transactions/Reports)
    # and enforces naming conventions (MASTER kind → underlying table must start with 'master_')
    form_kind: Mapped[str] = mapped_column(String(20), nullable=False, default='TRANSACTION', server_default='TRANSACTION')
    # Gate for the Document Requirements checklist panel on the form. Default TRUE keeps
    # transactions working unchanged; MASTER forms typically don't attach documents,
    # so the Form Designer pre-unticks this for new MASTER kinds.
    show_document_panel: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default='true')
    lines_table_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # for HEAD_LINES
    link_columns: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)           # for HEAD_LINES — head column codes copied onto each line row
    batch_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)           # for BATCH_GRID — {head_fields, line_fields, matrix_dim_1, matrix_dim_2, line_approval_mode}
    # RELATION form type — hierarchy of 1..5 levels mapped onto a source table's FK columns.
    # Shape: {levels:[{key,label,source_ref,display,cascade,multi}], cascade:bool}
    # Physical table is NOT auto-generated; RELATION uses source_type=TABLE and admin
    # creates the table via DB Designer first.
    relation_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    # Add-line UX for line-having form types (BATCH_GRID + HEAD_LINES child collections).
    # MODAL  = click Add Line → opens dialog (current behaviour, more validation-friendly)
    # INLINE = click Add Line → appends an empty editable row to the grid, saves on Enter/blur
    line_entry_mode: Mapped[str] = mapped_column(String(10), default='MODAL', nullable=True)
    child_collections: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)      # for HEAD_LINES — N child collections [{code,table,link_column,render,label,sub_tables[],is_document_collection}]; null falls back to single lines_table_code
    base_table_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)   # for VARIANT — shares this table's DB schema
    fixed_filters: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)          # for VARIANT — e.g. {"transaction_type": "RECEIPT"}
    is_generated: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_backend_only: Mapped[bool] = mapped_column(Boolean, default=False)
    save_button_position: Mapped[str] = mapped_column(String(20), server_default='BOTTOM', default='BOTTOM')
    is_transaction: Mapped[bool] = mapped_column(Boolean, default=False)
    # ── UI Theme (baked in at generation time) ────────────────────────────────
    primary_color:     Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)
    section_style:     Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)
    form_columns:      Mapped[Optional[int]]  = mapped_column(Integer,     nullable=True)
    form_width:        Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)
    save_button_label: Mapped[Optional[str]]  = mapped_column(String(50),  nullable=True)
    header_style:      Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)  # gradient|solid|minimal|none
    input_style:       Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)  # outlined|filled|rounded
    label_position:    Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)  # top|left
    section_config:    Mapped[Optional[dict]] = mapped_column(JSONB,       nullable=True)  # {sectionName:{icon,collapsible,description}}
    list_row_density:  Mapped[Optional[str]]  = mapped_column(String(20),  nullable=True)  # compact|normal|comfortable
    # ── Phase 3 & 4 ──────────────────────────────────────────────────────────
    list_columns_order: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)  # ordered list of col codes for list page; null = use show_in_list
    section_order:      Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)  # explicit section ordering; null = natural (first-field) order
    save_btn_variant:   Mapped[Optional[str]]  = mapped_column(String(20), nullable=True)   # primary|success|warning|outline
    new_record_label:   Mapped[Optional[str]]  = mapped_column(String(100), nullable=True)  # custom "New" button label in list page
    # ── Phase 5 ──────────────────────────────────────────────────────────────
    header_color_2:     Mapped[Optional[str]]  = mapped_column(String(20), nullable=True)   # second gradient color
    border_radius:      Mapped[Optional[str]]  = mapped_column(String(20), nullable=True)   # sharp|rounded|pill
    list_zebra:         Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)      # alternating row stripes
    list_show_ref:      Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)      # show Reference column in list
    list_show_status:   Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)      # show Status column in list
    list_show_date:     Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)      # show Date column in list
    list_wrap:          Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)      # form-level default: wrap long cell text in list
    list_page_size:     Mapped[Optional[int]]  = mapped_column(Integer,  nullable=True)     # rows per page (null = 100)
    list_show_sr_no:    Mapped[Optional[bool]] = mapped_column(Boolean,  nullable=True)     # show Sr No column in list
    list_show_export:   Mapped[Optional[bool]] = mapped_column(Boolean,  nullable=True)     # show Excel/CSV export button in list (default off)
    # ── FILTER_GRID layout config ─────────────────────────────────────────────
    grid_query_mode:  Mapped[Optional[str]]  = mapped_column(String(20), nullable=True)   # STRUCTURED | RAW_SQL
    grid_raw_sql:     Mapped[Optional[str]]  = mapped_column(Text,       nullable=True)   # SELECT with :named params (RAW_SQL mode)
    grid_empty_state: Mapped[Optional[str]]  = mapped_column(String(20), nullable=True)   # SHOW_ALL | BLANK | PROMPT
    grid_apply_mode:  Mapped[Optional[str]]  = mapped_column(String(20), nullable=True)   # LIVE | BUTTON
    grid_add_visible: Mapped[Optional[bool]] = mapped_column(Boolean,    nullable=True)   # Add button always visible (default true)
    grid_page_size:   Mapped[Optional[int]]  = mapped_column(Integer,    nullable=True)   # rows per page (default 25)
    # ── FILTER_GRID: linked-grid (Add writes to a table, seeded from filters) ──
    grid_insert_mode:   Mapped[Optional[str]] = mapped_column(String(12),  nullable=True)  # SELF | TARGET (default SELF)
    grid_insert_target: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # target table_code when mode=TARGET
    grid_add_position:  Mapped[Optional[str]] = mapped_column(String(16),  nullable=True)  # HEADER|FILTER_RIGHT|FILTER_LEFT|ABOVE_TABLE (default HEADER)
    # ── FILTER_GRID: Search/Clear button config ───────────────────────────────
    grid_search_label:    Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # default "Search"
    grid_clear_label:     Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # default "Clear"; empty = hide button
    grid_search_color:    Mapped[Optional[str]] = mapped_column(String(20), nullable=True)  # hex; null = primary_color
    grid_search_style:    Mapped[Optional[str]] = mapped_column(String(20), nullable=True)  # filled | outline (default filled)
    # ── FILTER_GRID: Custom display columns for results table ─────────────────
    grid_display_columns: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)      # [{key,label}] — overrides show_in_list cols
    t_code_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    doc_series_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    # ── Table-source form ─────────────────────────────────────────────────────
    source_type:        Mapped[Optional[str]]  = mapped_column(String(20), nullable=True, server_default='LIBRARY')  # LIBRARY | TABLE
    source_tables:      Mapped[Optional[list]] = mapped_column(JSON, nullable=True)   # list of tb_ table names
    source_table_links: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)   # {table_name: fk_column} for secondary tables
    display_sql:        Mapped[Optional[str]]  = mapped_column(Text, nullable=True)   # single SQL run on GET; returned columns spread into response by code
    display_sql_mapping: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)  # {sql_output_column: form_field_code} — maps SQL result columns to fields
    step_save_mode:     Mapped[Optional[str]]  = mapped_column(String(10), nullable=True)  # STEP | FINAL — WIZARD/TABBED: save per step vs on final Save only
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CfgGenColumn(Base):
    """Defines a column for a generated table."""
    __tablename__ = "cfg_gen_columns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(50), ForeignKey("cfg_gen_tables.table_code"), nullable=False)
    column_code: Mapped[str] = mapped_column(String(50), nullable=False)
    column_label: Mapped[str] = mapped_column(String(150), nullable=False)
    data_type: Mapped[str] = mapped_column(String(30), nullable=False)
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    is_nullable: Mapped[bool] = mapped_column(Boolean, default=True)
    default_value: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    ref_type: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)   # MASTER / FORM / STATIC / None
    ref_target: Mapped[Optional[str]] = mapped_column(String(100), nullable=True) # table name or form code
    ref_filter: Mapped[Optional[str]] = mapped_column(String(200), nullable=True) # e.g. status=APPROVED
    ref_display_fields: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    static_options: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    show_in_list: Mapped[bool] = mapped_column(Boolean, default=False)
    show_in_form: Mapped[bool] = mapped_column(Boolean, default=True)
    is_list_filter: Mapped[bool] = mapped_column(Boolean, default=False)
    filter_operator: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)  # EQ|LIKE|BETWEEN|IN|GTE|LTE — null=EQ
    # ── FILTER_GRID: query-driven filter dropdown + seed-from-filter ───────────
    filter_option_source: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)  # MASTER|STATIC|QUERY — null=derive from ref_type
    filter_option_sql:    Mapped[Optional[str]] = mapped_column(Text,       nullable=True)   # SELECT for QUERY-source filter options (returns value,label)
    filter_seeds:         Mapped[Optional[bool]] = mapped_column(Boolean,   nullable=True)   # selected filter value seeds this field in the Add modal
    filter_seed_lock:     Mapped[Optional[bool]] = mapped_column(Boolean,   nullable=True)   # seeded field is read-only in the Add modal
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    section_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    help_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    col_span: Mapped[int] = mapped_column(Integer, default=2)
    placeholder: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    # Zero-pad length for numeric-code text fields (e.g. major head "5" -> "0005").
    # NULL/0 disables padding. Applied on blur in the FieldRenderer.
    pad_length: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # Suppress the "— Select —" placeholder row on STATIC / BOOLEAN dropdowns.
    # Recommended when default_value is set or the field is required.
    hide_empty_option: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default='false')
    ref_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    code_snippet: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_multi_select: Mapped[bool] = mapped_column(Boolean, default=False)
    is_shuttle_field: Mapped[bool] = mapped_column(Boolean, default=False)
    lookup_limit: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_encrypted: Mapped[bool] = mapped_column(Boolean, default=False)
    is_readonly:  Mapped[bool] = mapped_column(Boolean, default=False)
    char_case:    Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    # ── Masking ──────────────────────────────────────────────────────────────
    # Input mask (format-on-entry): mask_type is a preset (PAN/AADHAAR/GSTIN/IFSC/
    # MOBILE/PINCODE/ACCOUNT/CUSTOM/NONE); mask_pattern holds the token pattern for
    # CUSTOM (9=digit, A=letter, *=alnum). Raw (unformatted) value is stored.
    mask_type:    Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    mask_pattern: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    # Privacy mask (hide value on list + detail): mode NONE|LAST|FIRST|MIDDLE|FULL,
    # data_mask_visible = number of characters kept visible, data_mask_char = fill char.
    data_mask_mode:    Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    data_mask_visible: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    data_mask_char:    Mapped[Optional[str]] = mapped_column(String(4), nullable=True)
    lov_mapping:  Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    # ── Composite / grouped sub-field config ─────────────────────────────────────
    group_code:  Mapped[Optional[str]] = mapped_column(String(50),  nullable=True)  # columns sharing a code render side-by-side
    group_label: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)  # shared label above the group row
    sub_width:   Mapped[Optional[str]] = mapped_column(String(30),  nullable=True)  # CSS width of this sub-field (e.g. "80px", "flex-1")
    exclude_from_save: Mapped[bool] = mapped_column(Boolean, default=False)         # strip this field from the submit payload (display-only)
    display_sql:       Mapped[Optional[str]] = mapped_column(Text, nullable=True)        # SQL run on GET to inject computed value for display-only fields
    field_icon:        Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # Lucide icon name shown in the field label (e.g. "Tag", "UserCircle")
    ui_widget:         Mapped[Optional[str]] = mapped_column(String(30), nullable=True)  # EMAIL|MOBILE|URL|PASSWORD|COLOR|DATETIME|TIME|RANGE|TOGGLE|RADIO
    source_table:      Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # tb_ table this column comes from (TABLE-source forms)
    # ── List (table) display config ───────────────────────────────────────────
    list_wrap:         Mapped[bool] = mapped_column(Boolean, default=True)   # wrap long cell text in the list (False = single-line, truncate)
    bool_true_label:   Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # BOOLEAN col: text shown when true  (default "Yes")
    bool_false_label:  Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # BOOLEAN col: text shown when false (default "No")
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgGenDependency(Base):
    """Auto-fill, lock, cascade rules between columns."""
    __tablename__ = "cfg_gen_dependencies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(50), nullable=False)
    source_column: Mapped[str] = mapped_column(String(50), nullable=False)
    target_column: Mapped[str] = mapped_column(String(50), nullable=False)
    action: Mapped[str] = mapped_column(String(20), nullable=False)  # AUTOFILL / LOCK / CASCADE_FILTER
    source_field: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgGenValidation(Base):
    """Validation rules per column."""
    __tablename__ = "cfg_gen_validations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(50), nullable=False)
    column_code: Mapped[str] = mapped_column(String(50), nullable=False)
    rule_type: Mapped[str] = mapped_column(String(30), nullable=False)  # MIN / MAX / REGEX / CANNOT_EXCEED / REQUIRED_IF
    rule_value: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgGenListConfig(Base):
    """List page filter and column config per table."""
    __tablename__ = "cfg_gen_list_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    list_columns: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    filters: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    default_sort_column: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    default_sort_direction: Mapped[str] = mapped_column(String(4), default="DESC")
    page_size: Mapped[int] = mapped_column(Integer, default=25)
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CfgGenMigration(Base):
    """Migration history for generated tables."""
    __tablename__ = "cfg_gen_migrations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    table_code: Mapped[str] = mapped_column(String(50), nullable=False)
    migration_type: Mapped[str] = mapped_column(String(20), nullable=False)  # CREATE / ALTER / DROP
    migration_sql: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    applied_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Module Config ───────────────────────────────────────────────────────────

class CfgModule(Base):
    """Module-level configuration — groups forms into a module that can be enabled/disabled."""
    __tablename__ = "cfg_modules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    module_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    module_name: Mapped[str] = mapped_column(String(150), nullable=False)
    # NULL = top-level module; non-NULL = sub-module of that code.
    # Depth is capped at one level in the router — no grand-children.
    parent_module_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    icon:        Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active:   Mapped[bool] = mapped_column(Boolean, default=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    created_at:  Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Workflow Config ──────────────────────────────────────────────────────────

class CfgWorkflow(Base):
    __tablename__ = "cfg_workflows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workflow_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    workflow_name: Mapped[str] = mapped_column(String(100), nullable=False)
    initial_status: Mapped[str] = mapped_column(String(30), nullable=False)
    inbox_mode: Mapped[bool] = mapped_column(Boolean, default=False)   # True = N-form application + inbox routing
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgWorkflowTransition(Base):
    __tablename__ = "cfg_workflow_transitions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workflow_code: Mapped[str] = mapped_column(String(50), nullable=False)
    from_status: Mapped[str] = mapped_column(String(30), nullable=False)
    to_status: Mapped[str] = mapped_column(String(30), nullable=False)
    action_code: Mapped[str] = mapped_column(String(30), nullable=False)
    action_label: Mapped[str] = mapped_column(String(100), nullable=False)
    required_role: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    requires_remarks: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    # ── Conditional routing ──────────────────────────────────────────────────
    has_condition: Mapped[bool] = mapped_column(Boolean, default=False)
    condition_form: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)   # table_code of form to read
    condition_field: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # field name on that form
    condition_operator: Mapped[Optional[str]] = mapped_column(String(20), nullable=True) # EQ NEQ GT LT GTE LTE BETWEEN
    condition_value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)         # comparison value (string)
    condition_value2: Mapped[Optional[str]] = mapped_column(Text, nullable=True)        # second value for BETWEEN
    hook_event_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # fire notification event on transition


# ─── Report Builder Config ───────────────────────────────────────────────────

class CfgReport(Base):
    __tablename__ = "cfg_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    report_name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    query_type: Mapped[str] = mapped_column(String(10), default="SQL")  # SQL / VISUAL
    query_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    sql_query: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    parameters: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    module_code:   Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    allowed_roles: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    chart_type: Mapped[str] = mapped_column(String(20), default="TABLE")
    chart_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    is_dashboard: Mapped[bool] = mapped_column(Boolean, default=False)
    schedule_cron: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    export_allowed: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# ─── Integration Engine Config ───────────────────────────────────────────────

class CfgIntegration(Base):
    __tablename__ = "cfg_integrations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    integration_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    integration_name: Mapped[str] = mapped_column(String(200), nullable=False)
    trigger_table: Mapped[str] = mapped_column(String(50), nullable=False)
    trigger_status: Mapped[str] = mapped_column(String(30), nullable=False)
    endpoint_url: Mapped[str] = mapped_column(Text, nullable=False)
    http_method: Mapped[str] = mapped_column(String(10), default="POST")
    auth_type: Mapped[str] = mapped_column(String(20), default="BEARER")
    auth_config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=3)
    retry_delay_seconds: Mapped[int] = mapped_column(Integer, default=30)
    sla_seconds: Mapped[int] = mapped_column(Integer, default=30)
    field_mapping: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgFieldLibrary(Base):
    """Reusable field definitions — pre-built blueprints for common columns."""
    __tablename__ = "cfg_field_library"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    field_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    field_label: Mapped[str] = mapped_column(String(150), nullable=False)
    data_type: Mapped[str] = mapped_column(String(20), nullable=False)
    ref_type: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    ref_target: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    ref_filter: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)        # FORM: status filter e.g. APPROVED
    ref_display_fields: Mapped[Optional[str]] = mapped_column(String(200), nullable=True) # FORM: display fields e.g. record_number,amount
    static_options: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)           # STATIC: [{value,label}]
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    show_in_list: Mapped[bool] = mapped_column(Boolean, default=False)
    show_in_form: Mapped[bool] = mapped_column(Boolean, default=True)
    is_common_field: Mapped[bool] = mapped_column(Boolean, default=False)
    default_value: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    order_hint: Mapped[int] = mapped_column(Integer, default=0)
    help_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ui_widget: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Stage Catalog ────────────────────────────────────────────────────────────

class CfgStageCatalog(Base):
    """Global stage definitions — admin can add custom stages beyond MAKER/CHECKER/APPROVER."""
    __tablename__ = "cfg_stage_catalog"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    stage_code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    stage_name: Mapped[str] = mapped_column(String(100), nullable=False)
    stage_color: Mapped[str] = mapped_column(String(150), default='bg-slate-100 text-slate-700 border-slate-300')
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)   # system stages cannot be deleted
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Workflow → Stage mapping ─────────────────────────────────────────────────

class CfgWorkflowStage(Base):
    """Which stages a workflow supports, and in what order."""
    __tablename__ = "cfg_workflow_stages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workflow_code: Mapped[str] = mapped_column(String(50), nullable=False)
    stage_code: Mapped[str] = mapped_column(String(30), nullable=False)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # ── SLA config ─────────────────────────────────────────────────────────
    sla_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)           # calendar days allowed at this stage
    sla_warning_pct: Mapped[int] = mapped_column(Integer, default=25)                 # show AT_RISK when ≤ this % remaining
    # ── Edit-lock config (Hold-Edit-Until-Approve) ─────────────────────────
    lock_on_entry:   Mapped[bool] = mapped_column(Boolean, default=False)             # flip AppFormRecord.is_locked=TRUE when record enters this stage
    unlock_on_exit:  Mapped[bool] = mapped_column(Boolean, default=True)              # flip is_locked=FALSE when record leaves this stage (belt+braces)


# ─── Stage → Role mapping ─────────────────────────────────────────────────────

class CfgStageRole(Base):
    """Maps which roles can perform work for a given stage (global, not per-form)."""
    __tablename__ = "cfg_stage_role"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    stage_code: Mapped[str] = mapped_column(String(30), nullable=False)
    role_code: Mapped[str] = mapped_column(String(30), nullable=False)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Custom Master Data ───────────────────────────────────────────────────────

class CfgDbView(Base):
    """Admin-created database views (vw_* prefix) — used in Report Builder."""
    __tablename__ = "cfg_db_views"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    view_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)   # e.g. dept_summary
    view_name: Mapped[str] = mapped_column(String(150), nullable=False)               # display name
    db_view_name: Mapped[str] = mapped_column(String(60), nullable=False)             # vw_dept_summary
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    view_sql: Mapped[str] = mapped_column(Text, nullable=False)                       # the SELECT query
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CfgCustomMaster(Base):
    """Admin-defined lookup/master tables. Each definition creates its own DB table."""
    __tablename__ = "cfg_custom_masters"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    master_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    master_name: Mapped[str] = mapped_column(String(150), nullable=False)
    table_name: Mapped[str] = mapped_column(String(100), nullable=False)   # actual DB table e.g. master_vendors
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    module_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    lookup_limit: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CfgCustomMasterColumn(Base):
    """Extra columns defined for a custom master table."""
    __tablename__ = "cfg_custom_master_columns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    master_code: Mapped[str] = mapped_column(String(50), nullable=False)
    column_code: Mapped[str] = mapped_column(String(50), nullable=False)    # SQL column name
    column_label: Mapped[str] = mapped_column(String(150), nullable=False)  # display label
    column_type: Mapped[str] = mapped_column(String(20), nullable=False)    # TEXT|INTEGER|DECIMAL|DATE|BOOLEAN|SELECT
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    default_value: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    select_options: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # JSON: [{value,label}]
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    # DDL extras
    column_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # COMMENT ON COLUMN
    is_foreign_key: Mapped[bool] = mapped_column(Boolean, default=False)
    fk_ref_table: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)  # e.g. departments
    fk_ref_column: Mapped[Optional[str]] = mapped_column(String(50),  nullable=True)  # default 'id'
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Dashboard Engine ─────────────────────────────────────────────────────────

class CfgDashboard(Base):
    """Admin-created dashboard definitions shown to users."""
    __tablename__ = "cfg_dashboards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=True)   # shown on user home /
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CfgDashboardWidget(Base):
    """Individual widgets inside a dashboard (charts, stat cards, tables)."""
    __tablename__ = "cfg_dashboard_widgets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dashboard_id: Mapped[int] = mapped_column(Integer, ForeignKey("cfg_dashboards.id", ondelete="CASCADE"), nullable=False)
    widget_key: Mapped[str] = mapped_column(String(50), nullable=False)   # unique per dashboard e.g. 'w1'
    widget_type: Mapped[str] = mapped_column(String(30), nullable=False)  # stat_card|bar_chart|line_chart|area_chart|pie_chart|donut_chart|data_table
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    sql_query: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    config: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    # config for stat_card:      {color, icon, value_key, label_key, prefix, suffix}
    # config for bar/line/area:  {x_key, series:[{key,name,color}]}
    # config for pie/donut:      {label_key, value_key, colors:[...]}
    # config for data_table:     {columns:[{key,label}], max_rows}
    grid_x: Mapped[int] = mapped_column(Integer, default=0)
    grid_y: Mapped[int] = mapped_column(Integer, default=0)
    grid_w: Mapped[int] = mapped_column(Integer, default=4)
    grid_h: Mapped[int] = mapped_column(Integer, default=3)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ─── Document Type Library ─────────────────────────────────────────────────────

class CfgDocType(Base):
    """Admin-defined document type library — replaces old cfg_doc_checklist for workflows."""
    __tablename__ = "cfg_doc_types"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    doc_type_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    doc_type_name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Compression config
    category: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)   # for filtering/grouping only
    compress_on_upload: Mapped[bool] = mapped_column(Boolean, default=False)
    compression_level: Mapped[str] = mapped_column(String(20), default='LIGHT')  # LIGHT / MEDIUM / AGGRESSIVE
    keep_original: Mapped[bool] = mapped_column(Boolean, default=True)
    encrypt_on_upload: Mapped[bool] = mapped_column(Boolean, default=False)  # encrypt file bytes at rest (Fernet)
    # File rules
    allowed_formats: Mapped[Optional[list]] = mapped_column(JSONB, nullable=True)  # ['pdf', 'jpg', ...]
    max_size_mb: Mapped[float] = mapped_column(Float, default=10.0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# ─── Inbox-mode Workflow: Forms per Stage ─────────────────────────────────────

class CfgWorkflowForms(Base):
    """Maps which generated forms belong to which stage in an inbox-mode workflow."""
    __tablename__ = "cfg_workflow_forms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workflow_code: Mapped[str] = mapped_column(String(50), nullable=False)
    form_code: Mapped[str] = mapped_column(String(50), nullable=False)   # cfg_gen_tables.table_code
    stage_code: Mapped[str] = mapped_column(String(30), nullable=False)  # which stage fills this form
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    is_required: Mapped[bool] = mapped_column(Boolean, default=True)


# ─── Workflow → Stage → Document Type Attachments ────────────────────────────

class CfgWorkflowDocuments(Base):
    """Documents required at each stage of a workflow."""
    __tablename__ = "cfg_workflow_documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workflow_code: Mapped[str] = mapped_column(String(50), nullable=False)
    stage_code: Mapped[str] = mapped_column(String(30), nullable=False)
    doc_type_code: Mapped[str] = mapped_column(String(50), nullable=False)
    gate_type: Mapped[str] = mapped_column(String(20), default='SAVE_ONLY')  # STAGE_GATE / SAVE_ONLY
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    order_index: Mapped[int] = mapped_column(Integer, default=0)


# ─── Application (Inbox-mode case entity) ─────────────────────────────────────

class AppApplication(Base):
    """Top-level case entity — bundles N form records through a multi-stage inbox workflow."""
    __tablename__ = "app_applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, unique=True)
    workflow_code: Mapped[str] = mapped_column(String(50), nullable=False)
    current_stage_code: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    current_assignee_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # NULL = pool
    status: Mapped[str] = mapped_column(String(30), default='DRAFT')
    created_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    submitted_at: Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    sla_due_at: Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)


class AppFormRecord(Base):
    """Links a generated form record to an application (many form records per application)."""
    __tablename__ = "app_form_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("app_applications.id", ondelete="CASCADE"), nullable=False
    )
    form_code: Mapped[str] = mapped_column(String(50), nullable=False)   # table_code
    record_id: Mapped[int] = mapped_column(Integer, nullable=False)       # PK in the generated form table
    stage_code: Mapped[str] = mapped_column(String(30), nullable=False)  # which stage created this record
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AppStageTracking(Base):
    """SLA tracking — one row per stage per application."""
    __tablename__ = "app_stage_tracking"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    application_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("app_applications.id", ondelete="CASCADE"), nullable=False
    )
    stage_code: Mapped[str] = mapped_column(String(30), nullable=False)
    assignee_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    started_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    sla_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    sla_due_at: Mapped[Optional[DateTime]] = mapped_column(DateTime(timezone=True), nullable=True)
    action_taken: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)   # APPROVE/RETURN/REJECT/FORWARD
    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    completed_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)


# ─── Procedure Manager ────────────────────────────────────────────────────────

class CfgProcedure(Base):
    """Admin-created PostgreSQL procedures/functions callable from form rules."""
    __tablename__ = "cfg_procedures"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sql: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CfgFormRule(Base):
    """Post-save automation rules — attach SQL/procedure calls to form events."""
    __tablename__ = "cfg_form_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    form_code: Mapped[str] = mapped_column(String(50), nullable=False)
    event: Mapped[str] = mapped_column(String(50), nullable=False)          # after_create | after_update | after_create_or_update | after_status_change
    status_to: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)   # only for after_status_change
    condition_field: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    condition_operator: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)  # = != > < >= <= IS NULL IS NOT NULL
    condition_value: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    action_type: Mapped[str] = mapped_column(String(20), nullable=False, default='SQL')  # SQL | FIRE_EVENT
    notif_event_code: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    sql: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# ─── Custom Pages (Monaco IDE) ───────────────────────────────────────────────

class CodeMaster(Base):
    """Centralised reference / lookup data — replaces hard-coded dropdowns."""
    __tablename__ = "code_master"

    code_mst_id:       Mapped[int]           = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    code_group_id:     Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    code_sub_group_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    code_desc:         Mapped[str]           = mapped_column(String(200), nullable=False)
    code_desc_ol:      Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    display_code:      Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    identify_code:     Mapped[int]           = mapped_column(Integer, nullable=False, default=0)
    print_position:    Mapped[float]         = mapped_column(Numeric(13, 3), nullable=False, server_default='0')
    active_flag:       Mapped[Optional[str]] = mapped_column(String(1), nullable=True, server_default='Y', default='Y')
    parent_flag:       Mapped[str]           = mapped_column(String(1), nullable=False, server_default='N', default='N')
    fix_flag:          Mapped[Optional[str]] = mapped_column(String(1), nullable=True, server_default='Y', default='Y')
    enter_user_id:     Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    enter_desc:        Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pass_user_id:      Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    pass_desc:         Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    entity:            Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    varchar_1:         Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    varchar_2:         Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    varchar_3:         Mapped[Optional[str]] = mapped_column(String(200), nullable=True)


class CfgCustomPage(Base):
    """Developer-authored React pages built in the Monaco IDE editor."""
    __tablename__ = "cfg_custom_pages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    page_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    page_title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    icon: Mapped[str] = mapped_column(String(50), default='FileCode2')
    source_code: Mapped[str] = mapped_column(Text, default='')
    module_code: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=50)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[DateTime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

