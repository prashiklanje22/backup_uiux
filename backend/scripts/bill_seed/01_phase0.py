"""Bill Phase 0 — schema + code-master + module + T-code.
Creates tb_bill, tb_bill_line, tb_bill_line_deduction, tb_bill_document;
code-master groups 31-38 (bill_type, claimant_type, document_type, deduction_type,
deduction_basis, deduction_mode, doc_sign_status, doc_verify_status); the BILL module; a BILL T-code.
Bill only — vouchers/reversal out of scope. Dropdown lists are Code-Master, not master tables."""
import asyncio
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

AUDIT = """
    id SERIAL PRIMARY KEY,
    status VARCHAR(30) DEFAULT 'DRAFT', submission_status VARCHAR(20) DEFAULT 'DRAFT',
    tenant_id INTEGER, entity_id INTEGER, branch_id INTEGER, is_active BOOLEAN DEFAULT TRUE,
    created_by INTEGER, updated_by INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(), updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
"""

TABLES = {
 "tb_bill": f"""CREATE TABLE IF NOT EXISTS tb_bill (
    {AUDIT},
    bill_number VARCHAR(50),
    bill_type_id INTEGER, claimant_type_id INTEGER, claimant_reference VARCHAR(100),
    invoice_number VARCHAR(60), invoice_date DATE,
    sanction_order_id INTEGER, account_head_id INTEGER,
    financial_year_id INTEGER, office_id INTEGER, department_id INTEGER,
    budget_availability NUMERIC(18,2) DEFAULT 0, due_date DATE, narration TEXT,
    gross_amount NUMERIC(18,2) DEFAULT 0, deduction_total NUMERIC(18,2) DEFAULT 0, net_amount NUMERIC(18,2) DEFAULT 0
 )""",
 "tb_bill_line": f"""CREATE TABLE IF NOT EXISTS tb_bill_line (
    {AUDIT},
    head_id INTEGER, line_no INTEGER,
    item_id INTEGER, item_description VARCHAR(255),
    qty NUMERIC(14,3) DEFAULT 0, uom_id INTEGER, rate NUMERIC(18,2) DEFAULT 0,
    taxable_amount NUMERIC(18,2) DEFAULT 0, deduction_total NUMERIC(18,2) DEFAULT 0, net_payable NUMERIC(18,2) DEFAULT 0
 )""",
 "tb_bill_line_deduction": f"""CREATE TABLE IF NOT EXISTS tb_bill_line_deduction (
    {AUDIT},
    head_id INTEGER, deduction_type_id INTEGER, basis INTEGER, percentage NUMERIC(6,3) DEFAULT 0,
    amount NUMERIC(18,2) DEFAULT 0, recipient_account_head_id INTEGER, tax_id VARCHAR(30),
    mode INTEGER, remittance_due_date DATE
 )""",
 "tb_bill_document": f"""CREATE TABLE IF NOT EXISTS tb_bill_document (
    {AUDIT},
    head_id INTEGER, document_type_id INTEGER, document_number VARCHAR(60), issue_date DATE,
    issuing_party VARCHAR(150), file_name VARCHAR(255), file_path TEXT,
    sign_status INTEGER, verify_status INTEGER, reviewer_remarks TEXT
 )""",
}

# code_group_id -> list of (display_code, description)
GROUPS = {
 31: [("SALARY","Salary Bill"),("CONTINGENT","Contingent Bill"),("CONTRACTOR","Contractor Bill"),("GRANT","Grant-in-Aid Bill"),("MEDICAL","Medical Reimbursement Bill")],
 32: [("EMPLOYEE","Employee"),("VENDOR","Vendor/Contractor"),("BENEFICIARY","Beneficiary"),("INSTITUTION","Institution")],
 33: [("INVOICE","Invoice"),("WCC","Work Completion Certificate"),("PO","Purchase Order"),("CHALLAN","Delivery Challan"),("AGREEMENT","Agreement/Contract"),("OTHER","Other")],
 34: [("TDS","Income Tax (TDS)"),("GST_TDS","GST TDS"),("PT","Professional Tax"),("GPF","GPF/CPF"),("ADV","Recovery of Advance"),("PENALTY","Penalty")],
 35: [("PCT","% of Taxable"),("FIXED","Fixed")],
 36: [("AUTO","Auto"),("MANUAL","Manual")],
 37: [("PENDING","Pending"),("SIGNED","Signed"),("REJECTED","Rejected")],
 38: [("NOT_VERIFIED","Not Verified"),("VERIFIED","Verified"),("REJECTED","Rejected")],
}

async def _try(db, sql, params=None):
    try:
        await db.execute(text(sql), params or {}); await db.commit()
    except Exception as e:
        await db.rollback(); print("  skip:", str(e)[:90])

async def main():
    async with AsyncSessionLocal() as db:
        for t, ddl in TABLES.items():
            await _try(db, ddl)
        for gid, items in GROUPS.items():
            for i, (dc, desc) in enumerate(items, 1):
                await _try(db, """INSERT INTO code_master (code_group_id,code_sub_group_id,code_desc,display_code,identify_code,active_flag,parent_flag,fix_flag)
                    SELECT :g,0,CAST(:d AS VARCHAR),CAST(:c AS VARCHAR),:i,'Y','N','Y'
                    WHERE NOT EXISTS (SELECT 1 FROM code_master WHERE code_group_id=:g AND display_code=CAST(:c AS VARCHAR))""",
                    {"g": gid, "d": desc, "c": dc, "i": i})
        await _try(db, """INSERT INTO t_code (trans_type_code,trans_type_name,trans_nature,module_name,inventory_effect,accounting_effect,requires_approval,requires_reference,is_active)
            VALUES ('BILL','Bill / Expenditure','EXPENSE','BILL','NONE',TRUE,TRUE,TRUE,TRUE) ON CONFLICT DO NOTHING""")
        await _try(db, """INSERT INTO cfg_modules (module_code,module_name,icon,description,is_active,order_index)
            VALUES ('BILL','Bill & Expenditure','receipt','Bill registration, line items, deductions & supporting documents.',TRUE,30)
            ON CONFLICT (module_code) DO NOTHING""")
        # verify
        t = (await db.execute(text("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'tb_bill%' ORDER BY 1"))).fetchall()
        print("=== BILL PHASE 0 ===")
        print("tables:", [x[0] for x in t])
        for gid in GROUPS:
            n = (await db.execute(text("SELECT count(*) FROM code_master WHERE code_group_id=:g"), {"g": gid})).scalar()
            print(f"  code group {gid}: {n} options")
        mod = (await db.execute(text("SELECT module_code FROM cfg_modules ORDER BY order_index"))).fetchall()
        print("modules:", [x[0] for x in mod])

asyncio.run(main())
