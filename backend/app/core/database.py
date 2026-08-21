from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from app.core.config import settings

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def create_tables():
    from app.models.base import Base
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await run_migrations()


async def run_migrations():
    """Add columns that were introduced after initial table creation."""
    migrations = [
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS save_button_position VARCHAR(20) DEFAULT 'BOTTOM'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS is_backend_only BOOLEAN DEFAULT false",
        # ── UI Theme columns ──────────────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS primary_color VARCHAR(20) DEFAULT '#6366f1'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS section_style VARCHAR(20) DEFAULT 'card'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS form_columns INTEGER DEFAULT 4",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS form_width VARCHAR(20) DEFAULT 'normal'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS save_button_label VARCHAR(50) DEFAULT 'Save'",
        # ── Phase 2 UI Theme columns ──────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS header_style VARCHAR(20) DEFAULT 'gradient'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS input_style VARCHAR(20) DEFAULT 'outlined'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS label_position VARCHAR(20) DEFAULT 'top'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS section_config JSONB DEFAULT '{}'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_row_density VARCHAR(20) DEFAULT 'normal'",
        # ── Phase 3 & 4 ──────────────────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_columns_order JSONB DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS save_btn_variant VARCHAR(20) DEFAULT 'primary'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS new_record_label VARCHAR(100) DEFAULT NULL",
        # ── Phase 5 ──────────────────────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS header_color_2 VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS border_radius VARCHAR(20) DEFAULT 'rounded'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_zebra BOOLEAN DEFAULT FALSE",
        "ALTER TABLE cfg_doc_types ADD COLUMN IF NOT EXISTS category VARCHAR(100) DEFAULT NULL",
        "ALTER TABLE cfg_doc_checklist ADD COLUMN IF NOT EXISTS group_name VARCHAR(100) DEFAULT NULL",
        "ALTER TABLE cfg_doc_checklist ADD COLUMN IF NOT EXISTS group_policy VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_shuttle_field BOOLEAN DEFAULT false",
        # ── Audit Trail ───────────────────────────────────────────────────────
        """CREATE TABLE IF NOT EXISTS cfg_audit_config (
            id SERIAL PRIMARY KEY,
            table_code VARCHAR(100) UNIQUE NOT NULL,
            is_enabled BOOLEAN DEFAULT TRUE,
            capture_field_changes BOOLEAN DEFAULT TRUE,
            capture_stage_changes BOOLEAN DEFAULT TRUE,
            capture_doc_events BOOLEAN DEFAULT TRUE,
            retention_days INTEGER DEFAULT NULL,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        # Audit level tier: LOW | MID | FORENSIC
        "ALTER TABLE cfg_audit_config ADD COLUMN IF NOT EXISTS audit_level VARCHAR(20) DEFAULT 'MID'",
        """CREATE TABLE IF NOT EXISTS audit_log (
            id BIGSERIAL PRIMARY KEY,
            table_code VARCHAR(100) NOT NULL,
            record_id BIGINT NOT NULL,
            action VARCHAR(30) NOT NULL,
            changed_by_id INTEGER,
            changed_by_name VARCHAR(200),
            changed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            stage_from VARCHAR(30),
            stage_to VARCHAR(30),
            changes JSONB,
            ip_address VARCHAR(50),
            remarks TEXT
        )""",
        "CREATE INDEX IF NOT EXISTS idx_audit_log_table_record ON audit_log (table_code, record_id)",
        "CREATE INDEX IF NOT EXISTS idx_audit_log_changed_at ON audit_log (changed_at DESC)",
        # ── Multi-tenant hierarchy tables ─────────────────────────────────────
        """CREATE TABLE IF NOT EXISTS tenant_master (
            tenant_id BIGSERIAL PRIMARY KEY,
            tenant_code VARCHAR(30) UNIQUE NOT NULL,
            tenant_name VARCHAR(200) NOT NULL,
            tenant_status VARCHAR(20) DEFAULT 'ACTIVE',
            subscription_plan VARCHAR(50),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        """CREATE TABLE IF NOT EXISTS entity_master (
            entity_id BIGSERIAL PRIMARY KEY,
            tenant_id BIGINT NOT NULL REFERENCES tenant_master(tenant_id),
            entity_code VARCHAR(30) NOT NULL,
            entity_name VARCHAR(250) NOT NULL,
            legal_name VARCHAR(300),
            short_name VARCHAR(100),
            entity_type VARCHAR(30) DEFAULT 'COMPANY',
            pan_no VARCHAR(20),
            gstin VARCHAR(20),
            phone_no VARCHAR(30),
            email_id VARCHAR(150),
            addr_line1 VARCHAR(250),
            city_name VARCHAR(120),
            state_name VARCHAR(100),
            pin_code VARCHAR(20),
            fiscal_year_start_month SMALLINT DEFAULT 4,
            timezone_name VARCHAR(100) DEFAULT 'Asia/Kolkata',
            is_head_entity BOOLEAN DEFAULT FALSE,
            is_active BOOLEAN DEFAULT TRUE,
            is_deleted BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            CONSTRAINT uq_entity_tenant_code UNIQUE (tenant_id, entity_code)
        )""",
        """CREATE TABLE IF NOT EXISTS branch_master (
            branch_id BIGSERIAL PRIMARY KEY,
            tenant_id BIGINT NOT NULL REFERENCES tenant_master(tenant_id),
            entity_id BIGINT NOT NULL REFERENCES entity_master(entity_id),
            branch_code VARCHAR(30) NOT NULL,
            branch_name VARCHAR(250) NOT NULL,
            branch_short_name VARCHAR(100),
            branch_type VARCHAR(30) DEFAULT 'BRANCH',
            parent_branch_id BIGINT REFERENCES branch_master(branch_id),
            is_head_office BOOLEAN DEFAULT FALSE,
            phone_no VARCHAR(30),
            email_id VARCHAR(150),
            addr_line1 VARCHAR(250),
            city_name VARCHAR(120),
            state_name VARCHAR(100),
            pin_code VARCHAR(20),
            manager_name VARCHAR(150),
            is_active BOOLEAN DEFAULT TRUE,
            is_deleted BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            CONSTRAINT uq_branch_tenant_entity_code UNIQUE (tenant_id, entity_id, branch_code)
        )""",
        # ── Add tenant/entity/branch scoping columns to app_users ─────────────
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS tenant_id BIGINT",
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS entity_id BIGINT",
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS branch_id BIGINT",
        # ── Geo reference tables ──────────────────────────────────────────────
        """CREATE TABLE IF NOT EXISTS countries (
            id BIGSERIAL PRIMARY KEY,
            country_code VARCHAR(3) UNIQUE NOT NULL,
            country_name VARCHAR(150) NOT NULL,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        """CREATE TABLE IF NOT EXISTS states (
            id BIGSERIAL PRIMARY KEY,
            state_code VARCHAR(10) UNIQUE NOT NULL,
            state_name VARCHAR(150) NOT NULL,
            country_id BIGINT NOT NULL REFERENCES countries(id),
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        """CREATE TABLE IF NOT EXISTS cities (
            id BIGSERIAL PRIMARY KEY,
            city_name VARCHAR(150) NOT NULL,
            city_code VARCHAR(30),
            state_id BIGINT NOT NULL REFERENCES states(id),
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        # ── FILTER_GRID layout config ─────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_query_mode VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_raw_sql TEXT DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_empty_state VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_apply_mode VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_add_visible BOOLEAN DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_page_size INTEGER DEFAULT NULL",
        # ── FILTER_GRID: linked-grid (insert mode + seeding) ─────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_insert_mode VARCHAR(12) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_insert_target VARCHAR(100) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_add_position VARCHAR(16) DEFAULT NULL",
        # ── FILTER_GRID: per-filter column config ─────────────────────────────
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_operator VARCHAR(12) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_option_source VARCHAR(12) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_option_sql TEXT DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_seeds BOOLEAN DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_seed_lock BOOLEAN DEFAULT NULL",
        # ── FILTER_GRID: Search/Clear button config ───────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_label VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_clear_label VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_color VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_style VARCHAR(20) DEFAULT NULL",
        # ── FILTER_GRID: Custom display columns for results table ─────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_display_columns JSONB DEFAULT NULL",
        # ── List page settings ────────────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_page_size INTEGER DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_sr_no BOOLEAN DEFAULT NULL",
        # ── Custom master: configurable dropdown limit ─────────────────────────
        "ALTER TABLE cfg_custom_masters ADD COLUMN IF NOT EXISTS lookup_limit INTEGER DEFAULT NULL",
        # ── List page extra toggles ───────────────────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_ref BOOLEAN DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_status BOOLEAN DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS list_show_date BOOLEAN DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS section_order JSONB DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS t_code_id BIGINT DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS doc_series_id BIGINT DEFAULT NULL",
        # ── Column-level field behaviour ──────────────────────────────────────
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_encrypted BOOLEAN DEFAULT FALSE",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_readonly BOOLEAN DEFAULT FALSE",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS char_case VARCHAR(10) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS lov_mapping JSONB DEFAULT NULL",
        # ── Masking (input format + privacy display) ──────────────────────────
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS mask_type VARCHAR(16) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS mask_pattern VARCHAR(60) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS data_mask_mode VARCHAR(10) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS data_mask_visible INTEGER DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS data_mask_char VARCHAR(4) DEFAULT NULL",
        # ── Composite / grouped sub-field ─────────────────────────────────────
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS group_code VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS group_label VARCHAR(200) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS sub_width VARCHAR(30) DEFAULT NULL",
        # ── Display extras ────────────────────────────────────────────────────
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS exclude_from_save BOOLEAN DEFAULT FALSE",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS field_icon VARCHAR(50) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS default_value VARCHAR(200) DEFAULT NULL",
        # ── Widget style (ui rendering override per field) ─────────────────────
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS ui_widget VARCHAR(30) DEFAULT NULL",
        "ALTER TABLE cfg_field_library ADD COLUMN IF NOT EXISTS ui_widget VARCHAR(30) DEFAULT NULL",
        # ── Multi-tier user system ─────────────────────────────────────────────
        # user_type on app_users: DEVELOPER (default) | ENTITY_ADMIN
        # is_superuser=True users are implicitly SUPER_ADMIN regardless of user_type
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS user_type VARCHAR(20) DEFAULT 'DEVELOPER'",
        # (one-time migration removed — user_type is now set explicitly on create/update)
        """CREATE TABLE IF NOT EXISTS portal_users (
            id BIGSERIAL PRIMARY KEY,
            tenant_id BIGINT,
            entity_id BIGINT NOT NULL REFERENCES entity_master(entity_id),
            branch_id BIGINT REFERENCES branch_master(branch_id),
            login_id VARCHAR(50) UNIQUE NOT NULL,
            full_name VARCHAR(100) NOT NULL,
            email VARCHAR(150),
            mobile VARCHAR(15),
            password_hash TEXT NOT NULL,
            is_active BOOLEAN DEFAULT TRUE,
            last_login TIMESTAMP WITH TIME ZONE,
            created_by INTEGER REFERENCES app_users(id),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        """CREATE TABLE IF NOT EXISTS portal_roles (
            id BIGSERIAL PRIMARY KEY,
            entity_id BIGINT NOT NULL REFERENCES entity_master(entity_id),
            role_code VARCHAR(50) NOT NULL,
            role_name VARCHAR(100) NOT NULL,
            description TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            CONSTRAINT uq_portal_role_entity UNIQUE (entity_id, role_code)
        )""",
        """CREATE TABLE IF NOT EXISTS portal_user_roles (
            id BIGSERIAL PRIMARY KEY,
            user_id BIGINT NOT NULL REFERENCES portal_users(id) ON DELETE CASCADE,
            role_id BIGINT NOT NULL REFERENCES portal_roles(id) ON DELETE CASCADE,
            assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            CONSTRAINT uq_portal_user_role UNIQUE (user_id, role_id)
        )""",
        """CREATE TABLE IF NOT EXISTS portal_role_permissions (
            id BIGSERIAL PRIMARY KEY,
            role_id BIGINT NOT NULL REFERENCES portal_roles(id) ON DELETE CASCADE,
            module_code VARCHAR(50),
            form_table_code VARCHAR(100) NOT NULL,
            can_view BOOLEAN DEFAULT TRUE,
            can_create BOOLEAN DEFAULT FALSE,
            can_edit BOOLEAN DEFAULT FALSE,
            can_delete BOOLEAN DEFAULT FALSE,
            can_approve BOOLEAN DEFAULT FALSE,
            CONSTRAINT uq_portal_role_form UNIQUE (role_id, form_table_code)
        )""",
        # Portal users assigned to system/workflow roles (role_MAKER, role_CHECKER, etc.)
        # so the workflow engine can treat them like any other role holder.
        """CREATE TABLE IF NOT EXISTS portal_user_system_roles (
            id BIGSERIAL PRIMARY KEY,
            portal_user_id BIGINT NOT NULL REFERENCES portal_users(id) ON DELETE CASCADE,
            role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
            assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            CONSTRAINT uq_portal_user_system_role UNIQUE (portal_user_id, role_id)
        )""",
        # ── TABLE-source forms + step save mode ──────────────────────────────
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS source_type VARCHAR(20) DEFAULT 'LIBRARY'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS source_tables JSONB DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS source_table_links JSONB DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS display_sql TEXT DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS step_save_mode VARCHAR(10) DEFAULT NULL",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS order_index INTEGER DEFAULT 0",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS source_table VARCHAR(100) DEFAULT NULL",
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS display_sql TEXT DEFAULT NULL",
        "DROP TABLE IF EXISTS entity_form_permissions CASCADE",
        # Drop obsolete portal role tables (portal_role_permissions depends on portal_roles,
        # portal_user_roles depends on portal_roles, so drop them first)
        "DROP TABLE IF EXISTS portal_role_permissions CASCADE",
        "DROP TABLE IF EXISTS portal_user_roles CASCADE",
        "DROP TABLE IF EXISTS portal_roles CASCADE",
        """CREATE TABLE IF NOT EXISTS tool_permissions (
            id BIGSERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
            tool_code VARCHAR(50) NOT NULL,
            CONSTRAINT uq_tool_permission UNIQUE (user_id, tool_code)
        )""",
        # ── Notification System ───────────────────────────────────────────────
        """CREATE TABLE IF NOT EXISTS cfg_notification_events (
            id             SERIAL PRIMARY KEY,
            code           VARCHAR(100) UNIQUE NOT NULL,
            label          VARCHAR(200) NOT NULL,
            module_code    VARCHAR(50),
            description    TEXT,
            payload_schema JSONB,
            is_active      BOOLEAN DEFAULT TRUE,
            created_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        """CREATE TABLE IF NOT EXISTS cfg_notification_rules (
            id               SERIAL PRIMARY KEY,
            event_code       VARCHAR(100) NOT NULL,
            rule_name        VARCHAR(200) NOT NULL,
            channel          VARCHAR(20)  NOT NULL,
            template_subject VARCHAR(500),
            template_body    TEXT         NOT NULL,
            audience_type    VARCHAR(20)  NOT NULL,
            audience_value   VARCHAR(200) NOT NULL,
            condition_expr   JSONB,
            is_active        BOOLEAN DEFAULT TRUE,
            priority         INTEGER DEFAULT 0,
            created_by       INTEGER,
            created_at       TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at       TIMESTAMP WITH TIME ZONE
        )""",
        """CREATE TABLE IF NOT EXISTS notif_outbox (
            id             SERIAL PRIMARY KEY,
            event_code     VARCHAR(100),
            rule_id        INTEGER,
            channel        VARCHAR(20)  NOT NULL,
            user_id        INTEGER      NOT NULL,
            recipient_ref  VARCHAR(500),
            title          VARCHAR(500) NOT NULL,
            body           TEXT         NOT NULL,
            metadata       JSONB,
            status         VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
            failure_reason TEXT,
            delivered_at   TIMESTAMP WITH TIME ZONE,
            read_at        TIMESTAMP WITH TIME ZONE,
            tenant_id      INTEGER,
            created_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )""",
        "CREATE INDEX IF NOT EXISTS idx_notif_outbox_user_channel ON notif_outbox (user_id, channel, status)",
        "CREATE INDEX IF NOT EXISTS idx_notif_outbox_created ON notif_outbox (created_at DESC)",
        # ── Notification trigger columns ─────────────────────────────────────────
        "ALTER TABLE cfg_form_rules ADD COLUMN IF NOT EXISTS action_type VARCHAR(20) NOT NULL DEFAULT 'SQL'",
        "ALTER TABLE cfg_form_rules ADD COLUMN IF NOT EXISTS notif_event_code VARCHAR(100)",
        "ALTER TABLE cfg_workflow_transitions ADD COLUMN IF NOT EXISTS hook_event_code VARCHAR(100)",
        # ── Doc series soft/hard deactivation ────────────────────────────────
        "ALTER TABLE doc_series ADD COLUMN IF NOT EXISTS series_status VARCHAR(20) DEFAULT 'ACTIVE'",
        "ALTER TABLE doc_series ADD COLUMN IF NOT EXISTS wind_down_period_key VARCHAR(80)",
        # Backfill status from the legacy is_active flag (one-time; stays idempotent
        # because an already-INACTIVE row no longer matches series_status='ACTIVE').
        "UPDATE doc_series SET series_status='INACTIVE' WHERE is_active = false AND series_status = 'ACTIVE'",
        # ── Auth: local TOTP MFA enrolment + OIDC account linking ─────────────
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS mfa_pending_secret VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS external_subject VARCHAR(255) DEFAULT NULL",
        # ── i18n: per-user preferred UI locale ────────────────────────────────
        "ALTER TABLE app_users ADD COLUMN IF NOT EXISTS locale VARCHAR(8) DEFAULT NULL",
        # ── i18n: widen label columns so they can hold a JSON translations dict
        # ('{"en":"Vendor","hi":"विक्रेता"}') alongside the legacy plain-string
        # form. Non-breaking — a plain string still fits and is read as-is.
        "ALTER TABLE cfg_gen_columns ALTER COLUMN column_label   TYPE TEXT USING column_label::text",
        "ALTER TABLE cfg_gen_columns ALTER COLUMN section_name   TYPE TEXT USING section_name::text",
        "ALTER TABLE cfg_gen_tables  ALTER COLUMN display_name   TYPE TEXT USING display_name::text",
        # Field library's reusable label — same JSONB-dict-in-TEXT convention.
        # Widened once, so admins can enter translations once at the library
        # level and every form that references the field inherits them.
        "ALTER TABLE cfg_field_library ALTER COLUMN field_label TYPE TEXT USING field_label::text",
        # Line-having forms (BATCH_GRID, HEAD_LINES): add-line UX picker.
        # MODAL = dialog (default, preserves old behaviour) | INLINE = editable row
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS line_entry_mode VARCHAR(10) DEFAULT 'MODAL'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS form_kind VARCHAR(20) NOT NULL DEFAULT 'TRANSACTION'",
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS show_document_panel BOOLEAN NOT NULL DEFAULT TRUE",
        # Two-level module hierarchy: NULL parent = top-level, non-NULL = sub-module.
        # Depth is capped in the router (no grand-children).
        "ALTER TABLE cfg_modules ADD COLUMN IF NOT EXISTS parent_module_code VARCHAR(50)",
        # Per-column zero-pad length. NULL/0 = no padding. On blur, VARCHAR inputs
        # get their numeric value zero-padded to this many digits (e.g. "5" → "0005").
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS pad_length INTEGER",
        # When true, dropdowns (STATIC + BOOLEAN-as-dropdown) suppress the "— Select —"
        # placeholder row. Useful when a default_value is set or the field is required.
        "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS hide_empty_option BOOLEAN NOT NULL DEFAULT FALSE",
        # RELATION form type — {levels:[{key,label,source_ref,display,cascade,multi}], cascade}
        "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS relation_config JSONB",
        # ── i18n: translation memory — deployment-wide reuse of admin/AI
        # translations. Every /admin/ai/translate result is upserted here so
        # the next time the same English text is translated to the same
        # target locale we return the cached value (no LLM call, deterministic
        # phrasing across the app). use_count / last_used_at let a future UI
        # surface "used in N places" hints.
        """CREATE TABLE IF NOT EXISTS cfg_translation_memory (
            id            BIGSERIAL PRIMARY KEY,
            source_locale VARCHAR(8)  NOT NULL,
            target_locale VARCHAR(8)  NOT NULL,
            source_text   TEXT        NOT NULL,
            target_text   TEXT        NOT NULL,
            source        VARCHAR(16) NOT NULL DEFAULT 'ai',   -- 'ai' | 'human'
            use_count     INTEGER     NOT NULL DEFAULT 1,
            last_used_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT uq_i18n_mem UNIQUE (source_locale, target_locale, source_text)
        )""",
        "CREATE INDEX IF NOT EXISTS ix_i18n_mem_lookup ON cfg_translation_memory (source_locale, target_locale, source_text)",
        # ── Search: transactional outbox for OpenSearch indexing ──────────────
        # Every form write inserts one row here in the SAME transaction as the
        # record — impossible for a saved record to lack an outbox row. A tiny
        # AFTER INSERT trigger emits pg_notify('gfp_search_index') so the
        # backend's LISTEN worker wakes and drains. Zero periodic queries.
        """CREATE TABLE IF NOT EXISTS gfp_search_outbox (
            id           BIGSERIAL PRIMARY KEY,
            form_code    VARCHAR(100) NOT NULL,
            record_id    BIGINT       NOT NULL,
            op           VARCHAR(10)  NOT NULL,  -- upsert | delete
            enqueued_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
            attempts     INTEGER      NOT NULL DEFAULT 0,
            last_error   TEXT
        )""",
        "CREATE INDEX IF NOT EXISTS ix_search_outbox_enqueued ON gfp_search_outbox (enqueued_at)",
        """CREATE OR REPLACE FUNCTION gfp_search_outbox_notify() RETURNS trigger AS $$
            BEGIN
              PERFORM pg_notify('gfp_search_index', '');
              RETURN NEW;
            END;
        $$ LANGUAGE plpgsql""",
        "DROP TRIGGER IF EXISTS gfp_search_outbox_notify_trg ON gfp_search_outbox",
        """CREATE TRIGGER gfp_search_outbox_notify_trg
             AFTER INSERT ON gfp_search_outbox
             FOR EACH STATEMENT
             EXECUTE FUNCTION gfp_search_outbox_notify()""",
    ]
    async with engine.begin() as conn:
        for sql in migrations:
            await conn.execute(__import__('sqlalchemy').text(sql))

    # ── Generic auto-sync: add any model column the DB is missing ─────────────
    # The hand-maintained list above will always lag the ORM models (a column
    # gets added to a model but no ALTER is written here → UndefinedColumnError
    # at runtime, e.g. list_show_export). This reflects every mapped table and
    # issues `ADD COLUMN IF NOT EXISTS` for each model column, with its compiled
    # type and server_default. It only ADDS columns (never drops/alters), is
    # idempotent, and each statement is isolated so one failure can't block the
    # rest. This makes the static list a convenience, not a correctness
    # requirement.
    await _sync_model_columns()


async def _sync_model_columns():
    """Add any column present on an ORM model but missing from its DB table.

    Additive and idempotent — never drops or alters existing columns. Runs after
    the static migration list so it catches model columns that lack an explicit
    ALTER. Columns are added nullable (no NOT NULL) so they never fail on tables
    that already hold rows; a server_default is applied when the model declares one.
    """
    import logging
    import re
    from sqlalchemy import text
    from sqlalchemy.dialects import postgresql
    from sqlalchemy.schema import CreateColumn
    from app.models.base import Base
    # Import model modules so every table is registered on Base.metadata.
    import app.models.config_models  # noqa: F401
    import app.models.auth_models    # noqa: F401
    try:
        import app.models.org_models  # noqa: F401
    except Exception:  # noqa: BLE001
        pass

    log = logging.getLogger(__name__)
    pg = postgresql.dialect()
    async with engine.begin() as conn:
        existing = {}
        rows = await conn.execute(text(
            "SELECT table_name, column_name FROM information_schema.columns "
            "WHERE table_schema = 'public'"
        ))
        for tname, cname in rows.all():
            existing.setdefault(tname, set()).add(cname)

        # metadata.tables (not sorted_tables) — order is irrelevant for ADD COLUMN
        # and this avoids the FK-cycle sort warning.
        for table in Base.metadata.tables.values():
            have = existing.get(table.name)
            if have is None:
                continue  # table doesn't exist yet — create_all handles it
            for col in table.columns:
                if col.name in have:
                    continue
                try:
                    # CreateColumn compiles name + type + DEFAULT (properly quoted).
                    ddl = str(CreateColumn(col).compile(dialect=pg)).strip()
                except Exception:  # noqa: BLE001 — exotic/unsupported column, skip
                    continue
                # Add nullable regardless of the model's NOT NULL: a NOT NULL column
                # with no default would fail on a table that already holds rows.
                ddl = re.sub(r"\s+NOT\s+NULL\b", "", ddl, flags=re.IGNORECASE)
                stmt = f'ALTER TABLE "{table.name}" ADD COLUMN IF NOT EXISTS {ddl}'
                try:
                    await conn.execute(text(stmt))
                    log.info("auto-sync: added %s.%s", table.name, col.name)
                except Exception as e:  # noqa: BLE001
                    log.warning("auto-sync: could not add %s.%s: %s",
                                table.name, col.name, e)
