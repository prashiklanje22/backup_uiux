"""Allocation head = Financial Year + Approved Estimate (cascaded to the selected FY) +
Department only. Estimate picker: FORM ref, status APPROVED, cascade_from financial_year_id."""
import asyncio, json
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.generator.engine import generate_table

TC = "budget_allocation"
HEAD = ["allocation_number", "financial_year_id", "budget_estimate_id", "receiving_department_id"]
HEAD_SECTIONS = {c: "Identification" for c in HEAD}

async def main():
    async with AsyncSessionLocal() as db:
        # estimate picker: only APPROVED estimates of the selected financial year
        await db.execute(text("""UPDATE cfg_gen_columns
            SET ref_filter='APPROVED', column_label='Approved Estimate',
                ref_config=CAST(:rc AS JSONB)
            WHERE table_code=:t AND column_code='budget_estimate_id'"""),
            {"t": TC, "rc": json.dumps({"label_key": "estimate_number",
                                        "cascade_from": "financial_year_id",
                                        "cascade_col": "financial_year_id"})})
        # head shows only FY + Estimate + Department (+ the auto allocation number)
        bc = (await db.execute(text("SELECT batch_config FROM cfg_gen_tables WHERE table_code=:t"), {"t": TC})).scalar()
        if isinstance(bc, str):
            bc = json.loads(bc)
        bc = bc or {}
        bc["head_fields"] = HEAD
        bc["head_sections"] = HEAD_SECTIONS
        await db.execute(text("UPDATE cfg_gen_tables SET batch_config=CAST(:bc AS JSONB), is_generated=FALSE WHERE table_code=:t"),
                         {"t": TC, "bc": json.dumps(bc)})
        await db.commit()

        res = await generate_table(TC, db)
        print("allocation regen:", res.get("success"), res.get("errors") or res.get("error"))
        # echo resulting head config
        chk = (await db.execute(text("SELECT batch_config FROM cfg_gen_tables WHERE table_code=:t"), {"t": TC})).scalar()
        if isinstance(chk, str): chk = json.loads(chk)
        print("head_fields:", chk.get("head_fields"))
        print("line_source trigger:", (chk.get("line_source") or {}).get("trigger_field"))
        col = (await db.execute(text("SELECT ref_filter, ref_config FROM cfg_gen_columns WHERE table_code=:t AND column_code='budget_estimate_id'"), {"t": TC})).mappings().first()
        print("estimate picker ref_filter:", col["ref_filter"], "ref_config:", col["ref_config"])

asyncio.run(main())
