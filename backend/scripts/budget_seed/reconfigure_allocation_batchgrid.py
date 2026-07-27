"""Convert budget_allocation → BATCH_GRID with config-driven line sourcing from
approved Budget Estimate lines. Non-destructive: keeps existing columns, adds the
two seeded line columns, sets batch_config + link_columns, regenerates."""
import asyncio
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenColumn
from app.generator.engine import generate_table

TC = "budget_allocation"

BATCH_CONFIG = {
    "head_fields": ["allocation_number", "budget_estimate_id", "financial_year_id",
                    "receiving_department_id", "source_authority", "allocation_date",
                    "conditions", "utilization_rule", "freeze_flag", "document_reference"],
    "line_fields": ["account_head_id", "object_head_id", "proposed_estimate_ref",
                    "total_allocation", "release_tranche"],
    "head_sections": {
        "allocation_number": "Identification", "budget_estimate_id": "Identification",
        "financial_year_id": "Identification", "receiving_department_id": "Identification",
        "source_authority": "Identification", "allocation_date": "Identification",
        "conditions": "Conditions", "utilization_rule": "Conditions",
        "freeze_flag": "Conditions", "document_reference": "Conditions",
    },
    "line_grid_fields": ["account_head_id", "object_head_id", "proposed_estimate_ref", "total_allocation"],
    "line_approval_mode": "WORKFLOW",
    "show_head_on_line": True,
    "line_source": {
        "source_form":  "budget_estimate",
        "source_scope": "LINES",
        "load_mode":    "ON_CHANGE",
        "trigger_field":"receiving_department_id",
        "load_label":   "Load Approved Estimate Lines",
        "match": [
            {"head_field": "budget_estimate_id",      "source_col": "parent_id"},
            {"head_field": "financial_year_id",        "source_col": "financial_year_id"},
            {"head_field": "receiving_department_id",  "source_col": "department_id"},
        ],
        "seed_columns": {
            "account_head_id":   "account_head_id",
            "object_head_id":    "object_head_id",
            "proposed_estimate": "proposed_estimate_ref",
        },
    },
}
LINK_COLUMNS = ["financial_year_id", "receiving_department_id"]

NEW_COLS = [
    dict(column_code="object_head_id", column_label="Object Head", data_type="INTEGER",
         ref_type="MASTER", ref_target="master_object_heads", ref_display_fields="code,name",
         section_name="Line Details", order_index=55, is_readonly=True, show_in_form=True, col_span=2),
    dict(column_code="proposed_estimate_ref", column_label="Proposed Estimate (from Est.)", data_type="NUMERIC",
         section_name="Line Details", order_index=57, is_readonly=True, show_in_form=True, show_in_list=True, col_span=2),
]

async def main():
    async with AsyncSessionLocal() as db:
        # 0. schema columns
        for sql in ["ALTER TABLE tb_budget_allocations ADD COLUMN IF NOT EXISTS object_head_id INTEGER",
                    "ALTER TABLE tb_budget_allocations ADD COLUMN IF NOT EXISTS proposed_estimate_ref NUMERIC(18,2)"]:
            await db.execute(text(sql))
        await db.commit()

        # 1. add the two seeded line columns (idempotent)
        for cd in NEW_COLS:
            ex = (await db.execute(text("SELECT 1 FROM cfg_gen_columns WHERE table_code=:t AND column_code=:c"),
                                   {"t": TC, "c": cd["column_code"]})).scalar()
            if not ex:
                db.add(CfgGenColumn(table_code=TC, **cd))
        # 2. mark seeded source columns read-only
        for c in ("account_head_id", "object_head_id", "proposed_estimate_ref"):
            await db.execute(text("UPDATE cfg_gen_columns SET is_readonly=TRUE WHERE table_code=:t AND column_code=:c"),
                             {"t": TC, "c": c})
        # 3. only approved estimates selectable in the head picker
        await db.execute(text("UPDATE cfg_gen_columns SET ref_filter='submission_status=''APPROVED''' WHERE table_code=:t AND column_code='budget_estimate_id'"), {"t": TC})
        # 4. flip the form to BATCH_GRID + batch_config + link_columns
        await db.execute(text("""UPDATE cfg_gen_tables
            SET form_type='BATCH_GRID', batch_config=CAST(:bc AS JSONB), link_columns=CAST(:lc AS JSONB), is_generated=FALSE
            WHERE table_code=:t"""),
            {"t": TC, "bc": __import__("json").dumps(BATCH_CONFIG), "lc": __import__("json").dumps(LINK_COLUMNS)})
        await db.commit()

        # 5. regenerate
        res = await generate_table(TC, db)
        print("allocation regen:", res.get("success"), res.get("errors") or res.get("error"))
        print("files:", res.get("files"))

asyncio.run(main())
