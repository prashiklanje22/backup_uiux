import asyncio
from datetime import date
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.routers.seed_router import _ensure_budget_custom_masters

async def main():
    async with AsyncSessionLocal() as db:
        log = []

        # ── 1. Primary masters: Financial Years ────────────────────────────────
        await db.execute(text("""
        INSERT INTO financial_years (year_code, year_name, start_date, end_date, status, is_current) VALUES
         ('2024-25','FY 2024-25','2024-04-01','2025-03-31','OPEN',false),
         ('2025-26','FY 2025-26','2025-04-01','2026-03-31','OPEN',false),
         ('2026-27','FY 2026-27','2026-04-01','2027-03-31','OPEN',true)
        ON CONFLICT (year_code) DO NOTHING"""))

        # ── Departments ────────────────────────────────────────────────────────
        await db.execute(text("""
        INSERT INTO departments (dept_code, dept_name, is_active) VALUES
         ('FIN','Finance Department',true),('PWD','Public Works Department',true),
         ('HLTH','Health Department',true),('EDU','Education Department',true)
        ON CONFLICT (dept_code) DO NOTHING"""))

        # ── Offices (hierarchy: Directorate -> Treasury -> DDO) ─────────────────
        await db.execute(text("""
        INSERT INTO offices (office_code, office_name, office_type, parent_office_id, department_id, is_active) VALUES
         ('FIN-DIR','Finance Directorate','Directorate',NULL,(SELECT id FROM departments WHERE dept_code='FIN'),true)
        ON CONFLICT (office_code) DO NOTHING"""))
        await db.execute(text("""
        INSERT INTO offices (office_code, office_name, office_type, parent_office_id, department_id, is_active) VALUES
         ('FIN-DTA','District Treasury A','Treasury',(SELECT id FROM offices WHERE office_code='FIN-DIR'),(SELECT id FROM departments WHERE dept_code='FIN'),true)
        ON CONFLICT (office_code) DO NOTHING"""))
        await db.execute(text("""
        INSERT INTO offices (office_code, office_name, office_type, parent_office_id, department_id, is_active) VALUES
         ('FIN-DDO-A1','DDO Office A1','DDO Office',(SELECT id FROM offices WHERE office_code='FIN-DTA'),(SELECT id FROM departments WHERE dept_code='FIN'),true),
         ('FIN-DDO-A2','DDO Office A2','DDO Office',(SELECT id FROM offices WHERE office_code='FIN-DTA'),(SELECT id FROM departments WHERE dept_code='FIN'),true)
        ON CONFLICT (office_code) DO NOTHING"""))
        await db.commit()
        log.append("primary masters: FY, departments, offices")

        # ── 2. Roles (spec §7, 15 roles) ───────────────────────────────────────
        await db.execute(text("""
        INSERT INTO roles (role_code, role_name, role_category, description, is_active) VALUES
         ('role_SUPER_ADMIN','System Super Admin','ADMIN','Global platform settings, module activation, master governance, workflow publishing.',true),
         ('role_DEPT_ADMIN','Department Admin','ADMIN','Department office mapping, user onboarding, dashboard/report access.',true),
         ('role_TREASURY_ADMIN','Treasury/Finance Admin','ADMIN','Treasury master, accounting period close, financial report publishing.',true),
         ('role_DDO_MAKER','DDO / Office Maker','MAKER','Create budget requests, sanctions, bills per office authority.',true),
         ('role_DDO_APPROVER','DDO / Office Approver','APPROVER','Approve/return/reject office-level records per delegation.',true),
         ('role_BUDGET_OFFICER','Budget Officer','APPROVER','Review estimates, allocate/distribute, approve reapp/surrender, control freeze.',true),
         ('role_SANCTION_AUTHORITY','Sanctioning Authority','APPROVER','Approve administrative/financial sanctions, revisions, cancellations.',true),
         ('role_ACCOUNTS_OFFICER','Accounts Officer','CHECKER','Verify bills, head mapping, voucher creation, monthly accounts.',true),
         ('role_PAYMENT_AUTHORIZER','Payment Authorizer','APPROVER','Authorize payment batches, certify reconciliation.',true),
         ('role_PROCUREMENT_OFFICER','Procurement Officer','MAKER','Tenders/RFQs, evaluation, award, POs, contracts.',true),
         ('role_WORKS_ENGINEER','Works Engineer/Division Officer','MAKER','Estimates, BOQ, measurement books, RA bills.',true),
         ('role_HR_PAYROLL_OFFICER','HR/Payroll Officer','MAKER','Employee data, payroll inputs, salary-bill workflow.',true),
         ('role_AUDIT_USER','Audit / Verification User','AUDITOR','Read-only access to transactions, reports, logs, exports.',true),
         ('role_REPORT_VIEWER','Report Viewer','VIEW_ONLY','Role-based dashboard and report access only.',true),
         ('role_API_SERVICE','API Service Account','SYSTEM','Machine-to-machine scoped access, key rotation, IP restriction.',true)
        ON CONFLICT (role_code) DO NOTHING"""))
        await db.commit()
        log.append("roles (15)")

        # ── 3. Custom masters (creates tables + registry + columns) ────────────
        created = await _ensure_budget_custom_masters(db)
        log.append(f"custom masters ensured; newly created: {created}")

        # ── 4. Code-master groups ──────────────────────────────────────────────
        # group 1 = head_type (used by account_heads.head_type); others for enums
        GROUPS = {
            1:  [("DEMAND","Demand/Grant"),("MAJOR","Major Head"),("MINOR","Minor Head"),("SUB","Sub Head"),("DETAILED","Detailed Head")],
            11: [("ORIGINAL","Original"),("REVISED","Revised"),("SUPPLEMENTARY","Supplementary")],       # BUDGET_ESTIMATE_TYPE
            12: [("NORMAL","Normal"),("URGENT","Urgent"),("EMERGENCY","Emergency")],                      # BUDGET_URGENCY
            13: [("SOFT","Soft (warn only)"),("HARD","Hard (block)"),("FULL_CLOSE","Full Close")],        # BUDGET_FREEZE_TYPE
            14: [("PERCENTAGE","Percentage"),("ABSOLUTE","Absolute")],                                    # BUDGET_CONTROL_TYPE
            15: [("HEAD","Head"),("OFFICE","Office"),("SCHEME","Scheme")],                                # BUDGET_CONTROL_LEVEL
            16: [("HIGH","High"),("MEDIUM","Medium"),("LOW","Low")],                                      # PRIORITY
            17: [("RECURRING","Recurring"),("NON_RECURRING","Non-Recurring")],                            # RECURRING
            18: [("DRAFT","Draft"),("SUBMITTED","Submitted"),("VERIFIED","Verified"),("APPROVED","Approved"),
                 ("RETURNED","Returned"),("REJECTED","Rejected"),("CANCELLED","Cancelled"),("CLOSED","Closed"),("LOCKED","Locked")],  # TXN_STATUS
        }
        for gid, items in GROUPS.items():
            for i,(code,desc) in enumerate(items, start=1):
                await db.execute(text("""
                    INSERT INTO code_master (code_group_id, code_sub_group_id, code_desc, display_code, identify_code, active_flag, parent_flag, fix_flag)
                    SELECT :g, 0, CAST(:d AS VARCHAR), CAST(:c AS VARCHAR), :idc, 'Y', 'N', 'Y'
                    WHERE NOT EXISTS (SELECT 1 FROM code_master WHERE code_group_id=:g AND display_code=CAST(:c AS VARCHAR))
                """), {"g": gid, "d": desc, "c": code, "idc": i})
        await db.commit()
        log.append(f"code-master groups: {sorted(GROUPS)}")

        # ── 5. Seed rows into masters ──────────────────────────────────────────
        # 5a. Chart of Accounts into master_account_heads (labeled "Budget Head")
        coa = [
            ('D01','Demand 01 - Finance','DEMAND','D01',None),
            ('2052','2052 Secretariat General Services','MAJOR','D01','D01'),
            ('2052-090','090 Secretariat','MINOR','D01','2052'),
            ('2052-090-01','01 Establishment','SUB','D01','2052-090'),
            ('2052-090-01-01','01 Salaries (Detailed)','DETAILED','D01','2052-090-01'),
            ('2052-090-02','02 Office Expenses','SUB','D01','2052-090'),
        ]
        for code,name,htype,demand,parent_code in coa:
            await db.execute(text("""
                INSERT INTO master_account_heads (code,name,head_type,demand_number,parent_head_id,is_active)
                VALUES (:c,:n,:h,:d,(SELECT id FROM master_account_heads WHERE code=:p),TRUE)
                ON CONFLICT (code) DO NOTHING
            """), {"c":code,"n":name,"h":htype,"d":demand,"p":parent_code})

        # 5b. Object heads
        for code,name,cls in [('OBJ01','Salaries','REVENUE'),('OBJ02','Wages','REVENUE'),('OBJ03','Travel Expenses','REVENUE'),
                              ('OBJ04','Office Expenses','REVENUE'),('OBJ05','Grants-in-aid','REVENUE'),
                              ('OBJ06','Machinery & Equipment','CAPITAL'),('OBJ07','Major Works','CAPITAL')]:
            await db.execute(text("INSERT INTO master_object_heads (code,name,object_class,is_active) VALUES (:c,:n,:cl,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name,"cl":cls})

        # 5c. Program categories
        for code,name in [('P01','General Administration'),('P02','Infrastructure'),('P03','Social Welfare')]:
            await db.execute(text("INSERT INTO master_program_categories (code,name,is_active) VALUES (:c,:n,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name})

        # 5d. Fund sources
        for code,name in [('SF','State Fund'),('CS','Central Share'),('EA','Externally Aided'),('OR','Own Revenue')]:
            await db.execute(text("INSERT INTO master_fund_sources (code,name,is_active) VALUES (:c,:n,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name})

        # 5e. Authority levels (amount slabs)
        for code,name,mn,mx,role,rank in [('L1','Up to 1,00,000',0,100000,'role_DDO_MAKER',1),('L2','Up to 10,00,000',100000,1000000,'role_BUDGET_OFFICER',2),
                                          ('L3','Up to 1,00,00,000',1000000,10000000,'role_DEPT_ADMIN',3),('L4','Unlimited',10000000,None,'role_TREASURY_ADMIN',4)]:
            await db.execute(text("INSERT INTO master_authority_levels (code,name,min_amount,max_amount,approver_role,rank,is_active) VALUES (:c,:n,:mn,:mx,:r,:rk,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name,"mn":mn,"mx":mx,"r":role,"rk":rank})

        # 5f. Periods (quarters for current FY)
        fy = (await db.execute(text("SELECT id FROM financial_years WHERE is_current=true LIMIT 1"))).scalar()
        for code,name,ptype,ps,pe in [('Q1','Q1 Apr-Jun','QUARTER',date(2026,4,1),date(2026,6,30)),('Q2','Q2 Jul-Sep','QUARTER',date(2026,7,1),date(2026,9,30)),
                                     ('Q3','Q3 Oct-Dec','QUARTER',date(2026,10,1),date(2026,12,31)),('Q4','Q4 Jan-Mar','QUARTER',date(2027,1,1),date(2027,3,31))]:
            await db.execute(text("INSERT INTO master_periods (code,name,period_type,financial_year_id,period_start,period_end,is_active) VALUES (:c,:n,:t,:fy,:ps,:pe,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name,"t":ptype,"fy":fy,"ps":ps,"pe":pe})

        # 5g. Release types / reasons / override types
        for code,name in [('INITIAL','Initial Release'),('ADDITIONAL','Additional Release'),('REVISED','Revised Release'),('WITHDRAWAL','Withdrawal')]:
            await db.execute(text("INSERT INTO master_release_types (code,name,is_active) VALUES (:c,:n,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name})
        for code,name,ctx in [('SAVINGS','Savings redeployment','REAPPROPRIATION'),('EXCESS','Excess provision','SURRENDER'),('REALLOC','Scheme reallocation','REAPPROPRIATION'),('YEAR_END','Year-end surrender','SURRENDER')]:
            await db.execute(text("INSERT INTO master_reasons (code,name,reason_context,is_active) VALUES (:c,:n,:x,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name,"x":ctx})
        for code,name in [('WARN_OVR','Warning Override'),('TEMP_REL','Temporary Release'),('EMRG','Emergency Route')]:
            await db.execute(text("INSERT INTO master_override_types (code,name,is_active) VALUES (:c,:n,TRUE) ON CONFLICT (code) DO NOTHING"), {"c":code,"n":name})
        await db.commit()
        log.append("master rows: COA(6), object(7), program(3), fund(4), authority(4), periods(4), release(4), reasons(4), override(3)")

        # ── verify counts ──────────────────────────────────────────────────────
        print("=== SEED LOG ===")
        for l in log: print(" -", l)
        print("=== COUNTS ===")
        for t in ['financial_years','departments','offices','roles','master_account_heads','master_object_heads',
                  'master_program_categories','master_fund_sources','master_authority_levels','master_periods',
                  'master_release_types','master_reasons','master_override_types']:
            c=(await db.execute(text(f'select count(*) from {t}'))).scalar()
            print(f"  {t} = {c}")
        cm=(await db.execute(text("select code_group_id, count(*) from code_master group by code_group_id order by 1"))).fetchall()
        print("  code_master groups:", [tuple(x) for x in cm])

asyncio.run(main())
