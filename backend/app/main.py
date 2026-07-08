from __future__ import annotations
import os
import importlib
import pkgutil
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from app.core.config import settings
from app.core.database import create_tables
import app.hooks  # noqa: F401 — loads all form save hooks


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create all tables on startup
    await create_tables()
    # Seed initial data
    await seed_initial_data()
    # Regenerate routes.jsx so it always reflects the current DB state.
    # This ensures the frontend build (which runs after container start) sees
    # the correct routes regardless of what was committed to git.
    await _startup_regenerate_routes()
    yield


async def _startup_regenerate_routes():
    try:
        from app.core.database import AsyncSessionLocal
        from app.generator.engine import regenerate_routes_only
        async with AsyncSessionLocal() as db:
            await regenerate_routes_only(db)
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("Could not regenerate routes.jsx on startup: %s", e)


async def seed_initial_data():
    """Create default roles, admin user, workflow definitions, and field library."""
    from app.core.database import AsyncSessionLocal
    from app.core.security import hash_password
    from app.models.auth_models import AppUser, Role, UserRole
    from app.models.config_models import CfgWorkflow, CfgWorkflowTransition, CfgModule, CfgWorkflowStage
    from app.models.org_models import TenantMaster, EntityMaster, BranchMaster  # noqa: F401 — ensure tables are created
    from sqlalchemy import select, delete, text

    async with AsyncSessionLocal() as db:

        # ── 0. Schema migrations — add new columns to existing tables ─────
        migrations = [
            # col_span migration was a one-time run — lines removed to prevent resetting user-set widths on restart
            # role_code prefix migration: add 'role_' prefix to all role codes
            "UPDATE roles SET role_code = 'role_' || role_code WHERE role_code NOT LIKE 'role_%'",
            # required_role in transitions: prefix each token e.g. 'MAKER,ADMIN' → 'role_MAKER,role_ADMIN'
            "UPDATE cfg_workflow_transitions SET required_role = 'role_' || REPLACE(required_role, ',', ',role_') WHERE required_role IS NOT NULL AND required_role NOT LIKE '%role_%'",
            "ALTER TABLE roles ADD COLUMN IF NOT EXISTS role_category VARCHAR(20)",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()",
            "ALTER TABLE cfg_field_library ADD COLUMN IF NOT EXISTS ref_filter VARCHAR(100)",
            "ALTER TABLE cfg_field_library ADD COLUMN IF NOT EXISTS ref_display_fields VARCHAR(200)",
            "ALTER TABLE cfg_field_library ADD COLUMN IF NOT EXISTS static_options JSONB",
            "ALTER TABLE cfg_field_library ADD COLUMN IF NOT EXISTS show_in_form BOOLEAN DEFAULT TRUE",
            "ALTER TABLE cfg_field_library ADD COLUMN IF NOT EXISTS default_value VARCHAR(200)",
            "ALTER TABLE cfg_stage_catalog ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT FALSE",
            # cfg_workflow_stages — explicit stage list per workflow
            "CREATE TABLE IF NOT EXISTS cfg_workflow_stages (id SERIAL PRIMARY KEY, workflow_code VARCHAR(50) NOT NULL, stage_code VARCHAR(30) NOT NULL, order_index INTEGER DEFAULT 0, is_active BOOLEAN DEFAULT TRUE)",
            # One-time: add active_stages column (idempotent — IF NOT EXISTS guards it)
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS active_stages VARCHAR(150) DEFAULT 'MAKER,APPROVER'",
            # Form Variant support — base_table_code + fixed_filters
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS base_table_code VARCHAR(100)",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS fixed_filters JSONB",
            # (migration removed — new forms default to no workflow / save-only)
            # Report Builder — admin-created DB views (vw_* prefix)
            "CREATE TABLE IF NOT EXISTS cfg_db_views (id SERIAL PRIMARY KEY, view_code VARCHAR(50) UNIQUE NOT NULL, view_name VARCHAR(150) NOT NULL, db_view_name VARCHAR(60) NOT NULL, description TEXT, view_sql TEXT NOT NULL, is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # Custom master definitions registry
            "CREATE TABLE IF NOT EXISTS cfg_custom_masters (id SERIAL PRIMARY KEY, master_code VARCHAR(50) UNIQUE NOT NULL, master_name VARCHAR(150) NOT NULL, table_name VARCHAR(100) NOT NULL, description TEXT, module_code VARCHAR(50), is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # Extra column definitions per custom master
            "CREATE TABLE IF NOT EXISTS cfg_custom_master_columns (id SERIAL PRIMARY KEY, master_code VARCHAR(50) NOT NULL, column_code VARCHAR(50) NOT NULL, column_label VARCHAR(150) NOT NULL, column_type VARCHAR(20) NOT NULL DEFAULT 'TEXT', is_required BOOLEAN DEFAULT FALSE, default_value VARCHAR(200), select_options TEXT, order_index INTEGER DEFAULT 0, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), UNIQUE(master_code, column_code))",
            # DDL-extras columns for custom master column definitions
            "ALTER TABLE cfg_custom_master_columns ADD COLUMN IF NOT EXISTS column_comment TEXT",
            "ALTER TABLE cfg_custom_master_columns ADD COLUMN IF NOT EXISTS is_foreign_key BOOLEAN DEFAULT FALSE",
            "ALTER TABLE cfg_custom_master_columns ADD COLUMN IF NOT EXISTS fk_ref_table VARCHAR(100)",
            "ALTER TABLE cfg_custom_master_columns ADD COLUMN IF NOT EXISTS fk_ref_column VARCHAR(50) DEFAULT 'id'",
            # Reports — module assignment for user-facing sidebar
            "ALTER TABLE cfg_reports ADD COLUMN IF NOT EXISTS module_code VARCHAR(50)",
            # Dashboard Engine — admin-created configurable dashboards
            "CREATE TABLE IF NOT EXISTS cfg_dashboards (id SERIAL PRIMARY KEY, name VARCHAR(150) NOT NULL, description TEXT, is_default BOOLEAN DEFAULT TRUE, is_active BOOLEAN DEFAULT TRUE, created_by INTEGER, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            "CREATE TABLE IF NOT EXISTS cfg_dashboard_widgets (id SERIAL PRIMARY KEY, dashboard_id INTEGER NOT NULL REFERENCES cfg_dashboards(id) ON DELETE CASCADE, widget_key VARCHAR(50) NOT NULL, widget_type VARCHAR(30) NOT NULL, title VARCHAR(150) NOT NULL, sql_query TEXT, config JSONB, grid_x INTEGER DEFAULT 0, grid_y INTEGER DEFAULT 0, grid_w INTEGER DEFAULT 4, grid_h INTEGER DEFAULT 3, sort_order INTEGER DEFAULT 0, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # Document Checklist Engine
            "CREATE TABLE IF NOT EXISTS cfg_doc_checklist (id SERIAL PRIMARY KEY, checklist_code VARCHAR(50) UNIQUE NOT NULL, document_name VARCHAR(200) NOT NULL, description TEXT, table_code VARCHAR(100) NOT NULL, applicable_stage VARCHAR(30), is_mandatory BOOLEAN DEFAULT TRUE, allowed_types JSONB, max_size_mb FLOAT DEFAULT 10.0, is_active BOOLEAN DEFAULT TRUE, sort_order INTEGER DEFAULT 0, created_by INTEGER, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            "CREATE TABLE IF NOT EXISTS doc_uploads (id SERIAL PRIMARY KEY, table_code VARCHAR(100) NOT NULL, record_id INTEGER NOT NULL, checklist_id INTEGER REFERENCES cfg_doc_checklist(id) ON DELETE SET NULL, file_name VARCHAR(255) NOT NULL, original_name VARCHAR(255) NOT NULL, file_path TEXT NOT NULL, file_size BIGINT NOT NULL, file_type VARCHAR(20) NOT NULL, file_hash VARCHAR(64), uploaded_by INTEGER, uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), verification_status VARCHAR(20) DEFAULT 'PENDING', verified_by INTEGER, verified_at TIMESTAMP WITH TIME ZONE, verification_remarks TEXT)",
            # ── Phase 2: Doc Types Library ───────────────────────────────────────
            "CREATE TABLE IF NOT EXISTS cfg_doc_types (id SERIAL PRIMARY KEY, doc_type_code VARCHAR(50) UNIQUE NOT NULL, doc_type_name VARCHAR(200) NOT NULL, description TEXT, compress_on_upload BOOLEAN DEFAULT FALSE, compression_level VARCHAR(20) DEFAULT 'LIGHT', keep_original BOOLEAN DEFAULT TRUE, allowed_formats JSONB, max_size_mb FLOAT DEFAULT 10.0, is_active BOOLEAN DEFAULT TRUE, sort_order INTEGER DEFAULT 0, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # ── Phase 2: inbox_mode on workflows ────────────────────────────────
            "ALTER TABLE cfg_workflows ADD COLUMN IF NOT EXISTS inbox_mode BOOLEAN DEFAULT FALSE",
            # ── Phase 2: SLA on workflow stages ─────────────────────────────────
            "ALTER TABLE cfg_workflow_stages ADD COLUMN IF NOT EXISTS sla_days INTEGER",
            "ALTER TABLE cfg_workflow_stages ADD COLUMN IF NOT EXISTS sla_warning_pct INTEGER DEFAULT 25",
            # ── Phase 2: Conditions on transitions ──────────────────────────────
            "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS has_condition BOOLEAN DEFAULT FALSE",
            "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS condition_form VARCHAR(100)",
            "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS condition_field VARCHAR(100)",
            "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS condition_operator VARCHAR(20)",
            "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS condition_value TEXT",
            "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS condition_value2 TEXT",
            # ── Phase 2: Workflow Forms (inbox-mode N-form mapping) ──────────────
            "CREATE TABLE IF NOT EXISTS cfg_workflow_forms (id SERIAL PRIMARY KEY, workflow_code VARCHAR(50) NOT NULL, form_code VARCHAR(50) NOT NULL, stage_code VARCHAR(30) NOT NULL, order_index INTEGER DEFAULT 0, is_required BOOLEAN DEFAULT TRUE, UNIQUE(workflow_code, form_code, stage_code))",
            "ALTER TABLE cfg_workflow_forms DROP CONSTRAINT IF EXISTS cfg_workflow_forms_workflow_code_form_code_key",
            "ALTER TABLE cfg_workflow_forms ADD CONSTRAINT cfg_workflow_forms_wf_form_stage_unique UNIQUE (workflow_code, form_code, stage_code) DEFERRABLE INITIALLY DEFERRED",
            # ── Phase 2: Workflow Documents (doc types per stage) ────────────────
            "CREATE TABLE IF NOT EXISTS cfg_workflow_documents (id SERIAL PRIMARY KEY, workflow_code VARCHAR(50) NOT NULL, stage_code VARCHAR(30) NOT NULL, doc_type_code VARCHAR(50) NOT NULL, gate_type VARCHAR(20) DEFAULT 'SAVE_ONLY', is_required BOOLEAN DEFAULT FALSE, order_index INTEGER DEFAULT 0)",
            # ── Phase 2: Applications ─────────────────────────────────────────────
            "CREATE TABLE IF NOT EXISTS app_applications (id SERIAL PRIMARY KEY, application_number VARCHAR(50) UNIQUE, workflow_code VARCHAR(50) NOT NULL, current_stage_code VARCHAR(30), current_assignee_id INTEGER, status VARCHAR(30) DEFAULT 'DRAFT', created_by INTEGER, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), submitted_at TIMESTAMP WITH TIME ZONE, sla_due_at TIMESTAMP WITH TIME ZONE)",
            "CREATE TABLE IF NOT EXISTS app_form_records (id SERIAL PRIMARY KEY, application_id INTEGER NOT NULL REFERENCES app_applications(id) ON DELETE CASCADE, form_code VARCHAR(50) NOT NULL, record_id INTEGER NOT NULL, stage_code VARCHAR(30) NOT NULL, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            "CREATE TABLE IF NOT EXISTS app_stage_tracking (id SERIAL PRIMARY KEY, application_id INTEGER NOT NULL REFERENCES app_applications(id) ON DELETE CASCADE, stage_code VARCHAR(30) NOT NULL, assignee_id INTEGER, started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), completed_at TIMESTAMP WITH TIME ZONE, sla_days INTEGER, sla_due_at TIMESTAMP WITH TIME ZONE, action_taken VARCHAR(30), remarks TEXT, completed_by INTEGER)",
            # ── Phase 2: doc_uploads extra columns for application tracking ───────
            "ALTER TABLE doc_uploads ADD COLUMN IF NOT EXISTS application_id INTEGER REFERENCES app_applications(id) ON DELETE SET NULL",
            "ALTER TABLE doc_uploads ADD COLUMN IF NOT EXISTS doc_type_code VARCHAR(50)",
            "ALTER TABLE doc_uploads ADD COLUMN IF NOT EXISTS stage_code VARCHAR(30)",
            "ALTER TABLE doc_uploads ADD COLUMN IF NOT EXISTS original_size_bytes BIGINT",
            "ALTER TABLE doc_uploads ADD COLUMN IF NOT EXISTS stored_size_bytes BIGINT",
            "ALTER TABLE doc_uploads ADD COLUMN IF NOT EXISTS compression_applied BOOLEAN DEFAULT FALSE",
            # ── Lookup Designer — named SQL lookup queries ────────────────────────
            "CREATE TABLE IF NOT EXISTS cfg_gen_lookups (id SERIAL PRIMARY KEY, lookup_code VARCHAR(50) UNIQUE NOT NULL, display_name VARCHAR(150) NOT NULL, description TEXT, sql_template TEXT NOT NULL, is_active BOOLEAN DEFAULT TRUE, created_by INTEGER, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # ── LOV mapping — master column → form field auto-fill on selection ────
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS lov_mapping JSONB",
            # ── Backend-only tables (no form UI generated) ───────────────────────
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS is_backend_only BOOLEAN DEFAULT FALSE",
            # ── Procedure Manager ────────────────────────────────────────────────
            "CREATE TABLE IF NOT EXISTS cfg_procedures (id SERIAL PRIMARY KEY, name VARCHAR(100) UNIQUE NOT NULL, display_name VARCHAR(200) NOT NULL, description TEXT, sql TEXT NOT NULL, is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # ── Form Rules (post-save automation) ────────────────────────────────
            "CREATE TABLE IF NOT EXISTS cfg_form_rules (id SERIAL PRIMARY KEY, form_code VARCHAR(50) NOT NULL, event VARCHAR(50) NOT NULL, status_to VARCHAR(30), condition_field VARCHAR(100), condition_operator VARCHAR(20), condition_value TEXT, sql TEXT NOT NULL, description TEXT, order_index INTEGER DEFAULT 0, is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            # ── Multi-select columns ─────────────────────────────────────────────
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_multi_select BOOLEAN DEFAULT FALSE",
            # ── Per-column dropdown page size ────────────────────────────────────
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS lookup_limit INTEGER DEFAULT NULL",
            # ── Read-only field flag ─────────────────────────────────────────────
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_readonly BOOLEAN DEFAULT FALSE",
            # ── Character case constraint (upper/lower/null=any) ─────────────────
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS char_case VARCHAR(10) DEFAULT NULL",
            # ── List page system column visibility ───────────────────────────────
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_ref BOOLEAN DEFAULT TRUE",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_status BOOLEAN DEFAULT TRUE",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_date BOOLEAN DEFAULT TRUE",
            # ── Integration Manager (new schema) — idempotent column additions ──
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS name VARCHAR(100)",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS display_name VARCHAR(200)",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS description TEXT",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS integration_type VARCHAR(20) DEFAULT 'EXTERNAL'",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS method VARCHAR(10) DEFAULT 'GET'",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS url TEXT",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS headers JSONB DEFAULT '{}'",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS auth_type VARCHAR(20) DEFAULT 'NONE'",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS auth_value TEXT",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS auth_key_name VARCHAR(100)",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS body_template TEXT",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS query_params JSONB DEFAULT '{}'",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS timeout_seconds INTEGER DEFAULT 30",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS table_name VARCHAR(100)",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS query_sql TEXT",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS last_tested_at TIMESTAMP WITH TIME ZONE",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS last_test_status VARCHAR(20)",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS last_test_message TEXT",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS params_config JSONB DEFAULT '[]'",
            "ALTER TABLE cfg_integrations ADD COLUMN IF NOT EXISTS response_config JSONB DEFAULT '{}'",
            # ── Custom Pages (Monaco IDE) ────────────────────────────────────────
            "CREATE TABLE IF NOT EXISTS cfg_custom_pages (id SERIAL PRIMARY KEY, page_code VARCHAR(50) UNIQUE NOT NULL, page_title VARCHAR(200) NOT NULL, description TEXT, icon VARCHAR(50) DEFAULT 'FileCode2', source_code TEXT DEFAULT '', is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())",
            "ALTER TABLE cfg_custom_pages ADD COLUMN IF NOT EXISTS module_code VARCHAR(50)",
            "ALTER TABLE cfg_custom_pages ADD COLUMN IF NOT EXISTS order_index INTEGER DEFAULT 50",
            # ── Save button position per form ────────────────────────────────────
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS save_button_position VARCHAR(20) DEFAULT 'BOTTOM'",
            # ── Transaction form linkage ─────────────────────────────────────────
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS is_transaction BOOLEAN DEFAULT FALSE",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS t_code_id BIGINT",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS doc_series_id BIGINT",
            "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS section_order JSONB",
            "ALTER TABLE doc_series ALTER COLUMN form_code DROP NOT NULL",
            # ── Document Series (record numbering config) ────────────────────
            """CREATE TABLE IF NOT EXISTS doc_series (
                id                   BIGSERIAL PRIMARY KEY,
                tenant_id            BIGINT NOT NULL REFERENCES tenant_master(tenant_id),
                series_name          VARCHAR(100) NOT NULL,
                form_code            VARCHAR(50)  NOT NULL,
                prefix               VARCHAR(20)  NOT NULL,
                separator            VARCHAR(5)   NOT NULL DEFAULT '/',
                zero_padding         INTEGER      NOT NULL DEFAULT 5,
                reset_period         VARCHAR(20)  NOT NULL,
                fy_start_month       INTEGER      NOT NULL DEFAULT 4,
                include_period_in_no BOOLEAN      NOT NULL DEFAULT TRUE,
                period_format        VARCHAR(20)  NOT NULL DEFAULT 'YYYY-MM',
                scope_level          VARCHAR(20)  NOT NULL DEFAULT 'TENANT',
                scope_entity_id      BIGINT,
                scope_branch_id      BIGINT,
                is_active            BOOLEAN      NOT NULL DEFAULT TRUE,
                created_at           TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                updated_at           TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            )""",
            """CREATE TABLE IF NOT EXISTS doc_series_counter (
                id           BIGSERIAL PRIMARY KEY,
                series_id    BIGINT NOT NULL REFERENCES doc_series(id) ON DELETE CASCADE,
                period_key   VARCHAR(20) NOT NULL,
                seq_name     VARCHAR(100) NOT NULL,
                reset_at     TIMESTAMP WITH TIME ZONE,
                reset_reason VARCHAR(500),
                created_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                CONSTRAINT uq_doc_series_counter UNIQUE (series_id, period_key)
            )""",
            "CREATE INDEX IF NOT EXISTS idx_doc_series_lookup ON doc_series (form_code, is_active, scope_level, scope_entity_id, scope_branch_id)",
            "ALTER TABLE doc_series ALTER COLUMN tenant_id DROP NOT NULL",
            "ALTER TABLE doc_series ADD COLUMN IF NOT EXISTS target_column VARCHAR(50)",
            "ALTER TABLE doc_series ADD COLUMN IF NOT EXISTS trans_type_code VARCHAR(20)",
            "ALTER TABLE doc_series ADD COLUMN IF NOT EXISTS start_from INTEGER NOT NULL DEFAULT 1",
            "ALTER TABLE doc_series ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE doc_series DROP COLUMN IF EXISTS series_name",
            # ── Transaction Type Code master ─────────────────────────────────────
            """CREATE TABLE IF NOT EXISTS t_code (
                id               BIGSERIAL PRIMARY KEY,
                tenant_id        BIGINT REFERENCES tenant_master(tenant_id),
                entity_id        BIGINT REFERENCES entity_master(entity_id),
                trans_type_code  VARCHAR(10)  NOT NULL,
                trans_type_name  VARCHAR(100) NOT NULL,
                trans_nature     VARCHAR(20)  NOT NULL,
                module_name      VARCHAR(30)  NOT NULL,
                inventory_effect VARCHAR(20)  NOT NULL DEFAULT 'NONE',
                accounting_effect BOOLEAN     NOT NULL DEFAULT FALSE,
                document_flow_stage VARCHAR(30),
                source_party_type   VARCHAR(30),
                requires_approval   BOOLEAN   NOT NULL DEFAULT TRUE,
                requires_reference  BOOLEAN   NOT NULL DEFAULT FALSE,
                is_active           BOOLEAN   NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
            )""",
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_t_code_trans_type ON t_code (COALESCE(tenant_id,0), COALESCE(entity_id,0), trans_type_code)",
            # Set sequence so IDs start at 111 (safe on restart: keeps max of current max vs 110)
            "SELECT setval('t_code_id_seq', GREATEST((SELECT COALESCE(MAX(id), 110) FROM t_code), 110), true)",
            # ── Seed: standard transaction types ────────────────────────────────
            """INSERT INTO t_code (tenant_id, entity_id, trans_type_code, trans_type_name, trans_nature, module_name, inventory_effect, accounting_effect, document_flow_stage, source_party_type, requires_approval, requires_reference, is_active) VALUES
(NULL,NULL,'PQ' ,'Purchase Quotation'              ,'PROCUREMENT','PURCHASE','NONE'    ,FALSE,'PRE_ORDER'   ,'VENDOR'  ,TRUE ,FALSE,TRUE),
(NULL,NULL,'PO' ,'Purchase Order'                  ,'PROCUREMENT','PURCHASE','NONE'    ,FALSE,'ORDER'       ,'VENDOR'  ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'SQ' ,'Sales Quotation'                 ,'SALES'      ,'SALES'  ,'NONE'    ,FALSE,'PRE_ORDER'   ,'CUSTOMER',TRUE ,FALSE,TRUE),
(NULL,NULL,'SO' ,'Sales Order'                     ,'SALES'      ,'SALES'  ,'NONE'    ,FALSE,'ORDER'       ,'CUSTOMER',TRUE ,TRUE ,TRUE),
(NULL,NULL,'GRN','Receipt Note / GRN'              ,'INVENTORY'  ,'PURCHASE','IN'     ,FALSE,'RECEIPT'     ,'VENDOR'  ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'DC' ,'Delivery Challan / Delivery Note','INVENTORY'  ,'SALES'  ,'OUT'     ,FALSE,'DISPATCH'    ,'CUSTOMER',TRUE ,TRUE ,TRUE),
(NULL,NULL,'SI' ,'Sales Invoice'                   ,'ACCOUNTING' ,'SALES'  ,'OUT'     ,TRUE ,'INVOICE'     ,'CUSTOMER',TRUE ,TRUE ,TRUE),
(NULL,NULL,'SR' ,'Sales Return'                    ,'ACCOUNTING' ,'SALES'  ,'IN'      ,TRUE ,'RETURN'      ,'CUSTOMER',TRUE ,TRUE ,TRUE),
(NULL,NULL,'PI' ,'Purchase Invoice'                ,'ACCOUNTING' ,'PURCHASE','IN'     ,TRUE ,'INVOICE'     ,'VENDOR'  ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'PR' ,'Purchase Return'                 ,'ACCOUNTING' ,'PURCHASE','OUT'    ,TRUE ,'RETURN'      ,'VENDOR'  ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'OBV','Opening Balance Voucher'         ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'OPENING'     ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'JV' ,'Journal Voucher'                 ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'JOURNAL'     ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'RV' ,'Receipt Voucher'                 ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'RECEIPT'     ,'CUSTOMER',TRUE ,TRUE ,TRUE),
(NULL,NULL,'PV' ,'Payment Voucher'                 ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'PAYMENT'     ,'VENDOR'  ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'CV' ,'Contra Voucher'                  ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'CONTRA'      ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'DN' ,'Debit Note'                      ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'ADJUSTMENT'  ,NULL      ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'CN' ,'Credit Note'                     ,'ACCOUNTING' ,'FINANCE','NONE'    ,TRUE ,'ADJUSTMENT'  ,NULL      ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'STJ','Stock Journal'                   ,'INVENTORY'  ,'STOCK'  ,'TRANSFER',TRUE ,'STOCK'       ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'STF','Stock Transfer'                  ,'INVENTORY'  ,'STOCK'  ,'TRANSFER',FALSE,'TRANSFER'    ,NULL      ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'MI' ,'Material Issue'                  ,'INVENTORY'  ,'STOCK'  ,'OUT'     ,TRUE ,'ISSUE'       ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'MR' ,'Material Receipt'                ,'INVENTORY'  ,'STOCK'  ,'IN'      ,TRUE ,'RECEIPT'     ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'PSV','Physical Stock Verification'     ,'INVENTORY'  ,'STOCK'  ,'ADJUST'  ,TRUE ,'VERIFICATION',NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'BCH','Bank Charges'                    ,'ACCOUNTING' ,'BANK'   ,'NONE'    ,TRUE ,'BANK'        ,NULL      ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'BTR','Bank Transfer'                   ,'ACCOUNTING' ,'BANK'   ,'NONE'    ,TRUE ,'BANK'        ,NULL      ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'FAC','Fixed Asset Capitalization'      ,'ACCOUNTING' ,'ASSET'  ,'NONE'    ,TRUE ,'ASSET'       ,'VENDOR'  ,TRUE ,TRUE ,TRUE),
(NULL,NULL,'DEP','Depreciation Posting'            ,'ACCOUNTING' ,'ASSET'  ,'NONE'    ,TRUE ,'DEPRECIATION',NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'MEA','Month-end Adjustment Entry'      ,'ACCOUNTING' ,'CLOSING','NONE'    ,TRUE ,'CLOSING'     ,NULL      ,TRUE ,FALSE,TRUE),
(NULL,NULL,'YEA','Year-end Adjustment Entry'       ,'ACCOUNTING' ,'CLOSING','NONE'    ,TRUE ,'CLOSING'     ,NULL      ,TRUE ,FALSE,TRUE)
ON CONFLICT DO NOTHING""",
            # ── Code Master: entity field ────────────────────────────────────────
            "ALTER TABLE code_master ADD COLUMN IF NOT EXISTS entity VARCHAR(100)",
        ]
        for sql in migrations:
            try:
                async with db.begin_nested():   # savepoint — one failure won't abort the rest
                    await db.execute(text(sql))
            except Exception:
                pass  # column/table already exists or not yet needed

        # ── 0b. Dynamic: add org-scope columns to ALL existing form_ tables ──
        _form_tables_res = await db.execute(text(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_schema = 'public' AND table_name LIKE 'form_%'"
        ))
        for (_tname,) in _form_tables_res.all():
            for _col in ("tenant_id", "entity_id", "branch_id"):
                try:
                    async with db.begin_nested():
                        await db.execute(text(
                            f"ALTER TABLE {_tname} ADD COLUMN IF NOT EXISTS {_col} INTEGER"
                        ))
                except Exception:
                    pass
        await db.commit()

        # ── 1. Generic roles ──────────────────────────────────────────────
        generic_roles = [
            {"role_code": "role_ADMIN",     "role_name": "Administrator",   "role_category": "ADMIN"},
            {"role_code": "role_MAKER",     "role_name": "Maker",           "role_category": "MAKER"},
            {"role_code": "role_CHECKER",   "role_name": "Checker",         "role_category": "CHECKER"},
            {"role_code": "role_APPROVER",  "role_name": "Approver",        "role_category": "APPROVER"},
            {"role_code": "role_AUDITOR",   "role_name": "Auditor",         "role_category": "AUDITOR"},
            {"role_code": "role_VIEW_ONLY", "role_name": "View Only",       "role_category": "VIEW_ONLY"},
        ]
        role_map = {}  # role_code → Role object
        for rd in generic_roles:
            ex = await db.execute(select(Role).where(Role.role_code == rd["role_code"]))
            role_obj = ex.scalar_one_or_none()
            if not role_obj:
                role_obj = Role(**rd)
                db.add(role_obj)
                await db.flush()
            elif role_obj.role_category != rd["role_category"]:
                role_obj.role_category = rd["role_category"]
            role_map[rd["role_code"]] = role_obj

        # ── 2. Migrate old module-specific roles ──────────────────────────
        # Map old codes → new generic code
        LEGACY_ROLE_MAP = {
            "BUDGET_MAKER":     "role_MAKER",
            "BUDGET_CHECKER":   "role_CHECKER",
            "BUDGET_APPROVER":  "role_APPROVER",
            "SANCTION_MAKER":   "role_MAKER",
            "SANCTION_APPROVER":"role_APPROVER",
        }
        for old_code, new_code in LEGACY_ROLE_MAP.items():
            old_ex = await db.execute(select(Role).where(Role.role_code == old_code))
            old_role = old_ex.scalar_one_or_none()
            if not old_role:
                continue
            new_role = role_map.get(new_code)
            if not new_role:
                continue
            # Reassign all user_roles from old → new
            ur_ex = await db.execute(select(UserRole).where(UserRole.role_id == old_role.id))
            for ur in ur_ex.scalars().all():
                # Check if user already has the new role
                already_ex = await db.execute(
                    select(UserRole).where(UserRole.user_id == ur.user_id, UserRole.role_id == new_role.id)
                )
                if not already_ex.scalar_one_or_none():
                    db.add(UserRole(user_id=ur.user_id, role_id=new_role.id))
                await db.delete(ur)
            await db.delete(old_role)

        # ── 3 & 4. Users are seeded in step 7c after org hierarchy is established ─

        # ── 5. GLOBAL workflow — single workflow for all forms ───────────────
        from app.models.config_models import CfgWorkflow, CfgWorkflowTransition
        gl_ex = await db.execute(select(CfgWorkflow).where(CfgWorkflow.workflow_code == "GLOBAL"))
        if not gl_ex.scalar_one_or_none():
            db.add(CfgWorkflow(
                workflow_code="GLOBAL",
                workflow_name="Global Workflow",
                initial_status="DRAFT",
            ))
        await db.flush()

        # Always refresh GLOBAL transitions — single source of truth
        await db.execute(
            delete(CfgWorkflowTransition).where(CfgWorkflowTransition.workflow_code == "GLOBAL")
        )
        # fmt: (from_status, to_status, action_code, action_label, required_role, order_index)
        for fr, to, code, label, roles, idx in [
            # DRAFT
            ("DRAFT",     "SUBMITTED", "SUBMIT",  "Submit for Review",     "role_MAKER,role_ADMIN",    0),
            # RETURNED
            ("RETURNED",  "SUBMITTED", "SUBMIT",  "Resubmit",              "role_MAKER,role_ADMIN",    0),
            # SUBMITTED
            ("SUBMITTED", "VERIFIED",  "VERIFY",  "Forward to Approver",   "role_CHECKER,role_ADMIN",  0),
            ("SUBMITTED", "APPROVED",  "APPROVE", "Approve",               "role_APPROVER,role_ADMIN", 1),
            ("SUBMITTED", "RETURNED",  "RETURN",  "Return for Correction", "role_ADMIN",               2),
            ("SUBMITTED", "REJECTED",  "REJECT",  "Reject",                "role_APPROVER,role_ADMIN", 3),
            # VERIFIED
            ("VERIFIED",  "APPROVED",  "APPROVE", "Approve",               "role_APPROVER,role_ADMIN", 0),
            ("VERIFIED",  "REJECTED",  "REJECT",  "Reject",                "role_APPROVER,role_ADMIN", 1),
            ("VERIFIED",  "RETURNED",  "RETURN",  "Return for Correction", "role_ADMIN",               2),
            # APPROVED
            ("APPROVED",  "CANCELLED", "CANCEL",  "Cancel",                "role_APPROVER,role_ADMIN", 0),
        ]:
            db.add(CfgWorkflowTransition(
                workflow_code="GLOBAL",
                from_status=fr, to_status=to,
                action_code=code, action_label=label,
                required_role=roles, order_index=idx, is_active=True,
            ))

        # ── 5b. GLOBAL workflow stages ───────────────────────────────────
        from app.models.config_models import CfgWorkflowStage
        wf_stages_ex = await db.execute(
            select(CfgWorkflowStage).where(CfgWorkflowStage.workflow_code == "GLOBAL")
        )
        if not wf_stages_ex.scalars().first():
            for code, order in [("MAKER", 1), ("CHECKER", 2), ("APPROVER", 3)]:
                db.add(CfgWorkflowStage(workflow_code="GLOBAL", stage_code=code, order_index=order, is_active=True))

        # ── 6b. Stage Catalog ────────────────────────────────────────────
        from app.models.config_models import CfgStageCatalog
        SYSTEM_STAGES = [
            ("MAKER",    "Maker",    "bg-blue-100 text-blue-700 border-blue-300",    1),
            ("CHECKER",  "Checker",  "bg-indigo-100 text-indigo-700 border-indigo-300", 2),
            ("APPROVER", "Approver", "bg-green-100 text-green-700 border-green-300",  3),
            ("AUDITOR",  "Auditor",  "bg-amber-100 text-amber-700 border-amber-300",  4),
            ("VIEW_ONLY","View Only","bg-slate-100 text-slate-700 border-slate-300",  5),
        ]
        for code, name, color, order in SYSTEM_STAGES:
            ex = await db.execute(select(CfgStageCatalog).where(CfgStageCatalog.stage_code == code))
            if not ex.scalar_one_or_none():
                db.add(CfgStageCatalog(stage_code=code, stage_name=name, stage_color=color, is_system=True, order_index=order))

        # ── 7b. Org hierarchy seed (Virtual Galaxy tenant / entity / branch) ──
        vg_tenant_ex = await db.execute(
            select(TenantMaster).where(TenantMaster.tenant_code == "VG")
        )
        vg_tenant = vg_tenant_ex.scalar_one_or_none()
        if not vg_tenant:
            vg_tenant = TenantMaster(
                tenant_code="VG",
                tenant_name="Virtual Galaxy",
                tenant_status="ACTIVE",
            )
            db.add(vg_tenant)
            await db.flush()

        vg_entity_ex = await db.execute(
            select(EntityMaster).where(
                EntityMaster.tenant_id == vg_tenant.tenant_id,
                EntityMaster.entity_code == "VG001",
            )
        )
        vg_entity = vg_entity_ex.scalar_one_or_none()
        if not vg_entity:
            vg_entity = EntityMaster(
                tenant_id=vg_tenant.tenant_id,
                entity_code="VG001",
                entity_name="Virtual Galaxy Infotech",
                entity_type="COMPANY",
                is_head_entity=True,
                is_active=True,
                is_deleted=False,
            )
            db.add(vg_entity)
            await db.flush()

        vg_branch_ex = await db.execute(
            select(BranchMaster).where(
                BranchMaster.tenant_id == vg_tenant.tenant_id,
                BranchMaster.entity_id == vg_entity.entity_id,
                BranchMaster.branch_code == "HO",
            )
        )
        vg_branch = vg_branch_ex.scalar_one_or_none()
        if not vg_branch:
            vg_branch = BranchMaster(
                tenant_id=vg_tenant.tenant_id,
                entity_id=vg_entity.entity_id,
                branch_code="HO",
                branch_name="Head Office",
                branch_type="HO",
                is_head_office=True,
                is_active=True,
                is_deleted=False,
            )
            db.add(vg_branch)
            await db.flush()

        # ── 7c. Clean-slate demo users ────────────────────────────────────
        # Create only if they don't exist yet — preserves users added via admin UI.
        demo_users = [
            {
                "login_id": "admin",     "full_name": "System Administrator",
                "password": "admin@123", "is_superuser": True,
                "tenant_id": None,                    "entity_id": None,                    "branch_id": None,
                "role": None,
            },
            {
                "login_id": "vg.entity", "full_name": "VG Entity Manager",
                "password": "entity@123", "is_superuser": False,
                "tenant_id": vg_tenant.tenant_id,     "entity_id": vg_entity.entity_id,    "branch_id": None,
                "role": "role_MAKER",
            },
            {
                "login_id": "ho.user1",  "full_name": "HO Branch User 1",
                "password": "branch@123", "is_superuser": False,
                "tenant_id": vg_tenant.tenant_id,     "entity_id": vg_entity.entity_id,    "branch_id": vg_branch.branch_id,
                "role": "role_CHECKER",
            },
            {
                "login_id": "ho.user2",  "full_name": "HO Branch User 2",
                "password": "branch@123", "is_superuser": False,
                "tenant_id": vg_tenant.tenant_id,     "entity_id": vg_entity.entity_id,    "branch_id": vg_branch.branch_id,
                "role": "role_APPROVER",
            },
        ]
        for ud in demo_users:
            ex_u = await db.execute(select(AppUser).where(AppUser.login_id == ud["login_id"]))
            if ex_u.scalar_one_or_none():
                continue
            u_obj = AppUser(
                login_id=ud["login_id"],
                full_name=ud["full_name"],
                email=f"{ud['login_id'].replace('.','_')}@gfp.local",
                password_hash=hash_password(ud["password"]),
                is_superuser=ud["is_superuser"],
                is_active=True,
                tenant_id=ud["tenant_id"],
                entity_id=ud["entity_id"],
                branch_id=ud["branch_id"],
            )
            db.add(u_obj)
            await db.flush()
            if ud["role"]:
                role_obj = role_map.get(ud["role"])
                if role_obj:
                    db.add(UserRole(user_id=u_obj.id, role_id=role_obj.id))

        # ── 8. Field Library ──────────────────────────────────────────────
        from app.models.config_models import CfgFieldLibrary
        # (code, label, dtype, ref_type, ref_target, required, show_list, is_common, category, order, help)
        all_library_fields = [
            # Common fields — auto-added to every new form
            ("financial_year_id",     "Financial Year",               "INTEGER", "MASTER", "financial_years", True,  True,  True,  "COMMON",                  1,  None),
            ("department_id",         "Department",                   "INTEGER", "MASTER", "departments",     True,  True,  True,  "COMMON",                  2,  None),
            ("office_id",             "Office",                       "INTEGER", "MASTER", "offices",         True,  True,  True,  "COMMON",                  3,  None),
            ("transaction_date",      "Transaction Date",             "DATE",    None,     None,              True,  True,  True,  "COMMON",                  4,  None),
            ("narration",             "Narration / Purpose",          "TEXT",    None,     None,              True,  False, True,  "COMMON",                  5,  None),
            ("amount",                "Amount",                       "NUMERIC", None,     None,              False, True,  True,  "COMMON",                  6,  None),
            # Budget-wide shared fields
            ("budget_head_id",        "Budget Head / Account Head",   "INTEGER", "MASTER", "budget_heads",    True,  True,  False, "BUDGET",                  10, "Select the budget head / account head"),
            ("remarks",               "Remarks",                      "TEXT",    None,     None,              False, False, False, "BUDGET",                  11, None),
            ("justification",         "Justification",                "TEXT",    None,     None,              False, False, False, "BUDGET",                  12, None),
            ("available_balance",     "Available Balance (Rs.)",      "NUMERIC", None,     None,              False, False, False, "BUDGET",                  13, "Current uncommitted balance (auto-calculated)"),
            ("document_reference",    "Document Reference No.",       "VARCHAR", None,     None,              False, False, False, "BUDGET",                  14, None),
            ("effective_date",        "Effective Date",               "DATE",    None,     None,              False, True,  False, "BUDGET",                  15, None),
            ("approved_by",           "Approved By",                  "VARCHAR", None,     None,              False, False, False, "BUDGET",                  16, None),
            ("applicable_module",     "Applicable Module",            "VARCHAR", "STATIC", None,              False, True,  False, "BUDGET",                  17, None),
            # Budget Allocation
            ("source_authority",      "Source Authority",             "VARCHAR", None,     None,              True,  False, False, "BUDGET_ALLOCATION",        20, "Sanctioning/allotting authority name or reference"),
            ("allocation_date",       "Allocation Date",              "DATE",    None,     None,              False, True,  False, "BUDGET_ALLOCATION",        21, None),
            ("release_tranche",       "Release Tranche",              "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_ALLOCATION",        22, None),
            ("conditions",            "Conditions / Restrictions",    "TEXT",    None,     None,              False, False, False, "BUDGET_ALLOCATION",        23, None),
            ("utilization_rule",      "Utilization Rule",             "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_ALLOCATION",        24, None),
            ("freeze_flag",           "Freeze on Approval",           "BOOLEAN", None,     None,              False, False, False, "BUDGET_ALLOCATION",        25, "Lock from modification after approval"),
            # Budget Estimate
            ("proposed_amount",       "Proposed Amount (Rs.)",        "NUMERIC", None,     None,              True,  True,  False, "BUDGET_ESTIMATE",          30, None),
            ("basis_of_estimate",     "Basis of Estimate",            "TEXT",    None,     None,              True,  False, False, "BUDGET_ESTIMATE",          31, None),
            ("program_category",      "Program / Category",           "VARCHAR", "STATIC", None,              True,  True,  False, "BUDGET_ESTIMATE",          32, None),
            ("prior_year_actual",     "Prior Year Actual (Rs.)",      "NUMERIC", None,     None,              False, False, False, "BUDGET_ESTIMATE",          33, "Auto-filled if available"),
            ("demand_number",         "Demand Number",                "VARCHAR", None,     None,              False, False, False, "BUDGET_ESTIMATE",          34, "Grant/Demand number if applicable"),
            ("current_year_sanctioned","Current Year Sanctioned (Rs.)","NUMERIC",None,    None,              False, False, False, "BUDGET_ESTIMATE",          35, "Sanctioned amount for current year"),
            ("priority",              "Priority",                     "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_ESTIMATE",          36, None),
            ("is_recurring",          "Nature of Expenditure",        "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_ESTIMATE",          37, None),
            # Budget Distribution
            ("parent_allocation_id",  "Parent Allocation",            "INTEGER", "FORM",   "budget_allocation",True, True,  False, "BUDGET_DISTRIBUTION",      40, "Link to the parent approved allocation"),
            ("distribution_amount",   "Distribution Amount (Rs.)",    "NUMERIC", None,     None,              True,  True,  False, "BUDGET_DISTRIBUTION",      41, None),
            ("distribution_percentage","Distribution Percentage (%)", "NUMERIC", None,     None,              False, False, False, "BUDGET_DISTRIBUTION",      42, "Percentage of parent allocation being distributed"),
            ("purpose",               "Purpose / Description",        "TEXT",    None,     None,              False, False, False, "BUDGET_DISTRIBUTION",      43, None),
            ("valid_from",            "Valid From",                   "DATE",    None,     None,              False, False, False, "BUDGET_DISTRIBUTION",      44, None),
            ("valid_to",              "Valid To",                     "DATE",    None,     None,              False, False, False, "BUDGET_DISTRIBUTION",      45, None),
            ("budget_control_level",  "Budget Control Level",         "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_DISTRIBUTION",      46, None),
            # Budget Control Rule
            ("rule_code",             "Rule Code",                    "VARCHAR", None,     None,              True,  True,  False, "BUDGET_CONTROL_RULE",      50, "Unique code e.g. BCR-001"),
            ("rule_name",             "Rule Name",                    "VARCHAR", None,     None,              True,  True,  False, "BUDGET_CONTROL_RULE",      51, None),
            ("transaction_type",      "Transaction Type",             "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_CONTROL_RULE",      52, None),
            ("control_type",          "Control Type",                 "VARCHAR", "STATIC", None,              False, True,  False, "BUDGET_CONTROL_RULE",      53, None),
            ("warning_threshold",     "Warning Threshold (%)",        "NUMERIC", None,     None,              False, False, False, "BUDGET_CONTROL_RULE",      54, "Show warning when utilization exceeds this %"),
            ("hard_stop_threshold",   "Hard Stop Threshold (%)",      "NUMERIC", None,     None,              False, False, False, "BUDGET_CONTROL_RULE",      55, "Block transaction when utilization exceeds this %"),
            ("is_active",             "Active Status",                "BOOLEAN", None,     None,              False, True,  False, "BUDGET_CONTROL_RULE",      56, None),
            # Budget Freeze
            ("period",                "Period",                       "VARCHAR", None,     None,              True,  True,  False, "BUDGET_FREEZE",            60, "e.g. April 2025, Q1 2025-26, Full Year"),
            ("freeze_type",           "Freeze Type",                  "VARCHAR", "STATIC", None,              False, True,  False, "BUDGET_FREEZE",            61, None),
            ("reason",                "Freeze Reason",                "TEXT",    None,     None,              False, False, False, "BUDGET_FREEZE",            62, None),
            ("allowed_exceptions",    "Allowed Exceptions",           "TEXT",    None,     None,              False, False, False, "BUDGET_FREEZE",            63, "Transactions permitted during freeze"),
            ("effective_timestamp",   "Effective From (Timestamp)",   "TIMESTAMP",None,   None,              False, True,  False, "BUDGET_FREEZE",            64, None),
            ("unfreeze_rule",         "Unfreeze Rule / Condition",    "TEXT",    None,     None,              False, False, False, "BUDGET_FREEZE",            65, "Condition under which freeze is lifted"),
            # Budget Re-appropriation
            ("from_office_id",        "From Office",                  "INTEGER", "MASTER", "offices",         True,  False, False, "BUDGET_REAPPROPRIATION",   70, None),
            ("from_head_id",          "From Budget Head",             "INTEGER", "MASTER", "budget_heads",    True,  True,  False, "BUDGET_REAPPROPRIATION",   71, None),
            ("to_head_id",            "To Budget Head",               "INTEGER", "MASTER", "budget_heads",    True,  True,  False, "BUDGET_REAPPROPRIATION",   72, None),
            ("to_office_id",          "To Office",                    "INTEGER", "MASTER", "offices",         True,  False, False, "BUDGET_REAPPROPRIATION",   73, None),
            ("transfer_amount",       "Transfer Amount (Rs.)",        "NUMERIC", None,     None,              True,  True,  False, "BUDGET_REAPPROPRIATION",   74, None),
            ("transfer_date",         "Transfer Date",                "DATE",    None,     None,              False, True,  False, "BUDGET_REAPPROPRIATION",   75, None),
            ("rule_reference",        "Rule / Delegation Reference",  "VARCHAR", None,     None,              False, False, False, "BUDGET_REAPPROPRIATION",   76, "Applicable delegation or financial rule reference"),
            ("impact_note",           "Impact Note",                  "TEXT",    None,     None,              False, False, False, "BUDGET_REAPPROPRIATION",   77, "Impact on other programmes if funds are re-appropriated"),
            # Supplementary Budget
            ("existing_provision",    "Existing Provision (Rs.)",     "NUMERIC", None,     None,              True,  True,  False, "BUDGET_SUPPLEMENTARY",     80, "Current year approved budget provision"),
            ("additional_amount",     "Additional Requirement (Rs.)", "NUMERIC", None,     None,              True,  True,  False, "BUDGET_SUPPLEMENTARY",     81, "Additional amount being requested"),
            ("urgency_category",      "Urgency Category",             "VARCHAR", "STATIC", None,              False, False, False, "BUDGET_SUPPLEMENTARY",     82, None),
            ("expected_utilization",  "Expected Utilization Plan",    "TEXT",    None,     None,              False, False, False, "BUDGET_SUPPLEMENTARY",     83, "How the additional amount will be utilized"),
            # Budget Surrender
            ("surrender_amount",      "Surrender Amount (Rs.)",       "NUMERIC", None,     None,              True,  True,  False, "BUDGET_SURRENDER",         90, None),
            ("reason_category",       "Reason Category",              "VARCHAR", "STATIC", None,              True,  True,  False, "BUDGET_SURRENDER",         91, None),
            ("surrender_date",        "Surrender Date",               "DATE",    None,     None,              False, True,  False, "BUDGET_SURRENDER",         92, None),
            ("linked_allocation_id",  "Linked Allocation",            "INTEGER", "FORM",   "budget_allocation",False,False, False, "BUDGET_SURRENDER",         93, "Link to the original approved allocation being surrendered"),
            ("supporting_note",       "Supporting Note",              "TEXT",    None,     None,              False, False, False, "BUDGET_SURRENDER",         94, None),
        ]
        for fc, fl, dt, rt, rtgt, req, sil, common, cat, order, help_text in all_library_fields:
            ex = await db.execute(
                select(CfgFieldLibrary).where(CfgFieldLibrary.field_code == fc)
            )
            if not ex.scalar_one_or_none():
                db.add(CfgFieldLibrary(
                    field_code=fc, field_label=fl, data_type=dt,
                    ref_type=rt, ref_target=rtgt,
                    is_required=req, show_in_list=sil,
                    is_common_field=common, category=cat,
                    order_hint=order, help_text=help_text,
                ))

        # ── 9. Sample custom pages ────────────────────────────────────────
        from app.models.config_models import CfgCustomPage
        _sample_pages = [
            {
                "page_code":   "budget-dashboard",
                "page_title":  "Budget Dashboard",
                "description": "Sample custom page — budget allocation stats, status chart, and user list.",
                "icon":        "LayoutDashboard",
                "is_active":   True,
            },
        ]
        for sp in _sample_pages:
            _ex = await db.execute(
                select(CfgCustomPage).where(CfgCustomPage.page_code == sp["page_code"])
            )
            if not _ex.scalar_one_or_none():
                db.add(CfgCustomPage(**sp))

        await db.commit()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

# CORS — allow all origins for dev (restrict in production via .env)
origins = ["*"] if settings.ALLOWED_ORIGINS == "*" else settings.ALLOWED_ORIGINS.split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Register core routers ────────────────────────────────────────────────────
from app.routers.auth_router import router as auth_router
from app.routers.admin_router import router as admin_router
from app.routers.masters_router import router as masters_router
from app.routers.master_crud_router import router as master_crud_router
from app.routers.report_router import router as report_router
from app.routers.dashboard_router import router as dashboard_router
from app.routers.users_router import router as users_router
from app.routers.workflow_admin_router import router as workflow_admin_router
from app.routers.permissions_router import router as permissions_router
from app.routers.field_config_router import router as field_config_router
from app.routers.module_router import router as module_router
from app.routers.form_workflow_router import router as form_workflow_router
from app.routers.form_stage_router import router as form_stage_router
from app.routers.roles_router import router as roles_router
from app.routers.stage_catalog_router import router as stage_catalog_router
from app.routers.form_access_router import router as form_access_router
from app.routers.seed_router import router as seed_router
from app.routers.devtools_router import router as devtools_router
from app.routers.custom_master_router import router as custom_master_router
from app.routers.dashboard_admin_router import router as dashboard_admin_router
from app.routers.doc_checklist_admin_router import router as doc_checklist_admin_router
from app.routers.doc_upload_router import router as doc_upload_router
from app.routers.doc_types_router import router as doc_types_router
from app.routers.application_router import router as application_router
from app.routers.lookup_router import router as lookup_router
from app.routers.procedure_router import router as procedure_router
from app.routers.form_rules_router import router as form_rules_router
from app.routers.integration_router import router as integration_router, public_router as integration_public_router
from app.routers.custom_page_router import router as custom_page_router
from app.routers.entity_router import router as entity_router
from app.routers.branch_router import router as branch_router
from app.routers.doc_series_router import router as doc_series_router
from app.routers.deploy_router import router as deploy_router
from app.routers.code_master_router import router as code_master_router
from app.routers.audit_admin_router import router as audit_admin_router
app.include_router(auth_router, prefix="/api")
app.include_router(admin_router, prefix="/api")
app.include_router(masters_router, prefix="/api")
app.include_router(master_crud_router, prefix="/api")
app.include_router(report_router, prefix="/api")
app.include_router(dashboard_router, prefix="/api")
app.include_router(users_router, prefix="/api")
app.include_router(workflow_admin_router, prefix="/api")
app.include_router(permissions_router, prefix="/api")
app.include_router(field_config_router, prefix="/api")
app.include_router(module_router, prefix="/api")
app.include_router(form_workflow_router, prefix="/api")
app.include_router(form_stage_router, prefix="/api")
app.include_router(roles_router, prefix="/api")
app.include_router(stage_catalog_router, prefix="/api")
app.include_router(form_access_router, prefix="/api")
app.include_router(seed_router, prefix="/api")
app.include_router(devtools_router, prefix="/api")
app.include_router(custom_master_router, prefix="/api")
app.include_router(dashboard_admin_router, prefix="/api")
app.include_router(doc_checklist_admin_router, prefix="/api")
app.include_router(doc_upload_router, prefix="/api")
app.include_router(doc_types_router, prefix="/api")
app.include_router(application_router, prefix="/api")
app.include_router(lookup_router, prefix="/api")
app.include_router(procedure_router, prefix="/api")
app.include_router(form_rules_router, prefix="/api")
app.include_router(integration_router, prefix="/api")
app.include_router(integration_public_router, prefix="/api")
app.include_router(custom_page_router, prefix="/api")
app.include_router(entity_router, prefix="/api")
app.include_router(branch_router, prefix="/api")
app.include_router(doc_series_router, prefix="/api")
app.include_router(code_master_router, prefix="/api")
app.include_router(deploy_router,    prefix="/api")
app.include_router(audit_admin_router, prefix="/api")
from app.routers.grid_query_router import router as grid_query_router
app.include_router(grid_query_router, prefix="/api")
from app.routers.portal_users_router import router as portal_users_router
app.include_router(portal_users_router, prefix="/api")
from app.routers.portal_roles_router import router as portal_roles_router
app.include_router(portal_roles_router, prefix="/api")
from app.routers.platform_admin_router import router as platform_admin_router
app.include_router(platform_admin_router, prefix="/api")

# ─── Auto-register generated routers ─────────────────────────────────────────
# Wrapped in try/except per router so a single bad generated file cannot crash
# the entire backend on startup.
import app.generated.routers as gen_routers_pkg
for _, module_name, _ in pkgutil.iter_modules(gen_routers_pkg.__path__):
    if module_name == "__init__":
        continue
    try:
        module = importlib.import_module(f"app.generated.routers.{module_name}")
        if hasattr(module, "router"):
            app.include_router(module.router, prefix="/api")
    except Exception as _e:
        import logging
        logging.getLogger(__name__).error(
            "Failed to load generated router %s: %s", module_name, _e
        )


@app.get("/")
async def root():
    return {"app": settings.APP_NAME, "version": settings.APP_VERSION, "status": "running"}


@app.get("/api/health")
async def health():
    return {"status": "healthy", "app": settings.APP_NAME}
