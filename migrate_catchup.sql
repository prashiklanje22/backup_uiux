-- Catch-up migration: adds all incrementally-added columns
-- Safe to run multiple times (IF NOT EXISTS on every statement)
-- Run with:  psql -U <user> -d <dbname> -f migrate_catchup.sql

-- cfg_gen_columns: filter/operator columns
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_operator       VARCHAR(12);
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_option_source  VARCHAR(12);
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_option_sql     TEXT;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_seeds          BOOLEAN;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_seed_lock      BOOLEAN;

-- cfg_gen_columns: field behaviour
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_shuttle_field      BOOLEAN DEFAULT FALSE;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_encrypted          BOOLEAN DEFAULT FALSE;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_readonly           BOOLEAN DEFAULT FALSE;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS char_case             VARCHAR(10);
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS lov_mapping           JSONB;

-- cfg_gen_columns: composite / grouped sub-field
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS group_code            VARCHAR(50);
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS group_label           VARCHAR(200);
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS sub_width             VARCHAR(30);

-- cfg_gen_columns: display extras
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS exclude_from_save     BOOLEAN DEFAULT FALSE;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS field_icon            VARCHAR(50);
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS display_sql           TEXT;

-- cfg_gen_tables: FILTER_GRID / linked-grid columns
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_query_mode        VARCHAR(20);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_raw_sql           TEXT;
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_empty_state       VARCHAR(20);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_apply_mode        VARCHAR(20);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_add_visible       BOOLEAN;
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_page_size         INTEGER;
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_insert_mode       VARCHAR(12);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_insert_target     VARCHAR(100);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_add_position      VARCHAR(16);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_label      VARCHAR(50);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_clear_label       VARCHAR(50);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_color      VARCHAR(20);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_style      VARCHAR(20);
ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_display_columns   JSONB;
