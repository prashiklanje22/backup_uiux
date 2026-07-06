"""
Add 3 composite field group examples to customer_master form.
  Group 1: profile_display  — STATIC/readonly, NOT saving user input
  Group 2: zone_ref         — FORM reference, saves FK to DB
  Group 3: vendor_link      — MASTER lookup, saves FK + auto-fills phone
"""
import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from sqlalchemy import text, bindparam
from sqlalchemy.dialects.postgresql import JSONB

TABLE_CODE = 'customer_master'

# column_code → (PG type for ALTER TABLE)
NEW_PG_COLS = {
    'profile_type_lbl':    'VARCHAR(255)',
    'account_tier_lbl':    'VARCHAR(50)',
    'zone_id':             'INTEGER',
    'zone_contact_person': 'VARCHAR(255)',
    'vendor_id':           'INTEGER',
    'vendor_phone':        'VARCHAR(50)',
}

COLUMNS = [
    # ── GROUP 1 ─────────────────────────────────────────────────────────────────
    # All is_readonly=True → shown but never editable; no user value saved to DB
    # profile_type_lbl: derived from customer_type via code_snippet
    dict(
        column_code='profile_type_lbl',
        column_label='Customer Category',
        data_type='VARCHAR',
        is_required=False,
        ref_type=None,
        ref_target=None,
        ref_display_fields=None,
        static_options=None,
        show_in_list=False,
        show_in_form=True,
        is_readonly=True,
        section_name='Details',
        col_span=4,
        code_snippet=(
            "return {'INDIVIDUAL':'Retail Customer','CORPORATE':'Corporate Account',"
            "'GOVERNMENT':'Government Entity'}[(form||{}).customer_type] || '—'"
        ),
        help_text='Auto-derived from Customer Type — display only, not saved',
        group_code='profile_display',
        group_label='Customer Profile',
        sub_width='200px',
        lookup_limit=None,
        lov_mapping=None,
    ),
    # account_tier_lbl: pre-set tier display; user cannot change it
    dict(
        column_code='account_tier_lbl',
        column_label='Account Tier',
        data_type='VARCHAR',
        is_required=False,
        ref_type=None,
        ref_target=None,
        ref_display_fields=None,
        static_options=None,
        show_in_list=False,
        show_in_form=True,
        is_readonly=True,
        section_name='Details',
        col_span=4,
        code_snippet=None,
        help_text='Display only — not saved',
        group_code='profile_display',
        group_label=None,
        sub_width='flex-1',
        lookup_limit=None,
        lov_mapping=None,
    ),

    # ── GROUP 2 ─────────────────────────────────────────────────────────────────
    # ref_type=FORM → FieldRenderer renders a dropdown of zone_master records.
    # Selected ID (zone_id) is saved to customer_master table.
    dict(
        column_code='zone_id',
        column_label='Zone',
        data_type='INTEGER',
        is_required=False,
        ref_type='FORM',
        ref_target='zone_master',
        ref_display_fields='zone_name',
        static_options=None,
        show_in_list=False,
        show_in_form=True,
        is_readonly=False,
        section_name='Details',
        col_span=4,
        code_snippet=None,
        help_text='Reference to Zone Master — FK saved to DB',
        group_code='zone_ref',
        group_label='Zone Assignment',
        sub_width='240px',
        lookup_limit=None,
        lov_mapping=None,
    ),
    # zone_contact_person: plain text; also saved to DB alongside zone_id
    dict(
        column_code='zone_contact_person',
        column_label='Contact Person',
        data_type='VARCHAR',
        is_required=False,
        ref_type=None,
        ref_target=None,
        ref_display_fields=None,
        static_options=None,
        show_in_list=False,
        show_in_form=True,
        is_readonly=False,
        section_name='Details',
        col_span=4,
        code_snippet=None,
        help_text='Saved to DB alongside zone_id',
        group_code='zone_ref',
        group_label=None,
        sub_width='flex-1',
        lookup_limit=None,
        lov_mapping=None,
    ),

    # ── GROUP 3 ─────────────────────────────────────────────────────────────────
    # ref_type=MASTER → FieldRenderer renders a typeahead search against
    # vendor_directory. Selected vendor's ID is saved as vendor_id.
    # lov_mapping auto-fills vendor_phone from the lookup result's 'phone' field.
    dict(
        column_code='vendor_id',
        column_label='Vendor Name',
        data_type='INTEGER',
        is_required=False,
        ref_type='MASTER',
        ref_target='vendor_directory',
        ref_display_fields='vendor_name',
        static_options=None,
        show_in_list=False,
        show_in_form=True,
        is_readonly=False,
        section_name='Details',
        col_span=4,
        code_snippet=None,
        help_text='MASTER lookup — vendor_id saved to DB',
        group_code='vendor_link',
        group_label='Associated Vendor',
        sub_width='flex-1',
        lookup_limit=10,
        lov_mapping={'vendor_phone': 'phone'},
    ),
    # vendor_phone: auto-filled by lov_mapping when vendor is selected; readonly
    dict(
        column_code='vendor_phone',
        column_label='Vendor Phone',
        data_type='VARCHAR',
        is_required=False,
        ref_type=None,
        ref_target=None,
        ref_display_fields=None,
        static_options=None,
        show_in_list=False,
        show_in_form=True,
        is_readonly=True,
        section_name='Details',
        col_span=4,
        code_snippet=None,
        help_text='Auto-filled from vendor lookup via lov_mapping',
        group_code='vendor_link',
        group_label=None,
        sub_width='160px',
        lookup_limit=None,
        lov_mapping=None,
    ),
]

INSERT_SQL = text("""
    INSERT INTO cfg_gen_columns (
        table_code, column_code, column_label, data_type,
        is_required, is_nullable,
        ref_type, ref_target, ref_display_fields,
        static_options,
        show_in_list, show_in_form, is_list_filter,
        is_readonly, section_name, col_span, order_index,
        code_snippet, help_text,
        group_code, group_label, sub_width,
        lookup_limit, lov_mapping,
        is_multi_select, is_shuttle_field, is_encrypted, char_case
    ) VALUES (
        :table_code, :column_code, :column_label, :data_type,
        :is_required, true,
        :ref_type, :ref_target, :ref_display_fields,
        :static_options,
        :show_in_list, :show_in_form, false,
        :is_readonly, :section_name, :col_span, :order_index,
        :code_snippet, :help_text,
        :group_code, :group_label, :sub_width,
        :lookup_limit, :lov_mapping,
        false, false, false, 'any'
    )
""").bindparams(
    bindparam('static_options', type_=JSONB()),
    bindparam('lov_mapping',    type_=JSONB()),
)

async def main():
    async with AsyncSessionLocal() as db:
        # Get current max order_index
        r = await db.execute(
            text("SELECT COALESCE(MAX(order_index), 0) FROM cfg_gen_columns WHERE table_code = :tc"),
            {'tc': TABLE_CODE}
        )
        base_idx = r.scalar()
        print(f"Current max order_index for {TABLE_CODE}: {base_idx}")

        # Delete existing versions of these columns (clean re-run)
        codes = [c['column_code'] for c in COLUMNS]
        await db.execute(
            text("DELETE FROM cfg_gen_columns WHERE table_code = :tc AND column_code = ANY(:codes)"),
            {'tc': TABLE_CODE, 'codes': codes}
        )
        print(f"Cleaned old rows for: {codes}")

        # Insert new composite group columns
        for i, col in enumerate(COLUMNS):
            await db.execute(INSERT_SQL, {
                'table_code':       TABLE_CODE,
                'column_code':      col['column_code'],
                'column_label':     col['column_label'],
                'data_type':        col['data_type'],
                'is_required':      col['is_required'],
                'ref_type':         col['ref_type'],
                'ref_target':       col['ref_target'],
                'ref_display_fields': col['ref_display_fields'],
                'static_options':   col['static_options'],
                'show_in_list':     col['show_in_list'],
                'show_in_form':     col['show_in_form'],
                'is_readonly':      col['is_readonly'],
                'section_name':     col['section_name'],
                'col_span':         col['col_span'],
                'order_index':      base_idx + 10 + i,
                'code_snippet':     col['code_snippet'],
                'help_text':        col['help_text'],
                'group_code':       col['group_code'],
                'group_label':      col['group_label'],
                'sub_width':        col['sub_width'],
                'lookup_limit':     col['lookup_limit'],
                'lov_mapping':      col['lov_mapping'],
            })
            print(f"  Inserted: {col['column_code']} (group={col['group_code']})")

        await db.commit()
        print("\nAll cfg_gen_columns rows committed.")

    # Separate transaction for DDL (ALTER TABLE can't be rolled back anyway)
    async with AsyncSessionLocal() as db2:
        for col_name, pg_type in NEW_PG_COLS.items():
            await db2.execute(text(
                f"ALTER TABLE form_customer_master ADD COLUMN IF NOT EXISTS {col_name} {pg_type}"
            ))
            print(f"  ALTER TABLE form_customer_master ADD COLUMN {col_name} {pg_type}")
        await db2.commit()
        print("\nAll done — go to Table Designer → Customer Master → Generate")

asyncio.run(main())
