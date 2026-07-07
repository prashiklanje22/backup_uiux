"""
Catch-up migration — adds every column that was incrementally added to
cfg_gen_columns (and cfg_gen_tables) after the initial schema.

Safe to run multiple times: all statements use IF NOT EXISTS.

Usage:
    cd <project-root>
    python migrate_catchup.py
"""
import asyncio, sys, os
os.environ.setdefault(
    'DATABASE_URL',
    'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'backend'))
from app.core.database import AsyncSessionLocal
from sqlalchemy import text

DDL = [
    # ── cfg_gen_columns: filter/operator columns ────────────────────────────
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_operator       VARCHAR(12)",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_option_source  VARCHAR(12)",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_option_sql     TEXT",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_seeds          BOOLEAN",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS filter_seed_lock      BOOLEAN",

    # ── cfg_gen_columns: field behaviour ────────────────────────────────────
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_shuttle_field      BOOLEAN DEFAULT FALSE",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_encrypted          BOOLEAN DEFAULT FALSE",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS is_readonly           BOOLEAN DEFAULT FALSE",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS char_case             VARCHAR(10)",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS lov_mapping           JSONB",

    # ── cfg_gen_columns: composite / grouped sub-field ───────────────────────
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS group_code            VARCHAR(50)",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS group_label           VARCHAR(200)",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS sub_width             VARCHAR(30)",

    # ── cfg_gen_columns: display extras ─────────────────────────────────────
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS exclude_from_save     BOOLEAN DEFAULT FALSE",
    "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS field_icon            VARCHAR(50)",

    # ── cfg_gen_tables: linked-grid / FILTER_GRID columns ───────────────────
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_query_mode        VARCHAR(20)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_raw_sql           TEXT",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_empty_state       VARCHAR(20)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_apply_mode        VARCHAR(20)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_add_visible       BOOLEAN",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_page_size         INTEGER",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_insert_mode       VARCHAR(12)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_insert_target     VARCHAR(100)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_add_position      VARCHAR(16)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_label      VARCHAR(50)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_clear_label       VARCHAR(50)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_color      VARCHAR(20)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_search_style      VARCHAR(20)",
    "ALTER TABLE cfg_gen_tables ADD COLUMN IF NOT EXISTS grid_display_columns   JSONB",
]

async def main():
    async with AsyncSessionLocal() as db:
        for stmt in DDL:
            try:
                await db.execute(text(stmt))
                col = stmt.split('IF NOT EXISTS')[1].strip().split()[0]
                print(f"  OK  {col}")
            except Exception as e:
                print(f"  ERR {stmt[:60]}... -> {e}")
        await db.commit()
    print("\nDone.")

asyncio.run(main())
