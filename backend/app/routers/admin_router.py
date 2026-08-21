from __future__ import annotations
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_
from pydantic import BaseModel, Field, field_validator
import httpx
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.config import settings
from app.models.config_models import (
    CfgGenTable, CfgGenColumn, CfgGenMigration,
    CfgWorkflow, CfgModule, CfgCustomMaster,
)

router = APIRouter(prefix="/admin", tags=["Admin"])


BUILTIN_MASTER_TABLES = [
    {"code": "financial_years", "name": "Financial Years",  "group": "Core"},
    {"code": "departments",     "name": "Departments",       "group": "Core"},
    {"code": "offices",         "name": "Offices",           "group": "Core"},
    {"code": "budget_heads",    "name": "Budget Heads",      "group": "Core"},
    {"code": "app_users",       "name": "Users",             "group": "Core"},
    {"code": "roles",           "name": "Roles",             "group": "Core"},
    {"code": "countries",       "name": "Countries",         "group": "Geographic"},
    {"code": "states",          "name": "States / UTs",      "group": "Geographic"},
    {"code": "cities",          "name": "Cities",            "group": "Geographic"},
]


# ─── Schemas ──────────────────────────────────────────────────────────────────

class TableCreate(BaseModel):
    table_code:        str
    table_name:        str
    display_name:      str
    module_code:       str
    icon:              Optional[str]  = None
    workflow_code:     Optional[str]  = None
    number_prefix:     Optional[str]  = None
    order_index:       int            = 0
    form_type:         str            = 'SINGLE'   # SINGLE | HEAD_LINES | VARIANT
    form_kind:         str            = 'TRANSACTION'  # MASTER | TRANSACTION | REPORT
    show_document_panel: bool         = True         # false = hide DocChecklistPanel (defaults off for MASTER via UI)
    lines_table_code:  Optional[str]  = None        # used when form_type=HEAD_LINES
    link_columns:      Optional[list] = None        # HEAD_LINES: head columns copied onto each line
    batch_config:      Optional[dict] = None        # BATCH_GRID: batch+lines single-table config
    relation_config:   Optional[dict] = None        # RELATION: 1..5 levels mapped onto source table FK columns
    line_entry_mode:   Optional[str]  = None        # BATCH_GRID / HEAD_LINES: 'MODAL' (default) | 'INLINE'
    child_collections: Optional[list] = None        # HEAD_LINES: N child collections + nested sub-tables
    base_table_code:   Optional[str]  = None        # used when form_type=VARIANT
    fixed_filters:     Optional[dict] = None        # used when form_type=VARIANT e.g. {"transaction_type": "RECEIPT"}
    is_backend_only:   bool           = False       # table only — no form UI or router generated
    is_transaction:    bool           = False
    t_code_id:         Optional[int]  = None
    doc_series_id:     Optional[int]  = None
    # ── FILTER_GRID layout config ─────────────────────────────────────────────
    grid_query_mode:   Optional[str]  = None         # STRUCTURED | RAW_SQL
    grid_raw_sql:      Optional[str]  = None
    grid_empty_state:  Optional[str]  = None         # SHOW_ALL | BLANK | PROMPT
    grid_apply_mode:   Optional[str]  = None         # LIVE | BUTTON
    grid_add_visible:  Optional[bool] = None
    grid_page_size:    Optional[int]  = None
    grid_insert_mode:   Optional[str] = None          # SELF | TARGET
    grid_insert_target: Optional[str] = None          # target table_code when mode=TARGET
    grid_add_position:  Optional[str] = None          # FILTER_RIGHT|FILTER_LEFT|ABOVE_TABLE|TABLE_RIGHT
    # ── FILTER_GRID: Search/Clear button config ───────────────────────────────
    grid_search_label:    Optional[str]  = None
    grid_clear_label:     Optional[str]  = None
    grid_search_color:    Optional[str]  = None
    grid_search_style:    Optional[str]  = None
    grid_display_columns: Optional[list] = None
    source_type:        Optional[str]  = None   # LIBRARY | TABLE
    source_tables:      Optional[list] = None   # list of tb_ table names
    source_table_links: Optional[dict] = None   # {table_name: fk_column} for secondary tables
    display_sql:        Optional[str]  = None   # single SQL; returned columns populate display-only fields by code
    step_save_mode:     Optional[str]  = None   # STEP | FINAL (WIZARD/TABBED: save per step vs final Save button only)


class OrderUpdate(BaseModel):
    order_index: int


class SectionOrderIn(BaseModel):
    section_order: list


class ColumnCreate(BaseModel):
    column_code:         str

    @field_validator('column_code')
    @classmethod
    def sanitize_column_code(cls, v: str) -> str:
        import re
        return re.sub(r'[^a-z0-9_]', '_', v.lower().strip())
    column_label:        str
    data_type:           str
    is_required:         bool            = False
    is_nullable:         bool            = True
    default_value:       Optional[str]   = None
    ref_type:            Optional[str]   = None
    ref_target:          Optional[str]   = None
    ref_filter:          Optional[str]   = None
    ref_display_fields:  Optional[str]   = None
    static_options:      Optional[list]  = None
    ref_config:          Optional[dict]  = None
    show_in_list:        bool            = False
    show_in_form:        bool            = True
    is_list_filter:      bool            = False
    filter_operator:     Optional[str]   = None      # EQ|LIKE|BETWEEN|IN|GTE|LTE
    filter_option_source: Optional[str]  = None      # MASTER|STATIC|QUERY
    filter_option_sql:   Optional[str]   = None       # SELECT for QUERY-source filter options
    filter_seeds:        Optional[bool]  = None       # value seeds this field in Add modal
    filter_seed_lock:    Optional[bool]  = None       # seeded field read-only in Add modal
    section_name:        Optional[str]   = None
    help_text:           Optional[str]   = None
    placeholder:         Optional[str]   = None
    col_span:            int             = 2
    pad_length:          Optional[int]   = None   # zero-pad numeric text codes on blur
    hide_empty_option:   Optional[bool]  = None   # suppress "— Select —" on STATIC / BOOLEAN dropdowns
    order_index:         int             = 0
    code_snippet:        Optional[str]   = None
    is_multi_select:     bool            = False
    is_shuttle_field:    bool            = False
    lookup_limit:        Optional[int]   = None
    is_encrypted:        bool            = False
    is_readonly:         bool            = False
    char_case:           Optional[str]   = None
    lov_mapping:         Optional[dict]  = None
    group_code:          Optional[str]   = None   # composite group identifier
    group_label:         Optional[str]   = None   # shared label shown above the group row
    sub_width:           Optional[str]   = None   # CSS width of this sub-field ("80px", "flex-1", …)
    exclude_from_save:   bool            = False  # strip this field from the submit payload (display-only)
    display_sql:         Optional[str]   = None   # SQL run on GET to inject computed value for display-only fields
    field_icon:          Optional[str]   = None   # Lucide icon name shown in the field label (e.g. "Tag", "UserCircle")
    ui_widget:           Optional[str]   = None   # EMAIL|MOBILE|URL|PASSWORD|COLOR|DATETIME|TIME|RANGE|TOGGLE|RADIO
    source_table:        Optional[str]   = None   # tb_ table this column comes from (TABLE-source forms)|CHECKBOX
    list_wrap:           bool            = True   # wrap long cell text in the list
    bool_true_label:     Optional[str]   = None   # BOOLEAN col: text shown when true
    bool_false_label:    Optional[str]   = None   # BOOLEAN col: text shown when false
    # ── Masking ──────────────────────────────────────────────────────────────
    mask_type:           Optional[str]   = None   # PAN|AADHAAR|GSTIN|IFSC|MOBILE|PINCODE|ACCOUNT|CUSTOM|NONE
    mask_pattern:        Optional[str]   = None   # token pattern for CUSTOM (9=digit, A=letter, *=alnum)
    data_mask_mode:      Optional[str]   = None   # NONE|LAST|FIRST|MIDDLE|FULL — privacy mask on list + detail
    data_mask_visible:   Optional[int]   = None   # chars kept visible
    data_mask_char:      Optional[str]   = None   # fill char (default •)


# ─── Lookup endpoints ──────────────────────────────────────────────────────────

@router.get("/modules")
async def list_modules(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        select(CfgModule)
        .where(CfgModule.is_active == True)
        .order_by(CfgModule.order_index, CfgModule.module_code)
    )
    return [
        {"module_code": m.module_code, "module_name": m.module_name, "icon": m.icon}
        for m in result.scalars().all()
    ]


@router.get("/master-tables")
async def list_master_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Master tables offered as reference targets to Field Library and Form Designer.

    Source of truth is now the `master_*` physical tables (managed via DB Designer +
    Form Designer with form_kind=MASTER). We also surface any legacy ref_target values
    already referenced by cfg_gen_columns so existing forms don't lose their master,
    and the admin-managed custom-masters registry — but the hard-coded BUILTIN list
    is dropped in favour of scanning the database.
    """
    from sqlalchemy import text as _text
    # 1) master_ tables from information_schema (the primary source now).
    # Plain `master_%` — the `_` matches any single char, but every table that begins
    # with those seven characters is a master by our convention, so this is safe.
    master_rows = (await db.execute(_text(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name LIKE 'master_%' "
        "ORDER BY table_name"
    ))).all()
    master_prefixed = [
        {"code": r[0], "name": r[0].replace("master_", "").replace("_", " ").title(), "group": "Master"}
        for r in master_rows
    ]

    # 2) Core masters — legacy tables that predate the master_ prefix (financial_years,
    #    departments, offices, countries, states, cities, transaction codes). They stay
    #    under their original names and appear here in a dedicated "Core" group.
    from app.routers.db_designer_router import CORE_MASTER_TABLES as _CORE
    core = [
        {"code": c, "name": c.replace("_", " ").title(), "group": "Core"}
        for c in sorted(_CORE)
    ]

    # 3) Legacy: any other non-master_ tables already referenced by cfg_gen_columns.ref_target.
    #    Kept in the dropdown so existing forms remain valid until they are migrated to master_.
    used = (await db.execute(_text(
        "SELECT DISTINCT ref_target FROM cfg_gen_columns "
        "WHERE ref_type='MASTER' AND ref_target IS NOT NULL"
    ))).scalars().all()
    legacy = [
        {"code": c, "name": c.replace("_", " ").title(), "group": "Legacy"}
        for c in sorted({u for u in used if u and not u.startswith("master_") and u not in _CORE})
    ]

    # 3) Custom masters (cfg_custom_masters registry)
    custom_result = await db.execute(
        select(CfgCustomMaster).where(CfgCustomMaster.is_active == True).order_by(CfgCustomMaster.master_name)
    )
    custom = [
        {"code": m.table_name, "name": m.master_name, "group": "Custom"}
        for m in custom_result.scalars().all()
    ]

    return core + master_prefixed + legacy + custom


async def _remember_label_pairs(db: AsyncSession, raw_label: object, source_locale: str = "en") -> None:
    """
    If `raw_label` is a JSON-dict-string like '{"en":"Vendor","hi":"विक्रेता"}',
    upsert every (source_locale → other_locale) pair into cfg_translation_memory
    as source='human'. Silent no-op on plain strings, malformed JSON, or DB
    errors — memory is a convenience, never a hard dependency of the caller.
    """
    if not isinstance(raw_label, str):
        return
    s = raw_label.strip()
    if not (s.startswith("{") and s.endswith("}")):
        return
    try:
        import json
        d = json.loads(s)
    except Exception:
        return
    if not isinstance(d, dict):
        return
    src = (d.get(source_locale) or "").strip()
    if not src:
        return
    from sqlalchemy import text as _text
    for loc, val in d.items():
        if loc == source_locale or not isinstance(val, str):
            continue
        tgt = val.strip()
        if not tgt:
            continue
        try:
            # Change-detected upsert: only bump use_count when the target text
            # actually differs from what's already stored. Saves of an unchanged
            # field become a true no-op instead of inflating the counter.
            await db.execute(_text(
                "INSERT INTO cfg_translation_memory (source_locale, target_locale, source_text, target_text, source) "
                "VALUES (:sl, :tl, :st, :tt, 'human') "
                "ON CONFLICT (source_locale, target_locale, source_text) DO UPDATE "
                "  SET target_text  = EXCLUDED.target_text, "
                "      source       = 'human', "
                "      use_count    = cfg_translation_memory.use_count "
                "                   + CASE WHEN cfg_translation_memory.target_text = EXCLUDED.target_text THEN 0 ELSE 1 END, "
                "      last_used_at = CASE WHEN cfg_translation_memory.target_text = EXCLUDED.target_text "
                "                          THEN cfg_translation_memory.last_used_at ELSE NOW() END"
            ), {"sl": source_locale, "tl": loc, "st": src, "tt": tgt})
        except Exception:
            pass    # never break the save because of a memory hiccup
    try:
        await db.commit()
    except Exception:
        pass


@router.get("/field-library")
async def list_field_library(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from app.models.config_models import CfgFieldLibrary
    result = await db.execute(select(CfgFieldLibrary).order_by(CfgFieldLibrary.order_hint))
    return [_flib_to_dict(f) for f in result.scalars().all()]


@router.post("/field-library", status_code=201)
async def create_field_library(
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from app.models.config_models import CfgFieldLibrary
    exists = await db.execute(
        select(CfgFieldLibrary).where(CfgFieldLibrary.field_code == payload.get("field_code"))
    )
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Field code '{payload.get('field_code')}' already exists")
    fld = CfgFieldLibrary(**{k: v for k, v in payload.items() if k != "id"})
    db.add(fld)
    await db.commit()
    await db.refresh(fld)
    await _remember_label_pairs(db, fld.field_label)
    return _flib_to_dict(fld)


@router.put("/field-library/{field_id}")
async def update_field_library(
    field_id: int,
    payload: dict,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from app.models.config_models import CfgFieldLibrary
    result = await db.execute(select(CfgFieldLibrary).where(CfgFieldLibrary.id == field_id))
    fld = result.scalar_one_or_none()
    if not fld:
        raise HTTPException(404, "Field not found")
    for k, v in payload.items():
        if k not in ("id", "field_code", "created_at") and hasattr(fld, k):
            setattr(fld, k, v)
    await db.commit()
    await db.refresh(fld)
    await _remember_label_pairs(db, fld.field_label)
    return _flib_to_dict(fld)


def _flib_to_dict(f) -> dict:
    return {
        "id":                  f.id,
        "field_code":          f.field_code,
        "field_label":         f.field_label,
        "data_type":           f.data_type,
        "ref_type":            f.ref_type,
        "ref_target":          f.ref_target,
        "ref_filter":          f.ref_filter,
        "ref_display_fields":  f.ref_display_fields,
        "static_options":      f.static_options,
        "is_required":         f.is_required,
        "show_in_list":        f.show_in_list,
        "show_in_form":        f.show_in_form if f.show_in_form is not None else True,
        "is_common_field":     f.is_common_field,
        "default_value":       f.default_value,
        "category":            f.category,
        "order_hint":          f.order_hint,
        "help_text":           f.help_text,
        "ui_widget":           getattr(f, 'ui_widget', None) or None,
    }


# ─── Source Table browser (for TABLE-source forms) ───────────────────────────

@router.get("/source-tables")
async def get_source_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return all non-cfg_ tables with columns (from information_schema) for table-source form building
    (form tables `tb_*`, master tables, and any relational tables — everything except platform config tables)."""
    from sqlalchemy import text
    result = await db.execute(text("""
        SELECT c.table_name, c.column_name, c.data_type, c.is_nullable, c.column_default
        FROM information_schema.columns c
        JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND c.table_name NOT LIKE 'cfg\\_%%'
          AND c.column_name NOT IN (
              -- Truly system columns — never business fields.
              -- `is_active` is intentionally NOT here so masters can expose it as a form field
              -- (rendered as Active/Inactive via bool_true_label/bool_false_label on the column).
              'id','row_id','tenant_id','entity_id','branch_id',
              'created_at','updated_at','created_by','updated_by',
              'parent_id','status','record_number'
          )
        ORDER BY c.table_name, c.ordinal_position
    """))
    rows = result.fetchall()

    PG_TYPE_MAP = {
        'integer': 'INTEGER', 'bigint': 'INTEGER', 'smallint': 'INTEGER',
        'numeric': 'NUMERIC', 'decimal': 'NUMERIC',
        'double precision': 'NUMERIC', 'real': 'NUMERIC',
        'boolean': 'BOOLEAN',
        'date': 'DATE',
        'character varying': 'VARCHAR', 'character': 'VARCHAR',
        'text': 'TEXT',
    }

    tables: dict = {}
    for row in rows:
        tname = row.table_name
        if tname not in tables:
            tables[tname] = {"table_name": tname, "columns": []}
        pg = row.data_type.lower()
        if 'timestamp' in pg:
            dt = 'TIMESTAMP'
        else:
            dt = PG_TYPE_MAP.get(pg, 'VARCHAR')
        tables[tname]["columns"].append({
            "column_name":     row.column_name,
            "data_type":       dt,
            "is_nullable":     row.is_nullable == 'YES',
            "column_default":  row.column_default,
        })

    return list(tables.values())


# ─── Table CRUD ───────────────────────────────────────────────────────────────

@router.get("/tables")
async def list_tables(
    include_lines: bool = False,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    # Exclude LINES sub-tables — they are managed through the parent HEAD form.
    # include_lines=true keeps them (used by the Child Collections picker, which
    # selects LINES/backend-only tables as children).
    # Deterministic order: module, then admin-set order_index, then a stable
    # tiebreaker (display_name, id) so forms sharing an order_index never reshuffle
    # when a row is UPDATEd (e.g. on regenerate). Without the tiebreaker, tied rows
    # come back in heap order, which changes after any write.
    q = select(CfgGenTable).order_by(
        CfgGenTable.module_code,
        CfgGenTable.order_index,
        CfgGenTable.display_name,
        CfgGenTable.id,
    )
    if not include_lines:
        q = q.where(or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'))
    result = await db.execute(q)
    tables = result.scalars().all()
    out = []
    for t in tables:
        # count columns
        col_result = await db.execute(
            select(CfgGenColumn).where(CfgGenColumn.table_code == t.table_code)
        )
        cols = col_result.scalars().all()
        out.append({
            "id":               t.id,
            "table_code":       t.table_code,
            "table_name":       t.table_name,
            "display_name":     t.display_name,
            "module_code":      t.module_code,
            "icon":             t.icon,
            "workflow_code":    t.workflow_code,
            "number_prefix":    t.number_prefix,
            "is_generated":     t.is_generated,
            "is_active":        t.is_active,
            "is_backend_only":        getattr(t, 'is_backend_only', False),
            "save_button_position":   getattr(t, 'save_button_position', 'BOTTOM'),
            "order_index":      t.order_index,
            "form_type":        t.form_type if t.form_type else 'SINGLE',
            # Kind is needed by the Form Designer list to filter Masters/Transactions/Reports.
            "form_kind":        (getattr(t, 'form_kind', None) or 'TRANSACTION').upper(),
            "source_type":      getattr(t, 'source_type', None) or 'LIBRARY',
            "source_tables":    getattr(t, 'source_tables', None) or [],
            "lines_table_code": t.lines_table_code,
            "base_table_code":  t.base_table_code,
            "fixed_filters":    t.fixed_filters or {},
            "column_count":     len(cols),
            "created_at":       t.created_at.isoformat() if t.created_at else None,
        })
    return out


@router.post("/tables", status_code=201)
async def create_table(
    payload: TableCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    # Check code not already used
    exists = await db.execute(
        select(CfgGenTable).where(CfgGenTable.table_code == payload.table_code)
    )
    if exists.scalar_one_or_none():
        raise HTTPException(400, f"Table code '{payload.table_code}' already exists")

    # For HEAD_LINES: auto-derive lines_table_code before saving
    data = payload.model_dump()
    if data.get('form_type') == 'HEAD_LINES':
        data['lines_table_code'] = f"{data['table_code']}_lines"
    # Empty string → None so the form starts as "save only" (no workflow)
    if not data.get('workflow_code'):
        data['workflow_code'] = None

    # MASTER kind: enforce the underlying table starts with 'master_' so masters are
    # visually distinct from transaction tables (`form_*`) and lookups (`tb_*`).
    # For LIBRARY source, the generator emits `master_<code>` (see engine.py) — we
    # only need to validate here that the chosen source_table is master_-prefixed
    # when the admin points at an existing physical table.
    if (data.get('form_kind') or 'TRANSACTION').upper() == 'MASTER':
        if (data.get('source_type') or 'LIBRARY').upper() == 'TABLE':
            srcs = data.get('source_tables') or []
            if not srcs:
                raise HTTPException(400, "MASTER kind requires a source table when source_type is TABLE")
            for s in srcs:
                if not str(s).lower().startswith('master_'):
                    raise HTTPException(
                        400,
                        f"Master forms must point at tables that start with 'master_'. Table '{s}' does not — rename it in DB Designer first."
                    )

    table = CfgGenTable(**data)
    db.add(table)
    await db.commit()
    await db.refresh(table)

    # ── BATCH_GRID: inject the self-referencing parent_id column up front ──
    if table.form_type == 'BATCH_GRID':
        db.add(CfgGenColumn(
            table_code=table.table_code, column_code='parent_id',
            column_label='Batch Reference', data_type='INTEGER',
            ref_type='FORM', ref_target=table.table_code,
            is_required=False, is_nullable=True,
            show_in_form=False, show_in_list=False, order_index=0,
        ))
        await db.commit()

    # ── Auto-add common fields from field library (HEAD fields only; skip for variants) ──────
    if table.base_table_code:
        # VARIANT form — columns come from the base table at generation time; skip auto-add
        return _table_to_dict(table)

    if table.form_type in ('FILTER_GRID', 'BATCH_GRID'):
        # Grid / batch forms start clean — admin chooses columns. BATCH_GRID is a
        # single head+line table, so columns must stay nullable (a row is head XOR line).
        return _table_to_dict(table)

    # ── HEAD_LINES: auto-create the lines sub-table ───────────────────────
    # Must run regardless of source_type (TABLE or LIBRARY)
    if table.form_type == 'HEAD_LINES' and table.lines_table_code:
        lines_code = table.lines_table_code
        existing_lines = await db.execute(
            select(CfgGenTable).where(CfgGenTable.table_code == lines_code)
        )
        if not existing_lines.scalar_one_or_none():
            lines_tbl = CfgGenTable(
                table_code=lines_code,
                table_name=f"{table.display_name} Lines",
                display_name=f"{table.display_name} Lines",
                module_code=table.module_code,
                form_type='LINES',
                number_prefix=f"{(table.number_prefix or table.table_code.upper())}-LN"[:50],
                is_generated=False,
                is_active=True,
                order_index=0,
            )
            db.add(lines_tbl)
            await db.flush()
            # Auto-inject head_id FK column so SQL generation creates the FK automatically
            db.add(CfgGenColumn(
                table_code=lines_code,
                column_code='head_id',
                column_label='Head Reference',
                data_type='INTEGER',
                ref_type='FORM',
                ref_target=table.table_code,
                is_required=True,
                is_nullable=False,
                show_in_form=False,
                show_in_list=False,
                order_index=0,
            ))
            await db.commit()

    # ── Auto-add common fields from field library (LIBRARY-source forms only) ──
    if getattr(table, 'source_type', 'LIBRARY') != 'TABLE':
        from app.models.config_models import CfgFieldLibrary
        lib_result = await db.execute(
            select(CfgFieldLibrary)
            .where(CfgFieldLibrary.is_common_field == True)  # noqa: E712
            .order_by(CfgFieldLibrary.order_hint)
        )
        common_fields = lib_result.scalars().all()
        for idx, fld in enumerate(common_fields):
            db.add(CfgGenColumn(
                table_code=table.table_code,
                column_code=fld.field_code,
                column_label=fld.field_label,
                data_type=fld.data_type,
                ref_type=fld.ref_type,
                ref_target=fld.ref_target,
                is_required=fld.is_required,
                show_in_list=fld.show_in_list,
                show_in_form=True,
                order_index=idx,
            ))
        if common_fields:
            await db.commit()

    return _table_to_dict(table)


@router.get("/tables/{table_code}")
async def get_table(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    col_result = await db.execute(
        select(CfgGenColumn)
        .where(CfgGenColumn.table_code == table_code)
        .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
    )
    cols = col_result.scalars().all()
    d = _table_to_dict(t)
    d["columns"] = [_col_to_dict(c) for c in cols]
    return d


@router.put("/tables/{table_code}")
async def update_table(
    table_code: str,
    payload: TableCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    # MASTER kind: same source_table master_ guard as create.
    if (payload.form_kind or 'TRANSACTION').upper() == 'MASTER':
        if (payload.source_type or 'LIBRARY').upper() == 'TABLE':
            srcs = payload.source_tables or []
            if not srcs:
                raise HTTPException(400, "MASTER kind requires a source table when source_type is TABLE")
            for s in srcs:
                if not str(s).lower().startswith('master_'):
                    raise HTTPException(
                        400,
                        f"Master forms must point at tables that start with 'master_'. Table '{s}' does not — rename it in DB Designer first."
                    )
    # workflow_code is managed exclusively by WorkflowDesigner — never let a
    # TableEditor save accidentally override it with a stale in-memory value.
    for k, v in payload.model_dump(exclude={"table_code", "workflow_code"}).items():
        setattr(t, k, v)

    # When a doc series is linked from Form Designer, bind it to this form
    if payload.doc_series_id:
        from app.models.org_models import DocSeries
        ds = await db.get(DocSeries, payload.doc_series_id)
        if ds:
            ds.form_code = table_code
            # Preserve the series' configured target column — only set the
            # default when it hasn't been configured yet (don't clobber on relink).
            if not ds.target_column:
                ds.target_column = "record_number"

    await db.commit()
    await db.refresh(t)

    # ── HEAD_LINES: ensure lines sub-table exists (idempotent) ───────────
    if t.form_type == 'HEAD_LINES' and t.lines_table_code:
        existing_lines = await db.execute(
            select(CfgGenTable).where(CfgGenTable.table_code == t.lines_table_code)
        )
        if not existing_lines.scalar_one_or_none():
            lines_tbl = CfgGenTable(
                table_code=t.lines_table_code,
                table_name=f"{t.display_name} Lines",
                display_name=f"{t.display_name} Lines",
                module_code=t.module_code,
                form_type='LINES',
                number_prefix=f"{(t.number_prefix or t.table_code.upper())}-LN"[:50],
                is_generated=False,
                is_active=True,
                order_index=0,
            )
            db.add(lines_tbl)
            await db.flush()
            db.add(CfgGenColumn(
                table_code=t.lines_table_code,
                column_code='head_id',
                column_label='Head Reference',
                data_type='INTEGER',
                ref_type='FORM',
                ref_target=t.table_code,
                is_required=True,
                is_nullable=False,
                show_in_form=False,
                show_in_list=False,
                order_index=0,
            ))
            await db.commit()

    # ── BATCH_GRID: single self-referencing table — auto-inject parent_id ──
    #    (NULL parent_id = batch/head row; set = line row of that batch)
    if t.form_type == 'BATCH_GRID':
        has_parent = await db.execute(
            select(CfgGenColumn).where(
                CfgGenColumn.table_code == t.table_code,
                CfgGenColumn.column_code == 'parent_id',
            )
        )
        if not has_parent.scalar_one_or_none():
            db.add(CfgGenColumn(
                table_code=t.table_code,
                column_code='parent_id',
                column_label='Batch Reference',
                data_type='INTEGER',
                ref_type='FORM',
                ref_target=t.table_code,   # self-reference
                is_required=False,
                is_nullable=True,
                show_in_form=False,
                show_in_list=False,
                order_index=0,
            ))
            await db.commit()

    # Keep routes.jsx in sync when module/display changes on an already-generated form
    if t.is_generated:
        from app.generator.engine import regenerate_routes_only
        await regenerate_routes_only(db)

    return _table_to_dict(t)


class FormWorkflowIn(BaseModel):
    workflow_code: Optional[str] = None
    active_stages: List[str] = []


@router.put("/tables/{table_code}/workflow")
async def set_form_workflow(
    table_code: str,
    payload: FormWorkflowIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Assign a workflow (and the stages the form appears at) to a single form.
    Mirrors the WorkflowDesigner form-assignment matrix but scoped to one form,
    so it can be set from New Form Setup and the form header."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    from app.models.config_models import CfgWorkflowForms, CfgWorkflowStage
    t = await _get_table_or_404(table_code, db)
    t.workflow_code = (payload.workflow_code or "").strip() or None
    stages = list(dict.fromkeys(s.strip().upper() for s in (payload.active_stages or []) if s and s.strip()))
    t.active_stages = ",".join(stages) or None

    # Keep cfg_workflow_forms in sync — the SAME per-stage table the Workflow
    # Designer's form-assignment matrix maintains (used by the inbox engine).
    await db.execute(delete(CfgWorkflowForms).where(CfgWorkflowForms.form_code == table_code))
    if t.workflow_code:
        stage_codes = stages
        if not stage_codes:
            # No explicit stages chosen → apply to all active stages of the workflow
            ws_r = await db.execute(
                select(CfgWorkflowStage.stage_code).where(
                    CfgWorkflowStage.workflow_code == t.workflow_code,
                    CfgWorkflowStage.is_active == True,  # noqa: E712
                )
            )
            stage_codes = [r[0] for r in ws_r.all()]
        for i, sc in enumerate(dict.fromkeys(stage_codes)):
            db.add(CfgWorkflowForms(
                workflow_code=t.workflow_code, form_code=table_code,
                stage_code=sc, order_index=(i + 1) * 10, is_required=True,
            ))

    await db.commit()
    await db.refresh(t)
    if t.is_generated:
        from app.generator.engine import regenerate_routes_only
        await regenerate_routes_only(db)
    return _table_to_dict(t)


@router.patch("/tables/{table_code}/backend-only")
async def set_backend_only(
    table_code: str,
    payload: dict = Body(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    t.is_backend_only = bool(payload.get("is_backend_only", False))
    await db.commit()
    await db.refresh(t)
    return _table_to_dict(t)


@router.patch("/tables/{table_code}/save-button-position")
async def set_save_button_position(
    table_code: str,
    payload: dict = Body(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    pos = payload.get("save_button_position", "BOTTOM")
    if pos not in ("HEADER", "BOTTOM", "BOTH"):
        pos = "BOTTOM"
    t.save_button_position = pos
    await db.commit()
    await db.refresh(t)
    return _table_to_dict(t)


@router.patch("/tables/{table_code}/display-sql")
async def set_display_sql(
    table_code: str,
    payload: dict = Body(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    t.display_sql = payload.get("display_sql") or None
    if "display_sql_mapping" in payload:
        _m = payload.get("display_sql_mapping")
        t.display_sql_mapping = _m if _m else None
    await db.commit()
    await db.refresh(t)
    return {"display_sql": t.display_sql, "display_sql_mapping": t.display_sql_mapping}


@router.post("/tables/{table_code}/display-sql/columns")
async def detect_display_sql_columns(
    table_code: str,
    payload: dict = Body(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Run the Display SQL with LIMIT 0 (bind vars stubbed to NULL) and return its
    real output column names — so `SELECT *`, expressions and aliases all resolve
    to the exact columns the DB would return, ready for column→field mapping."""
    import re as _re
    from app.routers.grid_query_router import _validate_select, _PARAM_RE
    from sqlalchemy import text as _text

    base_sql = _validate_select(payload.get("sql"))
    names    = sorted(set(_PARAM_RE.findall(base_sql)))
    # Replace bind vars (:name) with NULL literals so column detection never trips
    # on type mismatches (e.g. bigint = :param). Negative lookbehind protects ::casts.
    probe_sql = _re.sub(r'(?<!:):[a-zA-Z_][a-zA-Z0-9_]*', 'NULL', base_sql)
    try:
        res  = await db.execute(_text(f"SELECT * FROM ( {probe_sql} ) _d LIMIT 0"))
        cols = list(res.keys())
    except Exception as e:
        await db.rollback()
        raise HTTPException(400, f"Query error: {str(e)[:200]}")
    finally:
        await db.rollback()
    return {"columns": cols, "params": names}


@router.patch("/tables/{table_code}/theme")
async def update_table_theme(
    table_code: str,
    payload: dict = Body(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    if "primary_color"     in payload: t.primary_color     = payload["primary_color"] or '#6366f1'
    if "section_style"     in payload: t.section_style     = payload["section_style"] or 'card'
    if "form_columns"      in payload: t.form_columns      = int(payload["form_columns"] or 4)
    if "form_width"        in payload: t.form_width        = payload["form_width"] or 'normal'
    if "save_button_label" in payload: t.save_button_label = payload["save_button_label"] or 'Save'
    if "header_style"      in payload: t.header_style      = payload["header_style"] or 'gradient'
    if "input_style"       in payload: t.input_style       = payload["input_style"] or 'outlined'
    if "label_position"    in payload: t.label_position    = payload["label_position"] or 'top'
    if "section_config"    in payload: t.section_config    = payload["section_config"] or {}
    if "list_row_density"  in payload: t.list_row_density  = payload["list_row_density"] or 'normal'
    if "list_columns_order" in payload: t.list_columns_order = payload["list_columns_order"] or None
    if "save_btn_variant"   in payload: t.save_btn_variant   = payload["save_btn_variant"] or 'primary'
    if "new_record_label"   in payload: t.new_record_label   = payload["new_record_label"] or None
    if "header_color_2"     in payload: t.header_color_2     = payload["header_color_2"] or None
    if "border_radius"      in payload: t.border_radius      = payload["border_radius"] or 'rounded'
    if "list_zebra"         in payload: t.list_zebra         = bool(payload["list_zebra"])
    if "list_show_ref"      in payload: t.list_show_ref      = bool(payload["list_show_ref"])
    if "list_show_status"   in payload: t.list_show_status   = bool(payload["list_show_status"])
    if "list_show_date"     in payload: t.list_show_date     = bool(payload["list_show_date"])
    if "list_wrap"          in payload: t.list_wrap          = bool(payload["list_wrap"])
    if "list_page_size"     in payload: t.list_page_size     = int(payload["list_page_size"]) if payload["list_page_size"] else None
    if "list_show_sr_no"    in payload: t.list_show_sr_no    = bool(payload["list_show_sr_no"])
    if "list_show_export"   in payload: t.list_show_export   = bool(payload["list_show_export"])
    if "link_columns"       in payload:
        lc = payload["link_columns"] or []
        t.link_columns = [c for c in lc if c] if isinstance(lc, list) else None
    await db.commit()
    await db.refresh(t)
    return _table_to_dict(t)


@router.patch("/tables/{table_code}/order")
async def update_table_order(
    table_code: str,
    payload: OrderUpdate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Update just the order_index of a form (used by Module Manager drag/reorder)."""
    t = await _get_table_or_404(table_code, db)
    t.order_index = payload.order_index
    await db.commit()
    return {"ok": True, "table_code": table_code, "order_index": t.order_index}


@router.put("/tables/{table_code}/section-order")
async def update_section_order(
    table_code: str,
    body: SectionOrderIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    t = await _get_table_or_404(table_code, db)
    t.section_order = body.section_order
    await db.commit()
    await db.refresh(t)
    return {"section_order": t.section_order}


@router.delete("/tables/{table_code}", status_code=204)
async def delete_table(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    import os
    from sqlalchemy import text as _text
    from app.generator.engine import (
        GENERATED_BE, FRONTEND_DIR,
        to_pascal_case, to_camel_case,
        _regenerate_routes_jsx,
    )

    t = await _get_table_or_404(table_code, db)

    # Drop the physical DB table if it was generated
    if t.is_generated:
        physical = f"form_{t.base_table_code or table_code}"
        await db.execute(_text(f"DROP TABLE IF EXISTS {physical} CASCADE"))
        await db.commit()

    # Delete all generated files
    class_name = to_pascal_case(table_code)
    camel_name = to_camel_case(table_code)
    files_to_delete = [
        GENERATED_BE  / "models"  / f"{table_code}_model.py",
        GENERATED_BE  / "routers" / f"{table_code}_router.py",
        FRONTEND_DIR  / "pages"   / f"{class_name}ListPageBase.jsx",
        FRONTEND_DIR  / "pages"   / f"{class_name}FormPageBase.jsx",
        FRONTEND_DIR  / "pages"   / f"{class_name}ListPage.jsx",
        FRONTEND_DIR  / "pages"   / f"{class_name}FormPage.jsx",
        FRONTEND_DIR  / "services" / f"{camel_name}Api.js",
    ]
    for f in files_to_delete:
        try:
            os.remove(f)
        except FileNotFoundError:
            pass

    # Delete all config rows referencing this table_code
    for model in (CfgGenColumn, CfgGenMigration):
        await db.execute(delete(model).where(model.table_code == table_code))
    await db.delete(t)
    await db.commit()

    # Regenerate routes.jsx to remove this form's entries
    await _regenerate_routes_jsx(db)


# ─── Column CRUD ─────────────────────────────────────────────────────────────

@router.get("/tables/{table_code}/columns")
async def list_columns(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    await _get_table_or_404(table_code, db)
    result = await db.execute(
        select(CfgGenColumn)
        .where(CfgGenColumn.table_code == table_code)
        .order_by(CfgGenColumn.order_index, CfgGenColumn.id)
    )
    return [_col_to_dict(c) for c in result.scalars().all()]


@router.post("/tables/{table_code}/columns", status_code=201)
async def add_column(
    table_code: str,
    payload: ColumnCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    await _get_table_or_404(table_code, db)
    col = CfgGenColumn(table_code=table_code, **payload.model_dump())
    db.add(col)
    await db.commit()
    await db.refresh(col)
    return _col_to_dict(col)


@router.put("/tables/{table_code}/columns/{column_id}")
async def update_column(
    table_code: str,
    column_id: int,
    payload: ColumnCreate,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from sqlalchemy import text as _text
    col = await _get_col_or_404(column_id, table_code, db)
    old_required  = col.is_required
    old_data_type = col.data_type

    for k, v in payload.model_dump().items():
        setattr(col, k, v)
    await db.commit()
    await db.refresh(col)

    # Capture return value now — rollbacks below expire ORM attributes
    result = _col_to_dict(col)

    # Deliberately NOT calling _remember_label_pairs here. A form-level label
    # is an OVERRIDE for one form and shouldn't pollute the shared memory —
    # that memory is fed only by the Field Library (the canonical reuse tier).

    tbl = await _get_table_or_404(table_code, db)
    physical_table = f"form_{tbl.base_table_code or table_code}"

    # Sync NOT NULL constraint on the physical table if is_required changed
    new_required = col.is_required
    if old_required != new_required:
        constraint = "SET NOT NULL" if new_required else "DROP NOT NULL"
        try:
            await db.execute(_text(
                f"ALTER TABLE {physical_table} ALTER COLUMN {col.column_code} {constraint}"
            ))
            await db.commit()
        except Exception:
            await db.rollback()

    # Sync column type on the physical table if data_type changed
    PG_TYPE_MAP = {
        "VARCHAR":   "VARCHAR(255)",
        "TEXT":      "TEXT",
        "INTEGER":   "INTEGER",
        "NUMERIC":   "NUMERIC(18,2)",
        "DATE":      "DATE",
        "BOOLEAN":   "BOOLEAN",
        "TIMESTAMP": "TIMESTAMP WITH TIME ZONE",
        # widget data types → their underlying SQL type
        "EMAIL":    "VARCHAR(500)",
        "MOBILE":   "VARCHAR(50)",
        "URL":      "VARCHAR(1000)",
        "PASSWORD": "VARCHAR(255)",
        "COLOR":    "VARCHAR(30)",
        "TIME":     "VARCHAR(10)",
        "DATETIME": "TIMESTAMP WITH TIME ZONE",
        "RANGE":    "INTEGER",
        "TOGGLE":    "BOOLEAN",
        "RADIO":     "VARCHAR(255)",
        "CHECKBOX":  "BOOLEAN",
        "ENCRYPTED": "TEXT",
    }
    print(f"[update_column] old={old_data_type!r} new={col.data_type!r} table={physical_table} col={col.column_code}", flush=True)
    if old_data_type != col.data_type and col.data_type in PG_TYPE_MAP:
        new_pg_type = PG_TYPE_MAP[col.data_type]
        # Skip ALTER if the physical table doesn't exist yet (not generated)
        tbl_exists = await db.execute(
            _text("SELECT 1 FROM information_schema.tables WHERE table_name = :t"),
            {"t": physical_table}
        )
        if tbl_exists.scalar():
            alter_sql = (
                f"ALTER TABLE {physical_table} "
                f"ALTER COLUMN {col.column_code} TYPE {new_pg_type} "
                f"USING {col.column_code}::TEXT::{new_pg_type}"
            )
            print(f"[update_column] Running: {alter_sql}", flush=True)
            try:
                await db.execute(_text(alter_sql))
                await db.commit()
                print(f"[update_column] ALTER succeeded", flush=True)
            except Exception as e:
                await db.rollback()
                print(f"[update_column] ALTER FAILED: {e}", flush=True)
                raise HTTPException(400, f"Metadata saved but DB column type change failed: {e}")
        else:
            print(f"[update_column] Table {physical_table!r} not generated yet — skipping ALTER", flush=True)

    return result


@router.delete("/tables/{table_code}/columns/{column_id}", status_code=204)
async def delete_column(
    table_code: str,
    column_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from sqlalchemy import text as _text
    col = await _get_col_or_404(column_id, table_code, db)
    column_code = col.column_code

    # Determine physical table name (variant forms share the base table)
    tbl = await _get_table_or_404(table_code, db)
    physical_table = f"form_{tbl.base_table_code or table_code}"

    await db.delete(col)
    await db.commit()


# ─── Generate ─────────────────────────────────────────────────────────────────

@router.post("/tables/regenerate-all")
async def regenerate_all_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from app.generator.engine import generate_table as gen
    result = await db.execute(
        select(CfgGenTable).where(CfgGenTable.is_generated == True)  # noqa: E712
    )
    tables = result.scalars().all()
    results = []
    for t in tables:
        r = await gen(t.table_code, db)
        results.append({"table_code": t.table_code, "success": r["success"], "error": r.get("error")})
    failed = [r for r in results if not r["success"]]
    return {"regenerated": len(results), "failed": len(failed), "details": results}


@router.post("/tables/{table_code}/generate")
async def generate_table(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from app.generator.engine import generate_table as gen
    result = await gen(table_code, db)
    if not result["success"]:
        raise HTTPException(400, result.get("error", "Generation failed"))
    return result


@router.get("/tables/{table_code}/preview-sql")
async def preview_sql(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    from app.generator.engine import preview_sql as prev
    sql = await prev(table_code, db)
    return {"sql": sql}


@router.get("/tables/{table_code}/migrations")
async def list_migrations(
    table_code: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    result = await db.execute(
        select(CfgGenMigration)
        .where(CfgGenMigration.table_code == table_code)
        .order_by(CfgGenMigration.applied_at.desc())
    )
    return [
        {
            "id":             m.id,
            "migration_type": m.migration_type,
            "status":         m.status,
            "applied_at":     m.applied_at.isoformat() if m.applied_at else None,
            "migration_sql":  m.migration_sql,
        }
        for m in result.scalars().all()
    ]


# ─── Helpers ─────────────────────────────────────────────────────────────────

async def _get_table_or_404(table_code: str, db: AsyncSession) -> CfgGenTable:
    result = await db.execute(
        select(CfgGenTable).where(CfgGenTable.table_code == table_code)
    )
    t = result.scalar_one_or_none()
    if not t:
        raise HTTPException(404, f"Table '{table_code}' not found")
    return t


async def _get_col_or_404(col_id: int, table_code: str, db: AsyncSession) -> CfgGenColumn:
    result = await db.execute(
        select(CfgGenColumn).where(
            CfgGenColumn.id == col_id,
            CfgGenColumn.table_code == table_code,
        )
    )
    c = result.scalar_one_or_none()
    if not c:
        raise HTTPException(404, "Column not found")
    return c


def _table_to_dict(t: CfgGenTable) -> dict:
    return {
        "id":               t.id,
        "table_code":       t.table_code,
        "table_name":       t.table_name,
        "display_name":     t.display_name,
        "module_code":      t.module_code,
        "icon":             t.icon,
        "workflow_code":    t.workflow_code,
        "active_stages":    getattr(t, 'active_stages', None),
        "number_prefix":    t.number_prefix,
        "is_generated":     t.is_generated,
        "is_active":        t.is_active,
        "is_backend_only":        getattr(t, 'is_backend_only', False),
        "save_button_position":   getattr(t, 'save_button_position', 'BOTTOM'),
        "is_transaction":         getattr(t, 'is_transaction', False),
        "t_code_id":              getattr(t, 't_code_id', None),
        "doc_series_id":          getattr(t, 'doc_series_id', None),
        # UI Theme Phase 1
        "primary_color":     getattr(t, 'primary_color',     '#6366f1'),
        "section_style":     getattr(t, 'section_style',     'card'),
        "form_columns":      getattr(t, 'form_columns',      4),
        "form_width":        getattr(t, 'form_width',        'normal'),
        "save_button_label": getattr(t, 'save_button_label', 'Save'),
        # UI Theme Phase 2
        "header_style":      getattr(t, 'header_style',      'gradient'),
        "input_style":       getattr(t, 'input_style',       'outlined'),
        "label_position":    getattr(t, 'label_position',    'top'),
        "section_config":    getattr(t, 'section_config',    None) or {},
        "link_columns":      getattr(t, 'link_columns',      None) or [],
        "batch_config":      getattr(t, 'batch_config',      None) or {},
        "relation_config":   getattr(t, 'relation_config',   None) or {},
        "line_entry_mode":   (getattr(t, 'line_entry_mode',   None) or 'MODAL').upper(),
        "child_collections": getattr(t, 'child_collections', None) or [],
        "list_row_density":  getattr(t, 'list_row_density',  'normal'),
        # Phase 3 & 4
        "list_columns_order": getattr(t, 'list_columns_order', None),
        "save_btn_variant":   getattr(t, 'save_btn_variant',  'primary'),
        "new_record_label":   getattr(t, 'new_record_label',  None),
        # Phase 5
        "header_color_2":     getattr(t, 'header_color_2',   None),
        "border_radius":      getattr(t, 'border_radius',    'rounded'),
        "list_zebra":         getattr(t, 'list_zebra',       False) or False,
        "list_show_ref":      getattr(t, 'list_show_ref',    True)  if getattr(t, 'list_show_ref',    None) is not None else True,
        "list_show_status":   getattr(t, 'list_show_status', True)  if getattr(t, 'list_show_status', None) is not None else True,
        "list_show_date":     getattr(t, 'list_show_date',   True)  if getattr(t, 'list_show_date',   None) is not None else True,
        "list_wrap":          getattr(t, 'list_wrap',        True)  if getattr(t, 'list_wrap',        None) is not None else True,
        "list_page_size":     getattr(t, 'list_page_size',   None),
        "list_show_sr_no":    getattr(t, 'list_show_sr_no',  True)  if getattr(t, 'list_show_sr_no', None) is not None else True,
        "list_show_export":   bool(getattr(t, 'list_show_export', False)),
        "order_index":      t.order_index,
        "form_type":        t.form_type if t.form_type else 'SINGLE',
        "form_kind":        (getattr(t, 'form_kind', None) or 'TRANSACTION').upper(),
        "show_document_panel": bool(getattr(t, 'show_document_panel', True)),
        "lines_table_code": t.lines_table_code,
        "base_table_code":  t.base_table_code,
        "fixed_filters":    t.fixed_filters or {},
        "section_order":    getattr(t, 'section_order', None) or [],
        # FILTER_GRID config
        "grid_query_mode":  getattr(t, 'grid_query_mode',  None) or 'STRUCTURED',
        "grid_raw_sql":     getattr(t, 'grid_raw_sql',     None) or '',
        "grid_empty_state": getattr(t, 'grid_empty_state', None) or 'SHOW_ALL',
        "grid_apply_mode":  getattr(t, 'grid_apply_mode',  None) or 'LIVE',
        "grid_add_visible": getattr(t, 'grid_add_visible', None) is not False,
        "grid_page_size":   getattr(t, 'grid_page_size',   None) or 25,
        "grid_insert_mode":   getattr(t, 'grid_insert_mode',   None) or 'SELF',
        "grid_insert_target": getattr(t, 'grid_insert_target', None) or '',
        "grid_add_position":  getattr(t, 'grid_add_position',  None) or 'HEADER',
        # FILTER_GRID: search/clear button + custom display columns
        "grid_search_label":    getattr(t, 'grid_search_label',    None),
        "grid_clear_label":     getattr(t, 'grid_clear_label',     None),
        "grid_search_color":    getattr(t, 'grid_search_color',    None),
        "grid_search_style":    getattr(t, 'grid_search_style',    None),
        "grid_display_columns": getattr(t, 'grid_display_columns', None),
        # Table-source form
        "source_type":        getattr(t, 'source_type',        None) or 'LIBRARY',
        "source_tables":      getattr(t, 'source_tables',      None) or [],
        "source_table_links": getattr(t, 'source_table_links', None) or {},
        "display_sql":        getattr(t, 'display_sql',        None),
        "display_sql_mapping": getattr(t, 'display_sql_mapping', None) or {},
        "step_save_mode":     getattr(t, 'step_save_mode',     None) or 'FINAL',
        "created_at":       t.created_at.isoformat() if t.created_at else None,
    }


def _col_to_dict(c: CfgGenColumn) -> dict:
    return {
        "id":                c.id,
        "table_code":        c.table_code,
        "column_code":       c.column_code,
        "column_label":      c.column_label,
        "data_type":         c.data_type,
        "is_required":       c.is_required,
        "is_nullable":       c.is_nullable,
        "default_value":     c.default_value,
        "ref_type":          c.ref_type,
        "ref_target":        c.ref_target,
        "ref_filter":        c.ref_filter,
        "ref_display_fields":c.ref_display_fields,
        "static_options":    c.static_options,
        "ref_config":        c.ref_config,
        "show_in_list":      c.show_in_list,
        "show_in_form":      c.show_in_form,
        "is_list_filter":    c.is_list_filter,
        "filter_operator":   getattr(c, 'filter_operator', None) or 'EQ',
        "filter_option_source": getattr(c, 'filter_option_source', None) or '',
        "filter_option_sql":    getattr(c, 'filter_option_sql',    None) or '',
        "filter_seeds":         bool(getattr(c, 'filter_seeds',     None)),
        "filter_seed_lock":     bool(getattr(c, 'filter_seed_lock', None)),
        "section_name":      c.section_name,
        "help_text":         c.help_text,
        "placeholder":       c.placeholder,
        "col_span":          c.col_span if c.col_span is not None else 1,
        "pad_length":        getattr(c, 'pad_length', None) or 0,
        "hide_empty_option": bool(getattr(c, 'hide_empty_option', False)),
        "order_index":       c.order_index,
        "code_snippet":      c.code_snippet,
        "is_multi_select":   c.is_multi_select if c.is_multi_select is not None else False,
        "is_shuttle_field":  getattr(c, 'is_shuttle_field', False) or False,
        "lookup_limit":      c.lookup_limit,
        "is_encrypted":      c.is_encrypted if c.is_encrypted is not None else False,
        "is_readonly":       c.is_readonly if c.is_readonly is not None else False,
        "char_case":         c.char_case or None,
        "lov_mapping":       c.lov_mapping or {},
        "group_code":        getattr(c, 'group_code',  None) or None,
        "group_label":       getattr(c, 'group_label', None) or None,
        "sub_width":         getattr(c, 'sub_width',   None) or None,
        "exclude_from_save": getattr(c, 'exclude_from_save', False) or False,
        "field_icon":        getattr(c, 'field_icon', None) or None,
        "ui_widget":         getattr(c, 'ui_widget', None) or None,
        "source_table":      getattr(c, 'source_table', None) or None,
        "list_wrap":         getattr(c, 'list_wrap', True) if getattr(c, 'list_wrap', True) is not None else True,
        "bool_true_label":   getattr(c, 'bool_true_label', None) or None,
        "bool_false_label":  getattr(c, 'bool_false_label', None) or None,
        "mask_type":         getattr(c, 'mask_type', None) or None,
        "mask_pattern":      getattr(c, 'mask_pattern', None) or None,
        "data_mask_mode":    getattr(c, 'data_mask_mode', None) or None,
        "data_mask_visible": getattr(c, 'data_mask_visible', None),
        "data_mask_char":    getattr(c, 'data_mask_char', None) or None,
        "created_at":        c.created_at.isoformat() if c.created_at else None,
    }


# ─── AI: Generate regex ───────────────────────────────────────────────────────

class RegexGenIn(BaseModel):
    description: str
    field_label: str = ""

@router.post("/ai/regex")
async def ai_generate_regex(payload: RegexGenIn, user=Depends(get_current_user)):
    if not settings.LLM_ENABLED or not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI is not configured. Set LLM_BASE_URL and LLM_API_KEY in backend .env")

    system = (
        "You are a regex expert for Indian government financial forms. "
        "Given a plain-English description, respond with ONLY a JSON object (no markdown, no code fences) "
        "in this exact format: {\"regex\": \"<pattern>\", \"error_message\": \"<user-facing error>\"}. "
        "The regex must be a valid JavaScript regex pattern (no flags, no delimiters). "
        "Keep it practical — avoid over-engineering."
    )
    user_msg = f"Field: {payload.field_label}\nRequirement: {payload.description}"

    base_url = settings.LLM_BASE_URL.rstrip("/")
    async with httpx.AsyncClient(timeout=30.0) as http:
        resp = await http.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {settings.LLM_API_KEY}", "Content-Type": "application/json"},
            json={
                "model":       settings.REGEX_MODEL,
                "messages":    [{"role": "system", "content": system}, {"role": "user", "content": user_msg}],
                "max_tokens":  256,
                "temperature": 0.1,
                "stream":      False,
            },
        )

    if resp.status_code != 200:
        try:    err = resp.json().get("error", {}).get("message", resp.text)
        except Exception: err = resp.text
        raise HTTPException(502, f"AI error: {err}")

    import json, re
    content = resp.json()["choices"][0]["message"]["content"].strip()
    # Strip accidental markdown fences
    content = re.sub(r"^```[a-z]*\n?", "", content).rstrip("` \n")

    # Fix invalid JSON escape sequences the LLM emits (e.g. \d, \w, \s in regex values).
    # Python's json.loads is strict: only \", \\, \/, \b, \f, \n, \r, \t, \uXXXX are valid.
    def _fix_escapes(s: str) -> str:
        valid = set('"\\\/bfnrtu')
        out, i = [], 0
        while i < len(s):
            if s[i] == '\\' and i + 1 < len(s) and s[i + 1] not in valid:
                out.append('\\\\')  # double-escape so json.loads sees \\d → \d
                i += 1
            else:
                out.append(s[i])
                i += 1
        return ''.join(out)

    try:
        data = json.loads(_fix_escapes(content))
        return {"regex": data["regex"], "error_message": data.get("error_message", "")}
    except Exception:
        raise HTTPException(502, f"AI returned invalid JSON: {content[:200]}")


# ─── AI: Translate a form label ───────────────────────────────────────────────
# Used by the Form Designer's Translations tab to bulk-fill non-English locales
# from the English source. Kept intentionally narrow — one label at a time,
# short prompt, low temperature — so a wrong translation is easy to spot and fix.

class TranslateIn(BaseModel):
    text: str
    to:   str                     # target locale code, e.g. 'hi'
    from_: str = Field('en', alias='from')   # source locale, default English

    model_config = {"populate_by_name": True}


@router.post("/ai/translate")
async def ai_translate(payload: TranslateIn, user=Depends(get_current_user)):
    """
    Always calls the LLM fresh — no caching here. Reuse across forms is
    handled separately by /admin/i18n/lookup, which searches ONLY for
    translations the admin has explicitly saved (source='human').
    """
    if not settings.LLM_ENABLED or not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI is not configured. Set LLM_BASE_URL and LLM_API_KEY in backend .env")
    src_text = payload.text.strip()
    if not src_text:
        return {"translated": ""}

    # Language name + REQUIRED native script for that language. Small models
    # (llama3.1:8b) default to Latin-script transliteration for Indic languages
    # unless the prompt is explicit — e.g. "Svīkārit Mātrā" instead of the
    # actual Devanagari "स्वीकृत मात्रा". Naming the Unicode script by name
    # AND giving one concrete example forces proper output.
    LOCALE_INFO = {
        'en': ('English',  'Latin',      'Amount → Amount'),
        'hi': ('Hindi',    'Devanagari', 'Accepted Qty → स्वीकृत मात्रा'),
        'mr': ('Marathi',  'Devanagari', 'Accepted Qty → स्वीकृत प्रमाण'),
        'gu': ('Gujarati', 'Gujarati',   'Accepted Qty → સ્વીકૃત જથ્થો'),
        'bn': ('Bengali',  'Bengali',    'Accepted Qty → গৃহীত পরিমাণ'),
        'ta': ('Tamil',    'Tamil',      'Accepted Qty → ஏற்கப்பட்ட அளவு'),
        'te': ('Telugu',   'Telugu',     'Accepted Qty → అంగీకరించిన పరిమాణం'),
    }
    src_name, _, _              = LOCALE_INFO.get(payload.from_, (payload.from_, 'Latin', ''))
    tgt_name, tgt_script, tgt_example = LOCALE_INFO.get(payload.to, (payload.to, 'Latin', ''))
    system = (
        f"You translate short form labels for a government financial platform from {src_name} to {tgt_name}. "
        f"CRITICAL: write the translation in the {tgt_script} script — the actual native characters of "
        f"{tgt_name}, NOT romanised / transliterated Latin letters with diacritics. "
        f"Example of the required output format: \"{tgt_example}\". "
        "Respond with ONLY the translated text on a single line — no quotes, no punctuation additions, "
        "no explanations, no romanisation. Preserve any placeholders like {name} verbatim. "
        f"If the input already looks like {tgt_name} in the {tgt_script} script, return it unchanged."
    )
    # Unicode ranges for validating the LLM actually used the requested script.
    # If it romanised anyway we retry once with a stricter prompt.
    SCRIPT_RANGES = {
        'Devanagari': (0x0900, 0x097F),
        'Gujarati':   (0x0A80, 0x0AFF),
        'Bengali':    (0x0980, 0x09FF),
        'Tamil':      (0x0B80, 0x0BFF),
        'Telugu':     (0x0C00, 0x0C7F),
        'Latin':      (0x0000, 0x007F),  # ASCII sub-range good enough for validation
    }

    def _in_target_script(s: str) -> bool:
        rng = SCRIPT_RANGES.get(tgt_script)
        if not rng:
            return True   # unknown script — skip validation
        # At least one native-script char must be present.
        lo, hi = rng
        return any(lo <= ord(ch) <= hi for ch in s if not ch.isspace() and not ch.isdigit())

    base_url = settings.LLM_BASE_URL.rstrip("/")

    async def _call(prompt_system: str) -> str:
        async with httpx.AsyncClient(timeout=30.0) as http:
            r = await http.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {settings.LLM_API_KEY}", "Content-Type": "application/json"},
                json={
                    "model":       getattr(settings, "REGEX_MODEL", "llama3.1:8b"),
                    "messages":    [{"role": "system", "content": prompt_system},
                                    {"role": "user",   "content": src_text}],
                    "max_tokens":  200,
                    "temperature": 0.1,
                    "stream":      False,
                },
            )
        if r.status_code != 200:
            try:    err = r.json().get("error", {}).get("message", r.text)
            except Exception: err = r.text
            raise HTTPException(502, f"AI error: {err}")
        t = r.json()["choices"][0]["message"]["content"].strip()
        if len(t) >= 2 and t[0] in ('"', "'", '`') and t[-1] == t[0]:
            t = t[1:-1]
        return t

    text = await _call(system)

    # If the LLM ignored the "native script" instruction and produced romanised
    # output for an Indic locale, retry once with a stronger prompt. Small
    # models routinely need this second nudge.
    script_ok = _in_target_script(text)
    if not script_ok and tgt_script != 'Latin':
        stricter = system + (
            "\n\nPREVIOUS ATTEMPT WAS WRONG — it was in Latin/roman letters. "
            f"Rewrite ONLY in {tgt_script} Unicode characters. "
            "Do NOT use any English letters. Do NOT use diacritics on Latin letters. "
            f"Output must be pure {tgt_script} script."
        )
        text = await _call(stricter)
        script_ok = _in_target_script(text)

    return {"translated": text, "script_ok": script_ok}


class RememberTranslationIn(BaseModel):
    text:   str
    to:     str
    translated: str
    from_:  str = Field('en', alias='from')

    model_config = {"populate_by_name": True}


@router.post("/i18n/remember")
async def i18n_remember(payload: RememberTranslationIn,
                        db: AsyncSession = Depends(get_db),
                        user=Depends(get_current_user)):
    """
    Persist a human-authored translation to the memory. Called when the admin
    hand-edits a translation in the Form Designer — that value is trusted more
    than an AI one, so we upsert with source='human'.
    """
    from sqlalchemy import text as _text
    src_text = payload.text.strip()
    tgt_text = payload.translated.strip()
    if not src_text or not tgt_text:
        return {"ok": False, "reason": "empty"}
    try:
        await db.execute(_text(
            "INSERT INTO cfg_translation_memory (source_locale, target_locale, source_text, target_text, source) "
            "VALUES (:sl, :tl, :st, :tt, 'human') "
            "ON CONFLICT (source_locale, target_locale, source_text) DO UPDATE "
            "  SET target_text = EXCLUDED.target_text, source = 'human', "
            "      use_count = cfg_translation_memory.use_count + 1, "
            "      last_used_at = NOW()"
        ), {"sl": payload.from_, "tl": payload.to, "st": src_text, "tt": tgt_text})
        await db.commit()
        return {"ok": True}
    except Exception as e:      # noqa: BLE001
        return {"ok": False, "reason": str(e)[:200]}


class LookupTranslationsIn(BaseModel):
    texts: list[str]
    to:    str
    from_: str = Field('en', alias='from')

    model_config = {"populate_by_name": True}


@router.post("/i18n/lookup")
async def i18n_lookup(payload: LookupTranslationsIn,
                      db: AsyncSession = Depends(get_db),
                      user=Depends(get_current_user)):
    """
    Batch memory lookup: given N source texts + a target locale, return
    { source_text: {target_text, source, use_count} } for every hit. Used by
    the Form Designer to pre-fill translations without hitting the LLM.
    """
    from sqlalchemy import text as _text
    texts = [t.strip() for t in payload.texts if t and t.strip()]
    if not texts:
        return {"hits": {}}
    try:
        rows = (await db.execute(_text(
            "SELECT source_text, target_text, source, use_count "
            "FROM cfg_translation_memory "
            "WHERE source_locale = :sl AND target_locale = :tl AND source_text = ANY(:texts)"
        ), {"sl": payload.from_, "tl": payload.to, "texts": texts})).all()
        return {"hits": {r[0]: {"target_text": r[1], "source": r[2], "use_count": r[3]} for r in rows}}
    except Exception:
        return {"hits": {}}


# ─── AI: Display SQL assistant ────────────────────────────────────────────────

class DisplaySqlAskIn(BaseModel):
    question: str
    table_code: str = ""
    current_sql: Optional[str] = None
    conversation_history: list = []


@router.post("/tables/ask-display-sql")
async def ask_display_sql(
    payload: DisplaySqlAskIn,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Generate a Display SQL query (runs on form load to populate display-only fields)."""
    import json as _json, re as _re
    from sqlalchemy import text as _text

    if not settings.LLM_ENABLED:
        raise HTTPException(503, "AI assistant is disabled (set LLM_ENABLED=true in .env)")
    if not settings.LLM_BASE_URL:
        raise HTTPException(503, "AI assistant is not configured (set LLM_BASE_URL in .env)")

    # ── Fetch display-only field codes for this form ──────────────────────────
    display_fields: list[str] = []
    if payload.table_code:
        cols_r = await db.execute(
            select(CfgGenColumn.column_code, CfgGenColumn.column_label)
            .where(CfgGenColumn.table_code == payload.table_code)
            .where(CfgGenColumn.exclude_from_save == True)
            .order_by(CfgGenColumn.order_index)
        )
        display_fields = [f"{r.column_code} ({r.column_label})" for r in cols_r.all()]

    # ── Fetch schema of all tb_ and form_ tables ──────────────────────────────
    tbl_r = await db.execute(_text("""
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
          AND (table_name LIKE 'tb_%' OR table_name LIKE 'form_%')
        ORDER BY table_name
    """))
    table_names = [r[0] for r in tbl_r.all()]

    schema_lines = []
    for tname in table_names:
        c_r = await db.execute(_text("""
            SELECT column_name, data_type FROM information_schema.columns
            WHERE table_name = :t AND table_schema = 'public'
            ORDER BY ordinal_position LIMIT 20
        """), {"t": tname})
        cols = [f"{r[0]}({r[1].upper()})" for r in c_r.all()]
        schema_lines.append(f"{tname}: {', '.join(cols)}")

    schema_text = "\n".join(schema_lines)
    display_fields_note = (
        f"\nThis form's display-only fields (your SQL must alias columns to match these codes):\n"
        + "\n".join(f"  • {f}" for f in display_fields)
        if display_fields else ""
    )

    system_prompt = (
        "You are a PostgreSQL SQL expert for a government finance platform (GFP).\n"
        "You write Display SQL — a single SELECT that runs when a form record is loaded.\n"
        "It fetches supplemental read-only data (e.g. employee name, branch address) and populates\n"
        "display-only form fields. The column aliases in your SELECT must exactly match the field codes.\n\n"
        "RULES:\n"
        "1. Return a single SELECT statement. No semicolon at end.\n"
        "2. Use :id (the record's own PK), :entity_id, :tenant_id, :branch_id as bind vars if needed.\n"
        "   You may also use any other column code saved in the form (e.g. :employee_id).\n"
        "3. Column aliases must match the field codes of display-only fields exactly.\n"
        "4. Keep the query fast — use direct joins/subqueries, never full-table scans.\n"
        "5. Wrap in a SELECT … FROM (subquery) WHERE to handle missing rows gracefully.\n\n"
        f"DATABASE SCHEMA:\n{schema_text}\n"
        f"{display_fields_note}\n\n"
        "RESPONSE FORMAT — JSON only, no markdown fences:\n"
        '{"sql": "SELECT ...", "explanation": "one sentence describing what data this fetches", '
        '"param_notes": "brief note on each bind var used (e.g. :id → the form record PK)"}'
    )

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    for turn in payload.conversation_history[-8:]:
        messages.append({"role": turn.get("role"), "content": turn.get("content", "")})

    ctx = f"\n\n[Current SQL:\n{payload.current_sql}]" if payload.current_sql else ""
    messages.append({"role": "user", "content": payload.question + ctx})

    headers = {"Content-Type": "application/json"}
    if settings.LLM_API_KEY:
        headers["Authorization"] = f"Bearer {settings.LLM_API_KEY}"

    body = {
        "model":       settings.DISPLAY_SQL_MODEL,
        "messages":    messages,
        "stream":      True,
        "temperature": 0.1,
    }

    content_parts: list[str] = []
    try:
        timeout_cfg = httpx.Timeout(connect=10.0, read=float(settings.DISPLAY_SQL_TIMEOUT), write=10.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_cfg, verify=False) as http_client:
            async with http_client.stream(
                "POST",
                f"{settings.LLM_BASE_URL.rstrip('/')}/chat/completions",
                json=body,
                headers=headers,
            ) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    data_str = line[6:].strip()
                    if data_str == "[DONE]":
                        break
                    try:
                        chunk = _json.loads(data_str)
                        delta = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "") or ""
                        if delta:
                            content_parts.append(delta)
                    except Exception:
                        pass
    except httpx.TimeoutException:
        raise HTTPException(504, "AI assistant timed out — try a shorter question")
    except Exception as exc:
        raise HTTPException(502, f"AI assistant error: {str(exc)[:300]}")

    content = "".join(content_parts)
    content = _re.sub(r'<think>[\s\S]*?</think>', '', content).strip()
    cleaned = _re.sub(r'^```(?:json)?\s*', '', content)
    cleaned = _re.sub(r'\s*```$', '', cleaned).strip()

    sql, explanation, param_notes = "", "Generated display SQL", ""
    try:
        parsed      = _json.loads(cleaned)
        sql         = (parsed.get("sql") or "").strip().rstrip(";")
        explanation = (parsed.get("explanation") or "Generated display SQL").strip()
        param_notes = (parsed.get("param_notes") or "").strip()
    except Exception:
        m = _re.search(r'\{[\s\S]+\}', cleaned)
        if m:
            try:
                parsed      = _json.loads(m.group(0))
                sql         = (parsed.get("sql") or "").strip().rstrip(";")
                explanation = (parsed.get("explanation") or "").strip()
                param_notes = (parsed.get("param_notes") or "").strip()
            except Exception:
                pass

    return {"sql": sql, "explanation": explanation, "param_notes": param_notes}
