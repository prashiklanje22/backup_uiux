"""Budget Distribution → BATCH_GRID. Head: Financial Year + Department + Approved Allocation
(FORM ref cascaded to selected FY + Department). Lines seeded from the approved allocation's
lines (Budget Head / Object Head / Allocated amount read-only) + distribution fields to fill."""
import asyncio, json
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenColumn
from app.generator.engine import generate_table

TC = "budget_distribution"

NEW_COLS = [
    dict(column_code="financial_year_id", column_label="Financial Year", data_type="INTEGER",
         ref_type="MASTER", ref_target="financial_years", ref_display_fields="year_code,year_name",
         is_required=True, section_name="Identification", order_index=15, show_in_list=True, col_span=2),
    dict(column_code="department_id", column_label="Department", data_type="INTEGER",
         ref_type="MASTER", ref_target="departments", ref_display_fields="dept_code,dept_name",
         is_required=True, section_name="Identification", order_index=18, col_span=2),
    dict(column_code="account_head_id", column_label="Budget Head", data_type="INTEGER",
         ref_type="MASTER", ref_target="master_account_heads", ref_display_fields="code,name",
         is_readonly=True, section_name="Line Details", order_index=40, show_in_list=True, col_span=2),
    dict(column_code="object_head_id", column_label="Object Head", data_type="INTEGER",
         ref_type="MASTER", ref_target="master_object_heads", ref_display_fields="code,name",
         is_readonly=True, section_name="Line Details", order_index=42, col_span=2),
    dict(column_code="allocated_amount_ref", column_label="Allocated (from Alloc.)", data_type="NUMERIC",
         is_readonly=True, section_name="Line Details", order_index=44, show_in_list=True, col_span=2),
]

BATCH_CONFIG = {
    "head_fields": ["distribution_number", "financial_year_id", "department_id", "parent_allocation_id"],
    "line_fields": ["account_head_id", "object_head_id", "allocated_amount_ref", "amount_distributed",
                    "distribution_percentage", "receiving_office_id", "purpose", "valid_from",
                    "valid_to", "budget_control_level", "remarks"],
    "head_sections": {"distribution_number": "Identification", "financial_year_id": "Identification",
                      "department_id": "Identification", "parent_allocation_id": "Identification"},
    "line_grid_fields": ["account_head_id", "object_head_id", "allocated_amount_ref",
                         "amount_distributed", "receiving_office_id"],
    "line_approval_mode": "WORKFLOW",
    "show_head_on_line": True,
    "line_source": {
        "source_form":  "budget_allocation",
        "source_scope": "LINES",
        "load_mode":    "ON_CHANGE",
        "trigger_field":"parent_allocation_id",
        "load_label":   "Load Approved Allocation Lines",
        "match": [{"head_field": "parent_allocation_id", "source_col": "parent_id"}],
        "seed_columns": {
            "account_head_id":  "account_head_id",
            "object_head_id":   "object_head_id",
            "total_allocation": "allocated_amount_ref",
        },
    },
}
LINK_COLUMNS = ["financial_year_id", "department_id"]

async def main():
    async with AsyncSessionLocal() as db:
        # schema (idempotent)
        for sql in [
            "ALTER TABLE tb_budget_distributions ADD COLUMN IF NOT EXISTS financial_year_id INTEGER",
            "ALTER TABLE tb_budget_distributions ADD COLUMN IF NOT EXISTS department_id INTEGER",
            "ALTER TABLE tb_budget_distributions ADD COLUMN IF NOT EXISTS account_head_id INTEGER",
            "ALTER TABLE tb_budget_distributions ADD COLUMN IF NOT EXISTS object_head_id INTEGER",
            "ALTER TABLE tb_budget_distributions ADD COLUMN IF NOT EXISTS allocated_amount_ref NUMERIC(18,2)",
            "ALTER TABLE tb_budget_distributions ALTER COLUMN parent_allocation_id DROP NOT NULL",
            "ALTER TABLE tb_budget_distributions ALTER COLUMN receiving_office_id DROP NOT NULL",
            "ALTER TABLE tb_budget_distributions ALTER COLUMN amount_distributed DROP NOT NULL",
        ]:
            try:
                await db.execute(text(sql)); await db.commit()
            except Exception:
                await db.rollback()

        # add new cfg columns
        for cd in NEW_COLS:
            ex = (await db.execute(text("SELECT 1 FROM cfg_gen_columns WHERE table_code=:t AND column_code=:c"),
                                   {"t": TC, "c": cd["column_code"]})).scalar()
            if not ex:
                db.add(CfgGenColumn(table_code=TC, show_in_form=True, **cd))
        # approved-allocation picker: FORM ref, APPROVED, cascaded to FY + Department
        await db.execute(text("""UPDATE cfg_gen_columns
            SET ref_filter='APPROVED', column_label='Approved Allocation', ref_config=CAST(:rc AS JSONB)
            WHERE table_code=:t AND column_code='parent_allocation_id'"""),
            {"t": TC, "rc": json.dumps({"label_key": "allocation_number",
                                        "cascade": [{"from": "financial_year_id", "col": "financial_year_id"},
                                                    {"from": "department_id",     "col": "receiving_department_id"}]})})
        # seeded columns read-only
        for c in ("account_head_id", "object_head_id", "allocated_amount_ref"):
            await db.execute(text("UPDATE cfg_gen_columns SET is_readonly=TRUE WHERE table_code=:t AND column_code=:c"),
                             {"t": TC, "c": c})
        # flip to BATCH_GRID
        await db.execute(text("UPDATE cfg_gen_tables SET form_type='BATCH_GRID', batch_config=CAST(:bc AS JSONB), link_columns=CAST(:lc AS JSONB), is_generated=FALSE WHERE table_code=:t"),
                         {"t": TC, "bc": json.dumps(BATCH_CONFIG), "lc": json.dumps(LINK_COLUMNS)})
        await db.commit()

        res = await generate_table(TC, db)
        print("distribution regen:", res.get("success"), res.get("errors") or res.get("error"))
        chk = (await db.execute(text("SELECT batch_config FROM cfg_gen_tables WHERE table_code=:t"), {"t": TC})).scalar()
        if isinstance(chk, str): chk = json.loads(chk)
        print("head_fields:", chk.get("head_fields"))
        print("line_source trigger:", (chk.get("line_source") or {}).get("trigger_field"))
        col = (await db.execute(text("SELECT ref_filter, ref_config FROM cfg_gen_columns WHERE table_code=:t AND column_code='parent_allocation_id'"), {"t": TC})).mappings().first()
        print("allocation picker ref_filter:", col["ref_filter"], "ref_config:", col["ref_config"])

asyncio.run(main())
