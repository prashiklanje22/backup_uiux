"""Sanction Phase 0 — schema + masters. Creates the 7 tb_sanction_* tables, adds
workflow/status + nullable-number migrations, creates sanction_types + delegation_powers
custom masters (+ rows), code-master groups, sanction T-Codes, and the SANCTION module."""
import asyncio, types, json
from datetime import date
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.routers.seed_router import seed_sanction_db_tables

BASE_TABLE = """
    CREATE TABLE IF NOT EXISTS {table} (
        id SERIAL PRIMARY KEY, code VARCHAR(50) UNIQUE NOT NULL, name VARCHAR(200) NOT NULL,
        description TEXT, is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        tenant_id INTEGER, entity_id INTEGER, branch_id INTEGER, created_by INTEGER, updated_by INTEGER,
        updated_at TIMESTAMP WITH TIME ZONE
    )"""

async def _try(db, sql, params=None):
    try:
        await db.execute(text(sql), params or {}); await db.commit()
    except Exception:
        await db.rollback()

async def ensure_master(db, code, name, table, desc, cols):
    """cols: list of (col_code, label, coltype, is_fk, fk_ref_table)"""
    ex = (await db.execute(text("SELECT 1 FROM cfg_custom_masters WHERE master_code=:c"), {"c": code})).scalar()
    await _try(db, BASE_TABLE.format(table=table))
    if not ex:
        await _try(db, """INSERT INTO cfg_custom_masters (master_code,master_name,table_name,description,module_code,is_active)
            VALUES (:c,:n,:t,:d,'SANCTION',TRUE)""", {"c": code, "n": name, "t": table, "d": desc})
    _sqlmap = {"TEXT": "VARCHAR(500)", "INTEGER": "INTEGER", "DECIMAL": "NUMERIC(18,2)", "DATE": "DATE", "BOOLEAN": "BOOLEAN"}
    for i, (cc, label, ct, is_fk, ref) in enumerate(cols, 1):
        await _try(db, f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {cc} {('INTEGER' if is_fk else _sqlmap[ct])}")
        if is_fk and ref:
            await _try(db, f"ALTER TABLE {table} ADD CONSTRAINT fk_{table}_{cc} FOREIGN KEY ({cc}) REFERENCES {ref}(id) ON DELETE SET NULL")
        exc = (await db.execute(text("SELECT 1 FROM cfg_custom_master_columns WHERE master_code=:m AND column_code=:c"), {"m": code, "c": cc})).scalar()
        if not exc:
            await _try(db, """INSERT INTO cfg_custom_master_columns
                (master_code,column_code,column_label,column_type,is_required,order_index,is_foreign_key,fk_ref_table,fk_ref_column)
                VALUES (:m,:c,:l,:ct,FALSE,:i,:fk,:rt,:rc)""",
                {"m": code, "c": cc, "l": label, "ct": ct, "i": i, "fk": is_fk, "rt": ref, "rc": ("id" if is_fk else None)})

async def main():
    async with AsyncSessionLocal() as db:
        # 1. Create the 7 physical tables via the existing endpoint fn
        su = types.SimpleNamespace(is_superuser=True, id=1, user_scope="SUPER", tenant_id=1, entity_id=None, branch_id=None)
        res = await seed_sanction_db_tables(db=db, user=su)
        print("tables:", {k: res.get(k) for k in ("created", "skipped", "failed")} if isinstance(res, dict) else res)

        # 2. Workflow/status + nullable-number migrations on the 6 form tables
        SANCTION_FORMS = {
            "tb_sanction_request": "request_number", "tb_sanction_order": "sanction_order_number",
            "tb_sanction_approval_note": "note_number", "tb_sanction_revision": "revision_number",
            "tb_sanction_cancellation": "cancellation_number", "tb_sanction_release_schedule": "schedule_number",
        }
        for tbl, numcol in SANCTION_FORMS.items():
            await _try(db, f"ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'DRAFT'")
            await _try(db, f"ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS submission_status VARCHAR(20) DEFAULT 'DRAFT'")
            await _try(db, f"ALTER TABLE {tbl} ALTER COLUMN {numcol} DROP NOT NULL")

        # 3. Custom masters
        await ensure_master(db, "sanction_types", "Sanction Type", "master_sanction_types",
                            "Sanction types (Administrative, Financial, Works, Grant…).",
                            [("requires_financial_concurrence", "Financial Concurrence Reqd", "BOOLEAN", False, None),
                             ("requires_legal_vetting", "Legal Vetting Reqd", "BOOLEAN", False, None)])
        await ensure_master(db, "delegation_powers", "Delegation of Powers", "master_delegation_powers",
                            "Amount-slab delegation → approver role/designation, by office type + sanction type.",
                            [("min_amount", "Min Amount", "DECIMAL", False, None),
                             ("max_amount", "Max Amount", "DECIMAL", False, None),
                             ("approver_role", "Approver Role", "TEXT", False, None),
                             ("approver_designation", "Approver Designation", "TEXT", False, None),
                             ("office_type", "Office Type", "TEXT", False, None),
                             ("sanction_type_code", "Sanction Type", "TEXT", False, None),
                             ("effective_from", "Effective From", "DATE", False, None)])

        # rows
        for code, name in [("ADMIN", "Administrative Sanction"), ("FIN", "Financial Sanction"),
                           ("WORKS", "Works Sanction"), ("GRANT", "Grant-in-aid Sanction")]:
            await _try(db, "INSERT INTO master_sanction_types (code,name,is_active) VALUES (:c,:n,TRUE) ON CONFLICT (code) DO NOTHING", {"c": code, "n": name})
        for code, name, mn, mx, role, desig in [
            ("D1", "Up to 1,00,000", 0, 100000, "role_DDO_APPROVER", "DDO"),
            ("D2", "Up to 10,00,000", 100000, 1000000, "role_SANCTION_AUTHORITY", "Head of Office"),
            ("D3", "Up to 1,00,00,000", 1000000, 10000000, "role_DEPT_ADMIN", "Head of Department"),
            ("D4", "Unlimited", 10000000, None, "role_TREASURY_ADMIN", "Secretary")]:
            await _try(db, """INSERT INTO master_delegation_powers (code,name,min_amount,max_amount,approver_role,approver_designation,is_active)
                VALUES (:c,:n,:mn,:mx,:r,:d,TRUE) ON CONFLICT (code) DO NOTHING""",
                {"c": code, "n": name, "mn": mn, "mx": mx, "r": role, "d": desig})

        # 4. Code-master groups (enums)
        GROUPS = {
            21: [("AMOUNT", "Amount"), ("VALIDITY", "Validity"), ("SCOPE", "Scope"), ("OTHER", "Other")],           # revision_type
            22: [("PENDING", "Pending"), ("DISPATCHED", "Dispatched"), ("DELIVERED", "Delivered")],                 # dispatch_status
            23: [("APPROVED", "Approved"), ("RETURNED", "Returned"), ("REJECTED", "Rejected")],                     # approval_decision
            24: [("PENDING", "Pending"), ("REVERSED", "Reversed"), ("NOT_REQUIRED", "Not Required")],               # reversal_status
        }
        for gid, items in GROUPS.items():
            for i, (dc, desc) in enumerate(items, 1):
                await _try(db, """INSERT INTO code_master (code_group_id,code_sub_group_id,code_desc,display_code,identify_code,active_flag,parent_flag,fix_flag)
                    SELECT :g,0,CAST(:d AS VARCHAR),CAST(:c AS VARCHAR),:i,'Y','N','Y'
                    WHERE NOT EXISTS (SELECT 1 FROM code_master WHERE code_group_id=:g AND display_code=CAST(:c AS VARCHAR))""",
                    {"g": gid, "d": desc, "c": dc, "i": i})

        # 5. Sanction T-Codes
        for tc, tn in [("SANC", "Sanction"), ("SANR", "Sanction Revision")]:
            await _try(db, """INSERT INTO t_code (trans_type_code,trans_type_name,trans_nature,module_name,inventory_effect,accounting_effect,requires_approval,requires_reference,is_active)
                VALUES (:tc,:tn,'EXPENSE','SANCTION','NONE',TRUE,TRUE,TRUE,TRUE)
                ON CONFLICT DO NOTHING""", {"tc": tc, "tn": tn})

        # 6. Module
        await _try(db, """INSERT INTO cfg_modules (module_code,module_name,icon,description,is_active,order_index)
            VALUES ('SANCTION','Sanction Management','stamp','Administrative/financial sanction, orders, revision, cancellation, release schedule.',TRUE,20)
            ON CONFLICT (module_code) DO NOTHING""")

        # verify
        print("=== SANCTION PHASE 0 ===")
        t = (await db.execute(text("select table_name from information_schema.tables where table_name like 'tb_sanction%' order by 1"))).fetchall()
        print("tb_sanction tables:", [x[0] for x in t])
        cm = (await db.execute(text("select master_code from cfg_custom_masters where module_code='SANCTION' order by 1"))).fetchall()
        print("sanction masters:", [x[0] for x in cm])
        st = (await db.execute(text("select code,name from master_sanction_types order by code"))).fetchall()
        print("sanction_types rows:", [tuple(x) for x in st])
        dp = (await db.execute(text("select count(*) from master_delegation_powers"))).scalar()
        print("delegation_powers rows:", dp)
        tc = (await db.execute(text("select trans_type_code from t_code where module_name='SANCTION'"))).fetchall()
        print("sanction t_codes:", [x[0] for x in tc])
        mod = (await db.execute(text("select module_code from cfg_modules order by 1"))).fetchall()
        print("modules:", [x[0] for x in mod])

asyncio.run(main())
