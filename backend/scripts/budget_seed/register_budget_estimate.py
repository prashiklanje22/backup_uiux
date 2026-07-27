import asyncio
from sqlalchemy import text, delete
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenTable, CfgGenColumn
from app.generator.engine import generate_table

TC = "budget_estimate"

def col(code, label, dtype, order, section, req=False, ro=False, ref_type=None,
        ref_target=None, ref_display=None, show_list=False, lfilter=False, span=2):
    return CfgGenColumn(
        table_code=TC, column_code=code, column_label=label, data_type=dtype,
        is_required=req, is_readonly=ro, ref_type=ref_type, ref_target=ref_target,
        ref_display_fields=ref_display, show_in_list=show_list, show_in_form=True,
        is_list_filter=lfilter, order_index=order, section_name=section, col_span=span,
    )

COLUMNS = [
    # ── HEAD (batch) ──
    col("estimate_number","Estimate Number","VARCHAR",10,"Identification", ro=True, show_list=True),
    col("financial_year_id","Financial Year","INTEGER",20,"Identification", req=True, ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name", show_list=True),
    col("department_id","Department","INTEGER",30,"Identification", req=True, ref_type="MASTER", ref_target="departments", ref_display="dept_code,dept_name"),
    col("office_id","Office","INTEGER",40,"Identification", req=True, ref_type="MASTER", ref_target="offices", ref_display="office_code,office_name", show_list=True),
    col("demand_number","Demand Number","VARCHAR",50,"Classification"),
    # ── LINE ──  (account_head labeled "Budget Head" per §0.1)
    col("account_head_id","Budget Head","INTEGER",60,"Line Details", req=True, ref_type="MASTER", ref_target="master_account_heads", ref_display="code,name", show_list=True, lfilter=True),
    col("object_head_id","Object Head","INTEGER",70,"Line Details", req=True, ref_type="MASTER", ref_target="master_object_heads", ref_display="code,name", lfilter=True),
    col("program_category_id","Program / Category","INTEGER",80,"Line Details", ref_type="MASTER", ref_target="master_program_categories", ref_display="code,name"),
    col("previous_year_actual","Previous Year Actual (Rs.)","NUMERIC",90,"Line Details", ro=True),
    col("current_year_sanctioned","Current Year Sanctioned (Rs.)","NUMERIC",100,"Line Details", ro=True),
    col("proposed_estimate","Proposed Estimate (Rs.)","NUMERIC",110,"Line Details", req=True, show_list=True),
    col("justification","Justification","TEXT",120,"Line Details", span=4),
]

BATCH_CONFIG = {
    "head_fields":       ["estimate_number","financial_year_id","department_id","office_id","demand_number"],
    "line_fields":       ["account_head_id","object_head_id","program_category_id",
                          "previous_year_actual","current_year_sanctioned","proposed_estimate","justification"],
    "head_sections":     {"estimate_number":"Identification","financial_year_id":"Identification",
                          "department_id":"Identification","office_id":"Identification","demand_number":"Classification"},
    "line_grid_fields":  ["account_head_id","object_head_id","proposed_estimate","previous_year_actual"],
    "line_filter_fields":["account_head_id","object_head_id"],
    "matrix_dim_1":      "account_head_id",
    "matrix_dim_2":      "object_head_id",
    "show_head_on_line": True,
    "line_approval_mode":"WORKFLOW",
}
LINK_COLUMNS = ["financial_year_id","department_id","office_id"]


async def main():
    async with AsyncSessionLocal() as db:
        log = []
        # 1. Module
        await db.execute(text("""
            INSERT INTO cfg_modules (module_code, module_name, icon, description, is_active, order_index)
            VALUES ('BUDGET','Budget Management','money','Budget estimation, allocation, distribution, control.', TRUE, 10)
            ON CONFLICT (module_code) DO NOTHING
        """))
        # 2. Doc series (prefix BE, FY period, into estimate_number)
        existing = (await db.execute(text("SELECT id FROM doc_series WHERE form_code=:f"), {"f": TC})).scalar()
        if existing:
            series_id = existing
        else:
            series_id = (await db.execute(text("""
                INSERT INTO doc_series (form_code, prefix, separator, zero_padding, start_from,
                    reset_period, fy_start_month, include_period_in_no, period_format,
                    scope_level, target_column, series_name, is_active, is_locked)
                VALUES (:f,'BE','/',5,1,'FINANCIAL_YEAR',4,TRUE,'YY-YY','GLOBAL','estimate_number','Budget Estimate Series',TRUE,FALSE)
                RETURNING id
            """), {"f": TC})).scalar()
        await db.commit()
        log.append(f"module BUDGET + doc_series id={series_id}")

        # 3. Wipe any prior config for this form, then register fresh
        await db.execute(delete(CfgGenColumn).where(CfgGenColumn.table_code == TC))
        await db.execute(delete(CfgGenTable).where(CfgGenTable.table_code == TC))
        await db.commit()

        tbl = CfgGenTable(
            table_code=TC, table_name="Budget Estimate", display_name="Budget Estimate",
            module_code="BUDGET", icon="📊", form_type="BATCH_GRID",
            source_type="TABLE", source_tables=["tb_budget_estimates"],
            batch_config=BATCH_CONFIG, link_columns=LINK_COLUMNS,
            doc_series_id=series_id, number_prefix="BE",
            workflow_code="BUDGET_STD", active_stages="MAKER,CHECKER,APPROVER",
            is_transaction=True, is_generated=False, is_active=True, order_index=1,
        )
        db.add(tbl)
        await db.flush()
        for c in COLUMNS:
            db.add(c)
        await db.commit()
        log.append(f"registered cfg_gen_tables + {len(COLUMNS)} columns")

        # 4. Generate
        res = await generate_table(TC, db)
        log.append(f"generate_table success={res.get('success')} errors={res.get('errors') or res.get('error')}")
        print("=== REGISTER LOG ===")
        for l in log: print(" -", l)
        print("files:", res.get("files"))

asyncio.run(main())
