"""
GFP Platform — Code Generator Engine
Reads cfg_gen_tables + cfg_gen_columns → produces:
  1. SQL migration (CREATE TABLE / ALTER TABLE)
  2. SQLAlchemy model file
  3. FastAPI router file
  4. JSX List + Form page files (Base + Extension stubs)
  5. JS API service file
"""
from __future__ import annotations
import os
import re
from pathlib import Path
from typing import Optional
from jinja2 import Environment, FileSystemLoader
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text

from app.models.config_models import CfgGenTable, CfgGenColumn, CfgGenMigration

# ─── Paths ───────────────────────────────────────────────────────────────────
BASE_DIR        = Path(__file__).resolve().parent
TEMPLATES_DIR   = BASE_DIR / "templates"
BACKEND_DIR     = BASE_DIR.parent
GENERATED_BE    = BACKEND_DIR / "generated"
FRONTEND_DIR    = BACKEND_DIR.parent.parent / "frontend" / "src" / "generated"

def _safe_col(code: str) -> str:
    """Sanitize a column code to valid SQL identifier (letters, digits, underscore only)."""
    return re.sub(r'[^a-z0-9_]', '_', code.lower())

# ─── Jinja2 env ──────────────────────────────────────────────────────────────
jinja_env = Environment(
    loader=FileSystemLoader(str(TEMPLATES_DIR)),
    trim_blocks=True,
    lstrip_blocks=True,
    keep_trailing_newline=True,
)

# ─── Data type mappings ──────────────────────────────────────────────────────
DATATYPE_MAP = {
    "VARCHAR":   {"sql": "VARCHAR(255)",        "sa": "String(255)",          "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "TEXT":      {"sql": "TEXT",                 "sa": "Text",                 "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "INTEGER":   {"sql": "INTEGER",              "sa": "Integer",              "mapped": "int",     "js": "number",  "nullable_mapped": "Optional[int]"},
    "NUMERIC":   {"sql": "NUMERIC(18,2)",        "sa": "Numeric(18,2)",        "mapped": "Decimal", "js": "number",  "nullable_mapped": "Optional[Decimal]"},
    "DATE":      {"sql": "DATE",                 "sa": "Date",                 "mapped": "date",    "js": "string",  "nullable_mapped": "Optional[date]"},
    "BOOLEAN":   {"sql": "BOOLEAN",              "sa": "Boolean",              "mapped": "bool",    "js": "boolean", "nullable_mapped": "Optional[bool]"},
    "TIMESTAMP": {"sql": "TIMESTAMP WITH TIME ZONE", "sa": "DateTime(timezone=True)", "mapped": "datetime", "js": "string", "nullable_mapped": "Optional[datetime]"},
    # ── Widget data types — stored as their underlying SQL type ───────────────
    "EMAIL":    {"sql": "VARCHAR(500)",          "sa": "String(500)",          "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "MOBILE":   {"sql": "VARCHAR(50)",           "sa": "String(50)",           "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "URL":      {"sql": "VARCHAR(1000)",         "sa": "String(1000)",         "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "PASSWORD": {"sql": "VARCHAR(255)",          "sa": "String(255)",          "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "COLOR":    {"sql": "VARCHAR(30)",           "sa": "String(30)",           "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "TIME":     {"sql": "VARCHAR(10)",           "sa": "String(10)",           "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "DATETIME": {"sql": "TIMESTAMP WITH TIME ZONE", "sa": "DateTime(timezone=True)", "mapped": "datetime", "js": "string", "nullable_mapped": "Optional[datetime]"},
    "RANGE":    {"sql": "INTEGER",               "sa": "Integer",              "mapped": "int",     "js": "number",  "nullable_mapped": "Optional[int]"},
    "TOGGLE":    {"sql": "BOOLEAN",              "sa": "Boolean",              "mapped": "bool",    "js": "boolean", "nullable_mapped": "Optional[bool]"},
    "RADIO":     {"sql": "VARCHAR(255)",         "sa": "String(255)",          "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
    "CHECKBOX":  {"sql": "BOOLEAN",              "sa": "Boolean",              "mapped": "bool",    "js": "boolean", "nullable_mapped": "Optional[bool]"},
    # ── Encrypted data type — stored as TEXT (Fernet ciphertext); auto-encrypted ──
    "ENCRYPTED": {"sql": "TEXT",                 "sa": "Text",                 "mapped": "str",     "js": "string",  "nullable_mapped": "Optional[str]"},
}

# ─── Helpers ─────────────────────────────────────────────────────────────────

def to_pascal_case(s: str) -> str:
    return "".join(w.capitalize() for w in s.split("_"))

def to_camel_case(s: str) -> str:
    parts = s.split("_")
    return parts[0] + "".join(w.capitalize() for w in parts[1:])

def to_kebab_case(s: str) -> str:
    return s.replace("_", "-")

def get_fk_ref(col: CfgGenColumn) -> Optional[str]:
    """Return FK reference string for SQL: 'financial_years(id)' or 'form_budget_allocation(id)'"""
    if col.ref_type == "MASTER":
        return f"{col.ref_target}(id)"
    if col.ref_type == "FORM":
        return f"form_{col.ref_target}(id)"
    return None

def get_fk_sa_ref(col: CfgGenColumn) -> Optional[str]:
    """Return FK reference string for SQLAlchemy: 'financial_years.id'"""
    if col.ref_type == "MASTER":
        return f"{col.ref_target}.id"
    if col.ref_type == "FORM":
        return f"form_{col.ref_target}.id"
    return None

def build_column_context(col: CfgGenColumn) -> dict:
    dtype = DATATYPE_MAP.get(col.data_type, DATATYPE_MAP["VARCHAR"])
    # Multi-select stores a CSV of selected ids/values in a single column, no
    # matter what the "logical" data_type is (CHECKBOX→bool, INTEGER FK, etc.).
    # Force a wide string mapping so the model/router don't try to coerce the
    # CSV into bool/int at insert time — this is what caused the
    # "Not a boolean value: 'WHEAT(HUSKED),SORGUM(JAWAR)'" crash.
    if col.is_multi_select:
        dtype = {
            "sql":              "TEXT",
            "sa":               "Text",
            "mapped":           "str",
            "js":               dtype["js"],   # keep JS type as-is so the UI still renders multi
            "nullable_mapped":  "Optional[str]",
        }
    nullable = col.is_nullable and not col.is_required
    fk_ref    = get_fk_ref(col)     # SQL syntax: table(id)
    fk_sa_ref = get_fk_sa_ref(col)  # SQLAlchemy syntax: table.id
    return {
        "column_code":   col.column_code,
        "column_label":  col.column_label,
        "data_type":     col.data_type,
        "sql_type":      dtype["sql"],
        "sa_type":       dtype["sa"],
        "mapped_type":   dtype["nullable_mapped"] if nullable else dtype["mapped"],
        "js_type":       dtype["js"],
        "is_required":   col.is_required,
        "is_nullable":   nullable,
        "fk_ref":        fk_ref,
        "fk_sa_ref":     fk_sa_ref,
        "ref_type":      col.ref_type,
        "ref_target":    (col.ref_config or {}).get('lookup_code') or col.ref_target
                         if col.ref_type == 'LOOKUP'
                         else col.ref_target,
        "ref_filter":    col.ref_filter,
        "ref_display":   col.ref_display_fields,
        "static_options": col.static_options,
        "show_in_list":   col.show_in_list,
        "show_in_form":   col.show_in_form,
        "is_list_filter": col.is_list_filter if hasattr(col, 'is_list_filter') and col.is_list_filter is not None else False,
        "filter_operator": getattr(col, 'filter_operator', None) or 'EQ',
        "filter_option_source": (getattr(col, 'filter_option_source', None) or '').upper() or None,
        "filter_seeds":     bool(getattr(col, 'filter_seeds', None)),
        "filter_seed_lock": bool(getattr(col, 'filter_seed_lock', None)),
        "section_name":   col.section_name or "Details",
        "help_text":      col.help_text,
        "placeholder":    col.placeholder,
        "col_span":        col.col_span if col.col_span is not None else 1,
        "pad_length":      getattr(col, 'pad_length', None) or 0,
        "hide_empty_option": bool(getattr(col, 'hide_empty_option', False)),
        "order_index":     col.order_index,
        "ref_config":      col.ref_config,
        "is_multi_select":  col.is_multi_select if col.is_multi_select is not None else False,
        "is_shuttle_field": getattr(col, 'is_shuttle_field', False) or False,
        "lookup_limit":    col.lookup_limit,
        "code_snippet":    col.code_snippet if hasattr(col, 'code_snippet') else None,
        "is_encrypted":    getattr(col, 'is_encrypted', False) or False,
        "is_readonly":     getattr(col, 'is_readonly',  False) or False,
        "char_case":       getattr(col, 'char_case', None) or None,
        "list_wrap":       getattr(col, 'list_wrap', True) if getattr(col, 'list_wrap', True) is not None else True,
        "bool_true_label":  getattr(col, 'bool_true_label',  None) or None,
        "bool_false_label": getattr(col, 'bool_false_label', None) or None,
        "lov_mapping":     col.lov_mapping or {},
        "group_code":        getattr(col, 'group_code',        None)  or None,
        "group_label":       getattr(col, 'group_label',       None)  or None,
        "sub_width":         getattr(col, 'sub_width',         None)  or 'flex-1',
        "exclude_from_save": getattr(col, 'exclude_from_save', False) or False,
        "display_sql":       getattr(col, 'display_sql', None) or None,
        "field_icon":        getattr(col, 'field_icon', None) or None,
        "default_value":     getattr(col, 'default_value', None) or None,
        "ui_widget":         getattr(col, 'ui_widget', None) or None,
        # Masking (input format + privacy display)
        "mask_type":         getattr(col, 'mask_type', None) or None,
        "mask_pattern":      getattr(col, 'mask_pattern', None) or None,
        "data_mask_mode":    getattr(col, 'data_mask_mode', None) or None,
        "data_mask_visible": getattr(col, 'data_mask_visible', None),
        "data_mask_char":    getattr(col, 'data_mask_char', None) or None,
    }


# ─── Helpers ─────────────────────────────────────────────────────────────────

def _build_list_columns(col_contexts: list, fixed_filter_keys: list, list_columns_order: Optional[list]) -> list:
    """Return ordered list of columns for the list page.
    If list_columns_order is set, honour that order/selection; otherwise use show_in_list + order_index."""
    excluded = set(fixed_filter_keys)
    if list_columns_order:
        col_map = {c["column_code"]: c for c in col_contexts}
        return [col_map[code] for code in list_columns_order if code in col_map and code not in excluded]
    return [c for c in col_contexts if c["show_in_list"] and c["column_code"] not in excluded]


# ─── Main Generator ──────────────────────────────────────────────────────────

async def generate_table(table_code: str, db: AsyncSession) -> dict:
    """
    Full generation pipeline for a single table.
    Returns dict with status and list of generated files.
    """
    # Load table metadata
    t_result = await db.execute(
        select(CfgGenTable).where(CfgGenTable.table_code == table_code)
    )
    table = t_result.scalar_one_or_none()
    if not table:
        return {"success": False, "error": f"Table '{table_code}' not found in metadata"}

    class_name = to_pascal_case(table_code)
    camel_name = to_camel_case(table_code)
    kebab_name = to_kebab_case(table_code)

    # Detect form type + variant support
    form_type        = table.form_type if hasattr(table, 'form_type') and table.form_type else 'SINGLE'
    lines_table_code = table.lines_table_code if hasattr(table, 'lines_table_code') else None
    base_table_code  = getattr(table, 'base_table_code', None) or None
    fixed_filters    = getattr(table, 'fixed_filters', None) or {}
    is_variant       = bool(base_table_code)
    is_backend_only  = getattr(table, 'is_backend_only', False) or False
    source_type        = getattr(table, 'source_type',        None) or 'LIBRARY'
    source_tables      = getattr(table, 'source_tables',      None) or []
    source_table_links = getattr(table, 'source_table_links', None) or {}  # {table_name: fk_col}
    # TABLE-source: data lives in existing tb_ tables — no form_ table is created
    is_table_source  = source_type == 'TABLE' and bool(source_tables)

    if is_variant:
        # VARIANT: reuse base table's DB schema + columns; only the route/UI differ
        db_table_name   = f"form_{base_table_code}"
        base_class_name = to_pascal_case(base_table_code)
        # Load columns from the base table instead (variant has no own columns)
        bc_result = await db.execute(
            select(CfgGenColumn)
            .where(CfgGenColumn.table_code == base_table_code)
            .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
        )
        base_columns = bc_result.scalars().all()
        if not base_columns:
            return {"success": False, "error": f"Base table '{base_table_code}' has no columns defined — generate the base form first"}
        col_contexts = [build_column_context(c) for c in base_columns]
        for ctx_col in col_contexts:
            ctx_col['actual_db_name'] = ctx_col['column_code']
        primary_existing = None
        source_table_groups = []
    elif is_table_source:
        # TABLE-SOURCE: form is a view/edit layer over existing tb_ tables
        # Use the first source table as the primary DB table; no new table is created
        db_table_name   = source_tables[0]
        base_class_name = None
        # Load columns defined in cfg_gen_columns (imported from tb_ tables)
        c_result = await db.execute(
            select(CfgGenColumn)
            .where(CfgGenColumn.table_code == table_code)
            .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
        )
        columns = c_result.scalars().all()
        if not columns:
            return {"success": False, "error": "No columns imported yet — open Source Tables and import columns first"}

        # Query actual DB column names for each source table (column codes are sanitized;
        # we need the real name for mapped_column(name=...))
        src_actual_cols: dict = {}  # {table_name: {safe_code: actual_db_name}}
        src_existing_cols: dict = {}  # {table_name: set(actual column names)}
        for tbl in source_tables:
            rows = (await db.execute(
                text("SELECT column_name FROM information_schema.columns WHERE table_name = :t ORDER BY ordinal_position"),
                {"t": tbl},
            )).fetchall()
            actual_names = [r[0] for r in rows]
            src_existing_cols[tbl] = set(actual_names)
            src_actual_cols[tbl] = {_safe_col(n): n for n in actual_names}

        primary_existing = src_existing_cols.get(source_tables[0], set())

        # Build col_contexts for ALL source tables (form shows columns from every table)
        col_contexts = []
        seen_codes: set = set()
        for c in columns:
            src_tbl = getattr(c, 'source_table', None) or source_tables[0]
            if c.column_code in seen_codes:
                continue  # skip duplicate column codes across tables
            seen_codes.add(c.column_code)
            ctx_col = build_column_context(c)
            ctx_col['actual_db_name']    = src_actual_cols.get(src_tbl, {}).get(c.column_code, c.column_code)
            ctx_col['source_table_name'] = src_tbl
            col_contexts.append(ctx_col)

        # Build per-source-table groups for model + router generation
        from collections import defaultdict
        _by_tbl: dict = defaultdict(list)
        seen_per_tbl: dict = defaultdict(set)
        for c in columns:
            src_tbl = getattr(c, 'source_table', None) or source_tables[0]
            if c.column_code in seen_per_tbl[src_tbl]:
                continue
            seen_per_tbl[src_tbl].add(c.column_code)
            ctx_col = build_column_context(c)
            ctx_col['actual_db_name']    = src_actual_cols.get(src_tbl, {}).get(c.column_code, c.column_code)
            ctx_col['source_table_name'] = src_tbl
            _by_tbl[src_tbl].append(ctx_col)

        source_table_groups = []
        for i, tbl in enumerate(source_tables):
            tbl_existing = src_existing_cols.get(tbl, set())
            fk_col = source_table_links.get(tbl) if i > 0 else None  # primary has no FK
            source_table_groups.append({
                'table_name':        tbl,
                'model_suffix':      to_pascal_case(tbl),
                'columns':           _by_tbl.get(tbl, []),
                'column_codes':      [c['column_code'] for c in _by_tbl.get(tbl, [])],
                'has_status':        'status' in tbl_existing,
                'has_parent_id':     'parent_id' in tbl_existing,
                'has_record_number': 'record_number' in tbl_existing,
                'fk_column':         fk_col,   # None for primary; FK col name for secondaries
            })
    else:
        # MASTER kind → master_<code>, everything else → form_<code>. The prefix
        # is a business-role signal (masters are user-managed lookup data), not
        # just a name — the DB Designer and Form Designer both key off it.
        _form_kind = (getattr(table, 'form_kind', None) or 'TRANSACTION').upper()
        _tbl_prefix = 'master_' if _form_kind == 'MASTER' else 'form_'
        db_table_name   = f"{_tbl_prefix}{table_code}"
        base_class_name = None
        primary_existing = None  # Not needed for standard forms
        source_table_groups = []
        # Load columns for non-variant forms
        c_result = await db.execute(
            select(CfgGenColumn)
            .where(CfgGenColumn.table_code == table_code)
            .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
        )
        columns = c_result.scalars().all()
        if not columns:
            return {"success": False, "error": "No columns defined for this table"}
        col_contexts = [build_column_context(c) for c in columns]
        for ctx_col in col_contexts:
            ctx_col['actual_db_name'] = ctx_col['column_code']

    fixed_filter_keys = list(fixed_filters.keys())
    has_head_id_col = any(c["column_code"] == "head_id" for c in col_contexts)

    # Exclude fixed-filter fields from the form (they're set automatically)
    form_columns_visible = [
        c for c in col_contexts
        if c["show_in_form"] and c["column_code"] not in fixed_filter_keys
    ]

    # Compute ordered sections for form using saved section_order
    _seen_sections = list(dict.fromkeys(c["section_name"] for c in form_columns_visible))
    _saved_order   = getattr(table, 'section_order', None) or []
    _saved_set     = set(_saved_order)
    ordered_sections = [s for s in _saved_order if s in set(_seen_sections)] + \
                       [s for s in _seen_sections if s not in _saved_set]

    # Per-section/step → source table mapping (for WIZARD/TABBED multi-table forms)
    step_table_map: dict = {}
    if form_type in ('WIZARD', 'TABBED') and is_table_source:
        for _col in form_columns_visible:
            _sec = _col['section_name']
            if _sec not in step_table_map:
                step_table_map[_sec] = _col.get('source_table_name') or (source_tables[0] if source_tables else '')

    # Optional system columns physically present on the table → map them in the model
    from app.core.system_columns import OPTIONAL_SYSTEM_COLUMNS as _OSC
    _SYS_SA = {
        "display_transaction_no": ("String(50)", "Optional[str]"),
        "financial_year":     ("String(20)",  "Optional[str]"),
        "department":         ("Integer",     "Optional[int]"),
        "office":             ("Integer",     "Optional[int]"),
        "transaction_type":   ("String(50)",  "Optional[str]"),
        "module_name":        ("String(50)",  "Optional[str]"),
        "source_channel":     ("String(30)",  "Optional[str]"),
        "source_ip_device":   ("String(200)", "Optional[str]"),
        "geo_tag":            ("String(120)", "Optional[str]"),
        "version_number":     ("Integer",     "Optional[int]"),
        "current_owner_role": ("String(100)", "Optional[str]"),
        "attachment_count":   ("Integer",     "Optional[int]"),
        "data_quality_score": ("Numeric(5,2)", "Optional[Decimal]"),
        "retention_category": ("String(50)",  "Optional[str]"),
    }
    system_columns_present = []
    try:
        _present_cols = set((await db.execute(
            text("SELECT column_name FROM information_schema.columns WHERE table_name = :t AND table_schema = 'public'"),
            {"t": db_table_name},
        )).scalars().all())
        _existing_ctx = {c["column_code"] for c in col_contexts}
        for _n in _OSC:
            if _n in _present_cols and _n not in _existing_ctx:
                _sa, _mp = _SYS_SA[_n]
                system_columns_present.append({"column_code": _n, "sa_type": _sa, "mapped_type": _mp})
    except Exception:
        system_columns_present = []

    # BATCH_GRID line-sourcing (config-driven "load lines from a form or a table")
    _batch_line_source = (getattr(table, 'batch_config', None) or {}).get('line_source')
    _line_source_table = None
    if _batch_line_source:
        _ls_type = (_batch_line_source.get('source_type') or 'FORM').upper()
        if _ls_type == 'TABLE' and _batch_line_source.get('source_table'):
            _line_source_table = _batch_line_source['source_table']
        elif _batch_line_source.get('source_form'):
            _srow = (await db.execute(
                select(CfgGenTable).where(CfgGenTable.table_code == _batch_line_source['source_form'])
            )).scalar_one_or_none()
            if _srow:
                _st = getattr(_srow, 'source_tables', None) or []
                _line_source_table = _st[0] if _st else f"form_{_batch_line_source['source_form']}"

    ctx = {
        "system_columns_present": system_columns_present,
        "batch_line_source":    _batch_line_source,
        "line_source_table":    _line_source_table,
        "table": {
            "table_code":          table.table_code,
            "table_name":          table.table_name,
            "display_name":        table.display_name,
            "module_code":         table.module_code,
            "workflow_code":       table.workflow_code,
            "number_prefix":       table.number_prefix or table_code.upper(),
            "db_table_name":       db_table_name,
            "form_type":           form_type,
            "form_kind":           (getattr(table, 'form_kind', None) or 'TRANSACTION').upper(),
            "show_document_panel": bool(getattr(table, 'show_document_panel', True)),
            "is_transaction":      bool(getattr(table, 'is_transaction', False)),
            "save_button_position": getattr(table, 'save_button_position', 'BOTTOM') or 'BOTTOM',
            # UI Theme — baked in at generation time (Phase 1)
            "primary_color":     getattr(table, 'primary_color',     None) or '#6366f1',
            "section_style":     getattr(table, 'section_style',     None) or 'card',
            "form_columns":      getattr(table, 'form_columns',      None) or 4,
            "form_width":        getattr(table, 'form_width',        None) or 'normal',
            "save_button_label": getattr(table, 'save_button_label', None) or 'Save',
            # UI Theme — Phase 2
            "header_style":      getattr(table, 'header_style',     None) or 'gradient',
            "input_style":       getattr(table, 'input_style',      None) or 'outlined',
            "label_position":    getattr(table, 'label_position',   None) or 'top',
            "section_config":    getattr(table, 'section_config',   None) or {},
            "list_row_density":  getattr(table, 'list_row_density', None) or 'normal',
            # Phase 3 & 4
            "save_btn_variant":  getattr(table, 'save_btn_variant',  None) or 'primary',
            "new_record_label":  getattr(table, 'new_record_label',  None) or '',
            # Phase 5
            "header_color_2":    getattr(table, 'header_color_2',   None) or '',
            "border_radius":     getattr(table, 'border_radius',    None) or 'rounded',
            "list_zebra":        bool(getattr(table, 'list_zebra',  False)),
            "list_show_export":  bool(getattr(table, 'list_show_export', False)),
            "list_show_sr_no":   getattr(table, 'list_show_sr_no',  None) is not False,
            "list_show_ref":     getattr(table, 'list_show_ref',    None) is not False,
            "list_show_status":  getattr(table, 'list_show_status', None) is not False,
            "list_show_date":    getattr(table, 'list_show_date',   None) is not False,
            "list_wrap":         getattr(table, 'list_wrap',        None) is not False,
            # FILTER_GRID layout config
            "grid_query_mode":   getattr(table, 'grid_query_mode',  None) or 'STRUCTURED',
            "grid_raw_sql":      getattr(table, 'grid_raw_sql',     None) or '',
            "grid_empty_state":  getattr(table, 'grid_empty_state', None) or 'SHOW_ALL',
            "grid_apply_mode":   getattr(table, 'grid_apply_mode',  None) or 'LIVE',
            "grid_add_visible":  getattr(table, 'grid_add_visible', None) is not False,
            "grid_page_size":    getattr(table, 'grid_page_size',   None) or 25,
            "grid_insert_mode":  (getattr(table, 'grid_insert_mode', None) or 'SELF').upper(),
            "grid_insert_target": getattr(table, 'grid_insert_target', None) or '',
            "grid_add_position": (getattr(table, 'grid_add_position', None) or 'HEADER').upper(),
            # TABLE-source mode
            "source_type":       source_type,
            "source_tables":     source_tables,
            "is_table_source":   is_table_source,
            "display_sql":       getattr(table, 'display_sql', None) or None,
            "display_sql_mapping": getattr(table, 'display_sql_mapping', None) or {},
        },
        "class_name":        class_name,
        "camel_name":        camel_name,
        "kebab_name":        kebab_name,
        "columns":           col_contexts,
        "list_columns":      _build_list_columns(col_contexts, fixed_filter_keys, getattr(table, 'list_columns_order', None)),
        "form_columns":      form_columns_visible,
        "filter_columns":      [c for c in col_contexts if c["is_list_filter"] and c["column_code"] not in fixed_filter_keys],
        "encrypted_columns":   [c for c in col_contexts if c.get("is_encrypted") or c.get("data_type") == "ENCRYPTED"],
        "has_head_id_col":     has_head_id_col,
        # Variant context
        "is_variant":        is_variant,
        "base_table_code":   base_table_code,
        "base_class_name":   base_class_name,
        "fixed_filters":     fixed_filters,
        "fixed_filter_keys": fixed_filter_keys,
        "ordered_sections":  ordered_sections,
        # TABLE-source context
        "is_table_source":   is_table_source,
        "src_has_status":       primary_existing is None or 'status' in primary_existing,
        "src_has_record_number": primary_existing is None or 'record_number' in primary_existing,
        # BATCH_GRID: head→line link columns + bulk-matrix dimensions + field split
        "link_columns":         getattr(table, 'link_columns', None) or [],
        "batch_matrix_dim1":    (getattr(table, 'batch_config', None) or {}).get('matrix_dim_1'),
        "batch_matrix_dim2":    (getattr(table, 'batch_config', None) or {}).get('matrix_dim_2'),
        "batch_head_fields":    (getattr(table, 'batch_config', None) or {}).get('head_fields') or [],
        "batch_line_fields":    (getattr(table, 'batch_config', None) or {}).get('line_fields') or [],
        # Default WORKFLOW: batch forms are approved via workflow, so no line-level
        # select/approve/delete UI unless the form explicitly opts into LINE_BULK.
        "batch_approval_mode":  (getattr(table, 'batch_config', None) or {}).get('line_approval_mode') or 'WORKFLOW',
        # Show a read-only summary of the saved batch header while adding a line
        "batch_show_head_on_line": bool((getattr(table, 'batch_config', None) or {}).get('show_head_on_line', False)),
        # Toolbar toggles (default ON) — admin can hide the Bulk Add button / Status filter
        "batch_show_bulk_add":     bool((getattr(table, 'batch_config', None) or {}).get('show_bulk_add', True)),
        "batch_show_status_filter": bool((getattr(table, 'batch_config', None) or {}).get('show_status_filter', True)),
        # Load Lines button (seed from configured line_source). Default TRUE to
        # preserve historical behaviour; admin can hide it per-form for cases
        # where line_source is defined but manual entry is the intended flow.
        "batch_show_load_lines":   bool((getattr(table, 'batch_config', None) or {}).get('show_load_lines', True)),
        # Line column codes that render as filters on the lines grid (head or line cols)
        "batch_line_filters":   (getattr(table, 'batch_config', None) or {}).get('line_filter_fields') or [],
        # Per-head-column section override (editable post-creation without touching columns)
        "batch_head_sections":  (getattr(table, 'batch_config', None) or {}).get('head_sections') or {},
        # Ordered list of line column codes shown in the lines grid (empty = auto: first 6)
        "batch_line_grid":      (getattr(table, 'batch_config', None) or {}).get('line_grid_fields') or [],
        # RELATION form type — pass full config through to the template
        "relation_config":      getattr(table, 'relation_config', None) or {},
        "relation_levels":      (getattr(table, 'relation_config', None) or {}).get('levels') or [],
        "relation_cascade":     bool((getattr(table, 'relation_config', None) or {}).get('cascade', True)),
        # Add-line UX: MODAL (dialog) | INLINE (editable row appended in the grid).
        # Applies to BATCH_GRID (its lines) and HEAD_LINES (each child collection).
        "line_entry_mode":      ((getattr(table, 'line_entry_mode', None) or 'MODAL') or 'MODAL').upper(),
        "source_table_groups":  source_table_groups if is_table_source else [],
        # WIZARD/TABBED multi-table + save mode
        "step_table_map":    step_table_map,
        "step_save_mode":    getattr(table, 'step_save_mode', None) or 'FINAL',
    }

    # ── FILTER_GRID TARGET mode: load target form columns for the Add modal ─────
    _fg_insert_mode = ctx["table"]["grid_insert_mode"]
    _fg_insert_tgt  = ctx["table"]["grid_insert_target"]
    if form_type == 'FILTER_GRID' and _fg_insert_mode == 'TARGET' and _fg_insert_tgt:
        tgt_tbl = (await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == _fg_insert_tgt))).scalar_one_or_none()
        tgt_cols_q = await db.execute(
            select(CfgGenColumn).where(CfgGenColumn.table_code == _fg_insert_tgt).order_by(CfgGenColumn.order_index, CfgGenColumn.id)
        )
        tgt_col_contexts = [build_column_context(c) for c in tgt_cols_q.scalars().all()]
        tgt_form_cols = [c for c in tgt_col_contexts if c["show_in_form"]]
        tgt_sections  = list(dict.fromkeys(c["section_name"] for c in tgt_form_cols))
        ctx["modal_form_columns"]   = tgt_form_cols
        ctx["modal_ordered_sections"] = tgt_sections
        ctx["modal_table_code"]     = _fg_insert_tgt
        ctx["modal_display_name"]   = tgt_tbl.display_name if tgt_tbl else _fg_insert_tgt
    else:
        ctx["modal_form_columns"]     = form_columns_visible
        ctx["modal_ordered_sections"] = ordered_sections
        ctx["modal_table_code"]       = table_code
        ctx["modal_display_name"]     = table.display_name

    # ── HEAD_LINES: load lines table columns ──────────────────────────────────
    if form_type == 'HEAD_LINES' and lines_table_code:
        lt_result = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == lines_table_code))
        lines_table = lt_result.scalar_one_or_none()
        lc_result = await db.execute(
            select(CfgGenColumn)
            .where(CfgGenColumn.table_code == lines_table_code)
            .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
        )
        lines_columns = lc_result.scalars().all()
        lines_col_contexts = [build_column_context(c) for c in lines_columns]
        # Exclude head_id from the lines grid (it's set programmatically)
        lines_form_cols = [c for c in lines_col_contexts if c["show_in_form"] and c["column_code"] != "head_id"]
        ctx["lines_table"] = {
            "table_code":   lines_table_code,
            "table_name":   lines_table.table_name if lines_table else lines_table_code,
            "display_name": lines_table.display_name if lines_table else lines_table_code,
        }
        ctx["lines_table_code"]   = lines_table_code
        ctx["lines_class_name"]   = to_pascal_case(lines_table_code)
        ctx["lines_camel_name"]   = to_camel_case(lines_table_code)
        ctx["lines_kebab_name"]   = to_kebab_case(lines_table_code)
        ctx["lines_display_name"] = lines_table.display_name if lines_table else lines_table_code
        ctx["lines_form_columns"] = lines_form_cols
        # Head columns whose values are copied onto each line row at save
        ctx["link_columns"]       = getattr(table, 'link_columns', None) or []

    # ── HEAD_LINES: resolve N child collections (+ nested sub-tables) ─────────
    # Backward-compat: if child_collections is unset but lines_table_code is,
    # synthesize a single inline-grid child so legacy forms behave identically.
    if form_type == 'HEAD_LINES':
        raw_children = getattr(table, 'child_collections', None) or []
        if not raw_children and lines_table_code:
            raw_children = [{
                "code": "lines", "table": lines_table_code, "link_column": "head_id",
                "render": "inline_grid", "label": ctx.get("lines_display_name") or lines_table_code,
                "add_label": "+ Add Row",
            }]
        resolved_children = []
        for cc in raw_children:
            rc = await _resolve_child_collection(cc, db)
            if rc:
                resolved_children.append(rc)
        ctx["child_collections"] = resolved_children
        if getattr(table, 'link_columns', None):
            ctx["link_columns"] = table.link_columns
        ctx.setdefault("link_columns", getattr(table, 'link_columns', None) or [])

    # ── FILTER_GRID: Add-modal insert-table context (SELF or a separate TARGET) ──
    if form_type == 'FILTER_GRID':
        insert_mode   = (getattr(table, 'grid_insert_mode', None) or 'SELF').upper()
        insert_target = getattr(table, 'grid_insert_target', None) or ''
        if insert_mode == 'TARGET' and insert_target:
            it_res = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == insert_target))
            insert_tbl = it_res.scalar_one_or_none()
            ic_res = await db.execute(
                select(CfgGenColumn)
                .where(CfgGenColumn.table_code == insert_target)
                .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
            )
            insert_col_ctx  = [build_column_context(c) for c in ic_res.scalars().all()]
            insert_form_cols = [c for c in insert_col_ctx if c["show_in_form"]]
            _iseen  = list(dict.fromkeys(c["section_name"] for c in insert_form_cols))
            _isaved = (getattr(insert_tbl, 'section_order', None) or []) if insert_tbl else []
            _isaved_set = set(_isaved)
            insert_sections = [s for s in _isaved if s in set(_iseen)] + \
                              [s for s in _iseen if s not in _isaved_set]
            ctx["insert_kebab_name"] = to_kebab_case(insert_target)
            ctx["insert_columns"]    = insert_form_cols
            ctx["insert_sections"]   = insert_sections
        else:
            ctx["insert_kebab_name"] = kebab_name
            ctx["insert_columns"]    = ctx["form_columns"]
            ctx["insert_sections"]   = ordered_sections
        # Filters whose selected value seeds a field in the Add modal
        ctx["seed_filters"] = [
            {"code": c["column_code"], "lock": bool(c.get("filter_seed_lock")),
             "numeric": c["data_type"] in ("INTEGER", "NUMERIC")}
            for c in ctx["filter_columns"] if c.get("filter_seeds")
        ]

    generated_files = []
    errors = []

    # ── 1. SQL migration (skipped for variant and TABLE-source — they reuse existing tables) ─
    if not is_variant and not is_table_source:
        try:
            stmts = await _generate_sql_statements(db, table_code, db_table_name, col_contexts)
            if stmts:
                for stmt in stmts:
                    await db.execute(text(stmt))
                await db.commit()
                # Log migration
                full_sql = "\n".join(stmts)
                db.add(CfgGenMigration(
                    table_code=table_code,
                    migration_type="CREATE" if any("CREATE TABLE" in s for s in stmts) else "ALTER",
                    migration_sql=full_sql,
                    status="APPLIED",
                ))
                await db.commit()
                generated_files.append(f"DB: {db_table_name}")
        except Exception as e:
            errors.append(f"SQL migration failed: {e}")
            return {"success": False, "error": str(e), "files": generated_files}
    else:
        if is_variant:
            generated_files.append(f"DB: skipped (variant reuses {db_table_name})")
        else:
            # TABLE-SOURCE: auto-add any missing system columns to every source table
            _SYS_COLS = [
                ("tenant_id",  "INTEGER"),
                ("entity_id",  "INTEGER"),
                ("branch_id",  "INTEGER"),
                ("created_by", "INTEGER"),
                ("updated_by", "INTEGER"),
                ("created_at", "TIMESTAMPTZ DEFAULT now()"),
                ("updated_at", "TIMESTAMPTZ DEFAULT now()"),
            ]
            _patched: list = []
            for _tbl in source_tables:
                _existing = src_existing_cols.get(_tbl, set())
                for _col, _typ in _SYS_COLS:
                    if _col not in _existing:
                        try:
                            await db.execute(text(f"ALTER TABLE {_tbl} ADD COLUMN IF NOT EXISTS {_col} {_typ}"))
                            _existing.add(_col)
                            _patched.append(f"{_tbl}.{_col}")
                        except Exception as _e:
                            errors.append(f"Could not add {_col} to {_tbl}: {_e}")
            if _patched:
                await db.commit()
                generated_files.append(f"DB: patched system cols — {', '.join(_patched)}")
            else:
                generated_files.append(f"DB: skipped (TABLE source, system cols already present)")

    # ── 2. SQLAlchemy model (skipped for variant — router imports base model) ─
    if not is_variant:
        try:
            content = jinja_env.get_template("model.py.j2").render(**ctx)
            path = GENERATED_BE / "models" / f"{table_code}_model.py"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
            generated_files.append(f"backend/generated/models/{table_code}_model.py")
        except Exception as e:
            errors.append(f"Model generation failed: {e}")
    else:
        generated_files.append(f"Model: skipped (variant imports {base_class_name} from {base_table_code})")

    if is_backend_only:
        # Backend-only table: DB table + model only. No router or frontend pages.
        generated_files.append("Router: skipped (backend-only table)")
        generated_files.append("Frontend: skipped (backend-only table)")
    else:
        # ── 3. FastAPI router ─────────────────────────────────────────────────
        try:
            content = jinja_env.get_template("router.py.j2").render(**ctx)
            path = GENERATED_BE / "routers" / f"{table_code}_router.py"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
            generated_files.append(f"backend/generated/routers/{table_code}_router.py")
        except Exception as e:
            errors.append(f"Router generation failed: {e}")

        # ── 4. JSX List Page Base ─────────────────────────────────────────────
        # FILTER_GRID uses a self-contained grid (filters + table + modal CRUD)
        # in place of the standard list page.
        try:
            list_tmpl = ("form_filter_grid.jsx.j2" if form_type == 'FILTER_GRID'
                         else "batch_list.jsx.j2" if form_type == 'BATCH_GRID'
                         else "form_relation.jsx.j2" if form_type == 'RELATION'
                         else "list_page_base.jsx.j2")
            content = jinja_env.get_template(list_tmpl).render(**ctx)
            _fe_write(FRONTEND_DIR / "pages" / f"{class_name}ListPageBase.tsx", content,
                      generated_files, f"frontend/generated/pages/{class_name}ListPageBase.tsx [{list_tmpl}]")
        except Exception as e:
            errors.append(f"List page base generation failed: {e}")

        # ── 5. JSX Form Page Base ─────────────────────────────────────────────
        try:
            _FORM_TMPL_MAP = {
                'HEAD_LINES': "form_head_lines.jsx.j2" if (lines_table_code or ctx.get("child_collections")) else "form_page_base.jsx.j2",
                'WIZARD':     "form_wizard.jsx.j2",
                'TABBED':     "form_tabbed.jsx.j2",
                'SHUTTLE':    "form_shuttle.jsx.j2",
                'BATCH_GRID': "form_batch_grid.jsx.j2",
                'RELATION':   "form_relation.jsx.j2",
            }
            form_tmpl = _FORM_TMPL_MAP.get(form_type, "form_page_base.jsx.j2")
            content = jinja_env.get_template(form_tmpl).render(**ctx)
            _fe_write(FRONTEND_DIR / "pages" / f"{class_name}FormPageBase.tsx", content,
                      generated_files, f"frontend/generated/pages/{class_name}FormPageBase.tsx [{form_tmpl}]")
        except Exception as e:
            errors.append(f"Form page base generation failed: {e}")

        # ── 6. JS API Service ─────────────────────────────────────────────────
        try:
            api_tmpl = "api_service_head_lines.js.j2" if (form_type == 'HEAD_LINES' and (lines_table_code or ctx.get("child_collections"))) else "api_service.js.j2"
            content = jinja_env.get_template(api_tmpl).render(**ctx)
            _fe_write(FRONTEND_DIR / "services" / f"{camel_name}Api.ts", content,
                      generated_files, f"frontend/generated/services/{camel_name}Api.ts [{api_tmpl}]")
        except Exception as e:
            errors.append(f"API service generation failed: {e}")

        # ── 7. Extension stubs (only if they don't exist yet) ─────────────────
        _fe_write_if_missing(
            FRONTEND_DIR / "pages" / f"{class_name}ListPage.tsx",
            jinja_env.get_template("list_page_ext.jsx.j2").render(**ctx),
            generated_files,
            f"frontend/generated/pages/{class_name}ListPage.tsx (new)",
        )
        _fe_write_if_missing(
            FRONTEND_DIR / "pages" / f"{class_name}FormPage.tsx",
            jinja_env.get_template("form_page_ext.jsx.j2").render(**ctx),
            generated_files,
            f"frontend/generated/pages/{class_name}FormPage.tsx (new)",
        )

    # ── 8. Mark as generated ──────────────────────────────────────────────────
    from sqlalchemy import update
    await db.execute(
        update(CfgGenTable)
        .where(CfgGenTable.table_code == table_code)
        .values(is_generated=True)
    )
    await db.commit()

    # ── 8b. Generate child + nested sub-table forms (if HEAD_LINES) ───────────
    # Each child collection and each nested sub-table is a registered form and
    # needs its own model + router generated. Gather all table codes (deduped).
    if form_type == 'HEAD_LINES':
        _child_tcodes: list[str] = []
        def _gather_child_tables(ccs):
            for c in (ccs or []):
                if c["table_code"] not in _child_tcodes:
                    _child_tcodes.append(c["table_code"])
                _gather_child_tables(c.get("sub_tables"))
        _gather_child_tables(ctx.get("child_collections"))
        for _tc in _child_tcodes:
            try:
                await _generate_subtable(_tc, db, generated_files, errors)
            except Exception as e:
                errors.append(f"Child sub-table '{_tc}' generation failed: {e}")

    # ── 9. Regenerate routes.jsx (all generated tables) ──────────────────────
    try:
        await _regenerate_routes_jsx(db)
        generated_files.append("frontend/generated/routes.jsx")
    except Exception as e:
        errors.append(f"routes.jsx generation failed: {e}")

    return {
        "success": True,
        "files": generated_files,
        "errors": errors,
        "table_code": table_code,
        "db_table": db_table_name,
    }


async def _regenerate_routes_jsx(db: AsyncSession):
    """
    Rewrite frontend/src/generated/routes.jsx with ALL currently generated tables.
    Called after every generate — Vite HMR picks it up instantly.
    """
    result = await db.execute(
        select(CfgGenTable)
        .where(CfgGenTable.is_generated == True, CfgGenTable.is_active == True)  # noqa: E712
        .order_by(CfgGenTable.module_code, CfgGenTable.order_index)
    )
    # Exclude LINES sub-tables and backend-only tables — neither has standalone pages
    candidates = [
        t for t in result.scalars().all()
        if t.form_type != 'LINES' and not getattr(t, 'is_backend_only', False)
    ]
    # Only include forms whose page files actually exist on disk. is_generated is a
    # DB flag that can be True while the .tsx pages are absent (e.g. the generated
    # tree was cleared and the backend rebooted before regenerate_all.py ran, or a
    # form failed to generate). Importing a missing page hard-crashes Vite for the
    # whole app, so a form without its pages is skipped here rather than referenced.
    pages_dir = FRONTEND_DIR / "pages"
    tables, skipped = [], []
    for t in candidates:
        cn = to_pascal_case(t.table_code)
        if (pages_dir / f"{cn}ListPage.tsx").exists() and (pages_dir / f"{cn}FormPage.tsx").exists():
            tables.append(t)
        else:
            skipped.append(t.table_code)
    if skipped:
        import logging
        logging.getLogger(__name__).warning(
            "routes.tsx: skipped %d form(s) with is_generated=True but no page files "
            "(regenerate them to add): %s", len(skipped), ", ".join(skipped))

    lines = [
        "// AUTO-GENERATED by GFP Platform Generator",
        "// DO NOT EDIT — rewritten on every Generate action",
        "// Add new tables via Admin Panel → Table Designer → Generate",
        "",
    ]

    # Imports
    for t in tables:
        cn = to_pascal_case(t.table_code)
        lines.append(f"import {cn}ListPage from './pages/{cn}ListPage'")
        lines.append(f"import {cn}FormPage from './pages/{cn}FormPage'")

    lines.append("")
    lines.append("export const GENERATED_ROUTES = [")

    for t in tables:
        cn   = to_pascal_case(t.table_code)
        kb   = to_kebab_case(t.table_code)
        icon = t.icon or ""
        sbp  = getattr(t, 'save_button_position', None) or 'BOTTOM'
        lines += [
            "  {",
            f"    table_code:    '{t.table_code}',",
            f"    display_name:  '{t.display_name}',",
            f"    module_code:   '{t.module_code}',",
            f"    list_path:     '/forms/{kb}',",
            f"    form_base_path: '/forms/{kb}',",
            f"    save_button_position: '{sbp}',",
            f"    ListPage: {cn}ListPage,",
            f"    FormPage: {cn}FormPage,",
            "  },",
        ]

    lines.append("]")
    lines.append("")

    routes_path = FRONTEND_DIR / "routes.tsx"
    routes_path.parent.mkdir(parents=True, exist_ok=True)
    routes_path.write_text("\n".join(lines), encoding="utf-8")
    # drop the pre-TS routes.jsx if present
    old_routes = FRONTEND_DIR / "routes.jsx"
    if old_routes.exists():
        try:
            old_routes.unlink()
        except OSError:
            pass


async def regenerate_routes_only(db: AsyncSession):
    """Standalone function to regenerate routes.jsx — called when a form is toggled active/inactive."""
    await _regenerate_routes_jsx(db)
    return {"success": True, "message": "routes.jsx regenerated"}


async def _resolve_child_collection(cc: dict, db: AsyncSession) -> Optional[dict]:
    """Resolve one HEAD_LINES child-collection config entry into a template context dict
    (recursively resolving its nested sub_tables). Each child/sub is a registered
    cfg_gen_tables form, so its columns + own router already exist."""
    tcode = cc.get("table")
    if not tcode:
        return None
    t = (await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == tcode))).scalar_one_or_none()
    cols = (await db.execute(
        select(CfgGenColumn).where(CfgGenColumn.table_code == tcode).order_by(CfgGenColumn.order_index, CfgGenColumn.id)
    )).scalars().all()
    col_ctx = [build_column_context(c) for c in cols]
    form_cols = [c for c in col_ctx if c["show_in_form"] and c["column_code"] != "head_id"]
    subs = []
    for sc in (cc.get("sub_tables") or []):
        rs = await _resolve_child_collection(sc, db)
        if rs:
            subs.append(rs)
    return {
        "code":                   cc.get("code") or tcode,
        "table_code":             tcode,
        "link_column":            cc.get("link_column") or "head_id",
        "render":                 cc.get("render") or "inline_grid",
        "label":                  cc.get("label") or (t.display_name if t else tcode),
        "add_label":              cc.get("add_label") or "+ Add Row",
        "is_document_collection": bool(cc.get("is_document_collection")),
        "modal_size":             cc.get("modal_size") or "lg",
        "footer":                 cc.get("footer") or [],
        "kebab_name":             to_kebab_case(tcode),
        "camel_name":             to_camel_case(tcode),
        "class_name":             to_pascal_case(tcode),
        "display_name":           (t.display_name if t else tcode),
        "columns":                form_cols,
        "sub_tables":             subs,
    }


async def _generate_subtable(
    lines_table_code: str,
    db: AsyncSession,
    generated_files: list,
    errors: list,
) -> None:
    """
    Generate SQL table + SQLAlchemy model + FastAPI router for a LINES sub-table.
    Called automatically when generating a HEAD_LINES parent form.
    Does NOT generate JSX pages — lines are embedded inside the head form.
    """
    from sqlalchemy import update as sa_update

    lt_result = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == lines_table_code))
    lines_table = lt_result.scalar_one_or_none()
    if not lines_table:
        errors.append(f"Lines sub-table '{lines_table_code}' not found in cfg_gen_tables — skipped")
        return

    lc_result = await db.execute(
        select(CfgGenColumn)
        .where(CfgGenColumn.table_code == lines_table_code)
        .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
    )
    lines_columns = lc_result.scalars().all()
    col_ctxs = [build_column_context(c) for c in lines_columns]

    lines_source_type   = getattr(lines_table, 'source_type', None) or 'LIBRARY'
    lines_source_tables = getattr(lines_table, 'source_tables', None) or []
    lines_source_links  = getattr(lines_table, 'source_table_links', None) or {}
    lines_is_table_src  = lines_source_type == 'TABLE' and bool(lines_source_tables)
    db_table_name  = lines_source_tables[0] if lines_is_table_src else f"form_{lines_table_code}"
    lines_class    = to_pascal_case(lines_table_code)
    lines_camel    = to_camel_case(lines_table_code)
    lines_kebab    = to_kebab_case(lines_table_code)
    has_head_id    = any(c["column_code"] == "head_id" for c in col_ctxs)

    # Build source_table_groups for TABLE-source lines (needed by model/router templates)
    if lines_is_table_src:
        from collections import defaultdict
        src_existing_cols: dict = {}
        src_actual_cols: dict = {}
        for tbl in lines_source_tables:
            rows = (await db.execute(
                text("SELECT column_name FROM information_schema.columns WHERE table_name = :t ORDER BY ordinal_position"),
                {"t": tbl},
            )).fetchall()
            actual_names = [r[0] for r in rows]
            src_existing_cols[tbl] = set(actual_names)
            src_actual_cols[tbl] = {_safe_col(n): n for n in actual_names}
        for ctx_col in col_ctxs:
            src_tbl = ctx_col.get('source_table_name') or lines_source_tables[0]
            ctx_col['actual_db_name']    = src_actual_cols.get(src_tbl, {}).get(ctx_col['column_code'], ctx_col['column_code'])
            ctx_col['source_table_name'] = src_tbl
        _by_tbl: dict = defaultdict(list)
        seen_per: dict = defaultdict(set)
        for c in lines_columns:
            src_tbl = getattr(c, 'source_table', None) or lines_source_tables[0]
            if c.column_code in seen_per[src_tbl]:
                continue
            seen_per[src_tbl].add(c.column_code)
            ctx_col = build_column_context(c)
            ctx_col['actual_db_name']    = src_actual_cols.get(src_tbl, {}).get(c.column_code, c.column_code)
            ctx_col['source_table_name'] = src_tbl
            _by_tbl[src_tbl].append(ctx_col)
        source_table_groups = []
        for i, tbl in enumerate(lines_source_tables):
            tbl_existing = src_existing_cols.get(tbl, set())
            source_table_groups.append({
                'table_name':        tbl,
                'model_suffix':      to_pascal_case(tbl),
                'columns':           _by_tbl.get(tbl, []),
                'column_codes':      [c['column_code'] for c in _by_tbl.get(tbl, [])],
                'has_status':        'status' in tbl_existing,
                'has_parent_id':     'parent_id' in tbl_existing,
                'has_record_number': 'record_number' in tbl_existing,
                'fk_column':         lines_source_links.get(tbl) if i > 0 else None,
            })
        primary_existing = src_existing_cols.get(lines_source_tables[0], set())
    else:
        source_table_groups = []
        primary_existing = None
        for ctx_col in col_ctxs:
            ctx_col['actual_db_name'] = ctx_col['column_code']

    ctx = {
        "table": {
            "table_code":     lines_table_code,
            "table_name":     lines_table.table_name,
            "display_name":   lines_table.display_name,
            "module_code":    lines_table.module_code,
            "workflow_code":  None,
            "number_prefix":  lines_table_code.upper(),
            "db_table_name":  db_table_name,
            "form_type":      "LINES",
            "is_transaction": False,
            "source_type":    lines_source_type,
            "source_tables":  lines_source_tables,
            "is_table_source": lines_is_table_src,
            "display_sql":    getattr(lines_table, 'display_sql', None),
        },
        "class_name":           lines_class,
        "camel_name":           lines_camel,
        "kebab_name":           lines_kebab,
        "columns":              col_ctxs,
        "list_columns":         [c for c in col_ctxs if c["show_in_list"]],
        "form_columns":         [c for c in col_ctxs if c["show_in_form"]],
        "has_head_id_col":      has_head_id,
        "is_table_source":      lines_is_table_src,
        "source_table_groups":  source_table_groups,
        "src_has_status":       primary_existing is None or 'status' in (primary_existing or set()),
        "src_has_record_number": primary_existing is None or 'record_number' in (primary_existing or set()),
        # Stub lines-of-lines vars (unused for LINES type)
        "lines_table":          None,
        "lines_table_code":     None,
        "lines_class_name":     None,
        "lines_camel_name":     None,
        "lines_kebab_name":     None,
        "lines_display_name":   None,
        "lines_form_columns":   [],
    }

    # ── SQL migration ────────────────────────────────────────────────────
    if lines_is_table_src:
        # TABLE-SOURCE lines: auto-add any missing system columns to the source table
        _SYS_COLS = [
            ("tenant_id",  "INTEGER"),
            ("entity_id",  "INTEGER"),
            ("branch_id",  "INTEGER"),
            ("created_by", "INTEGER"),
            ("updated_by", "INTEGER"),
            ("created_at", "TIMESTAMPTZ DEFAULT now()"),
            ("updated_at", "TIMESTAMPTZ DEFAULT now()"),
        ]
        _patched: list = []
        for _tbl in lines_source_tables:
            _existing = src_existing_cols.get(_tbl, set())
            for _col, _typ in _SYS_COLS:
                if _col not in _existing:
                    try:
                        await db.execute(text(f"ALTER TABLE {_tbl} ADD COLUMN IF NOT EXISTS {_col} {_typ}"))
                        _existing.add(_col)
                        _patched.append(f"{_tbl}.{_col}")
                    except Exception as _e:
                        errors.append(f"Could not add {_col} to {_tbl}: {_e}")
        if _patched:
            await db.commit()
            generated_files.append(f"DB: patched system cols on lines table — {', '.join(_patched)}")
        else:
            generated_files.append(f"DB: skipped (lines reuses {db_table_name}, system cols present)")
    else:
        try:
            stmts = await _generate_sql_statements(db, lines_table_code, db_table_name, col_ctxs)
            if stmts:
                for stmt in stmts:
                    await db.execute(text(stmt))
                await db.commit()
                db.add(CfgGenMigration(
                    table_code=lines_table_code,
                    migration_type="CREATE" if any("CREATE TABLE" in s for s in stmts) else "ALTER",
                    migration_sql="\n".join(stmts),
                    status="APPLIED",
                ))
                await db.commit()
                generated_files.append(f"DB: {db_table_name} (lines)")
        except Exception as e:
            errors.append(f"Lines SQL migration failed: {e}")
            return   # don't attempt model/router if DB failed

    # ── SQLAlchemy model ─────────────────────────────────────────────────
    try:
        content = jinja_env.get_template("model.py.j2").render(**ctx)
        path = GENERATED_BE / "models" / f"{lines_table_code}_model.py"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        generated_files.append(f"backend/generated/models/{lines_table_code}_model.py")
    except Exception as e:
        errors.append(f"Lines model generation failed: {e}")

    # ── FastAPI router (with head_id filter + DELETE) ────────────────────
    try:
        content = jinja_env.get_template("router.py.j2").render(**ctx)
        path = GENERATED_BE / "routers" / f"{lines_table_code}_router.py"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        generated_files.append(f"backend/generated/routers/{lines_table_code}_router.py")
    except Exception as e:
        errors.append(f"Lines router generation failed: {e}")

    # ── Mark lines table as generated ────────────────────────────────────
    await db.execute(
        sa_update(CfgGenTable)
        .where(CfgGenTable.table_code == lines_table_code)
        .values(is_generated=True)
    )
    await db.commit()


def _write_if_missing(path: Path, content: str, files: list, label: str):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        files.append(label)


def _fe_drop_stale(path: Path):
    """Remove any stale old-extension sibling (.jsx/.js) of a generated TS(X) file."""
    for old_ext in (".jsx", ".js"):
        old = path.with_suffix(old_ext)
        if old != path and old.exists():
            try:
                old.unlink()
            except OSError:
                pass


def _fe_strip_nocheck(content: str) -> str:
    """Drop a leading // @ts-nocheck line if a template still carries one — generated
    frontend code is now genuinely typed and participates in the tsc gate."""
    stripped = content.lstrip("﻿")
    if stripped.startswith("// @ts-nocheck"):
        nl = stripped.find("\n")
        return stripped[nl + 1:] if nl != -1 else ""
    return content


def _fe_write(path: Path, content: str, files: list, label: str):
    """Write a generated frontend file as genuinely-typed TypeScript (no @ts-nocheck),
    and delete any stale old-extension sibling from a pre-TS generation."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(_fe_strip_nocheck(content), encoding="utf-8")
    _fe_drop_stale(path)
    files.append(label)


def _fe_write_if_missing(path: Path, content: str, files: list, label: str):
    """Extension stubs: drop stale old-extension sibling, then write only if the TS file is absent."""
    _fe_drop_stale(path)
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(_fe_strip_nocheck(content), encoding="utf-8")
        files.append(label)


async def _generate_sql_statements(
    db: AsyncSession,
    table_code: str,
    db_table_name: str,
    col_contexts: list,
) -> list[str]:
    """
    Returns a LIST of individual SQL statements to execute one by one.
    Returns empty list if nothing to do.
    This avoids asyncpg's restriction on multiple commands in one call.
    """
    exists_result = await db.execute(text(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables "
        "WHERE table_name = :t AND table_schema = 'public')"
    ), {"t": db_table_name})
    table_exists = exists_result.scalar()

    if not table_exists:
        # Single CREATE TABLE statement
        col_defs = []
        col_defs.append("    id SERIAL PRIMARY KEY")
        col_defs.append("    row_id UUID NOT NULL DEFAULT gen_random_uuid()")
        col_defs.append("    record_number VARCHAR(50) UNIQUE")
        for col in col_contexts:
            parts = [f"    {col['column_code']} {col['sql_type']}"]
            if col["fk_ref"]:
                parts.append(f"REFERENCES {col['fk_ref']}")
            if col["is_required"]:
                parts.append("NOT NULL")
            col_defs.append(" ".join(parts))
        col_defs.append("    status VARCHAR(30) DEFAULT 'DRAFT'")
        col_defs.append("    tenant_id INTEGER")
        col_defs.append("    entity_id INTEGER")
        col_defs.append("    branch_id INTEGER")
        col_defs.append("    created_by INTEGER")
        col_defs.append("    updated_by INTEGER")
        col_defs.append("    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()")
        col_defs.append("    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()")
        create_sql = f"CREATE TABLE {db_table_name} (\n" + ",\n".join(col_defs) + "\n)"
        return [create_sql]
    else:
        # One ALTER TABLE per new column — asyncpg requires them separately
        existing_cols_result = await db.execute(text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = :t AND table_schema = 'public'"
        ), {"t": db_table_name})
        existing_cols = {row[0] for row in existing_cols_result.all()}

        stmts = []
        for col in col_contexts:
            safe_code = _safe_col(col["column_code"])
            if safe_code not in existing_cols:
                stmt = (
                    f"ALTER TABLE {db_table_name} "
                    f"ADD COLUMN IF NOT EXISTS {safe_code} {col['sql_type']}"
                )
                if col["fk_ref"]:
                    stmt += f" REFERENCES {col['fk_ref']}"
                stmts.append(stmt)
        return stmts


# Keep the old name as an alias for backward compatibility (returns joined string for preview)
async def _generate_sql_migration(
    db: AsyncSession,
    table_code: str,
    db_table_name: str,
    col_contexts: list,
) -> Optional[str]:
    stmts = await _generate_sql_statements(db, table_code, db_table_name, col_contexts)
    return "\n".join(stmts) if stmts else None


async def preview_sql(table_code: str, db: AsyncSession) -> str:
    """Return what SQL would be generated without running it."""
    t_result = await db.execute(select(CfgGenTable).where(CfgGenTable.table_code == table_code))
    table = t_result.scalar_one_or_none()
    if not table:
        return "-- Table not found"

    c_result = await db.execute(
        select(CfgGenColumn)
        .where(CfgGenColumn.table_code == table_code)
        .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
    )
    columns = c_result.scalars().all()
    col_contexts = [build_column_context(c) for c in columns]
    db_table_name = f"form_{table_code}"
    stmts = await _generate_sql_statements(db, table_code, db_table_name, col_contexts)
    if not stmts:
        return f"-- Table '{db_table_name}' is already up to date"
    return "\n".join(stmts)
