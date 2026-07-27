"""Bill Phase 5-6 — CHECK validations, notification events/rules, dashboard, reports, doc checklist."""
import asyncio, json
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

CHECKS = [
    ("tb_bill",                "ck_bill_net",     "net_amount IS NULL OR gross_amount IS NULL OR deduction_total IS NULL OR net_amount = gross_amount - deduction_total"),
    ("tb_bill_line",           "ck_billline_qty", "qty IS NULL OR qty >= 0"),
    ("tb_bill_line",           "ck_billline_rate","rate IS NULL OR rate >= 0"),
    ("tb_bill_line_deduction", "ck_billded_amt",  "amount IS NULL OR amount >= 0"),
]
EVENTS = [
    ("bill.submitted", "Bill submitted", "Bill submitted and awaiting verification"),
    ("bill.approved",  "Bill approved",  "Bill approved"),
    ("bill.returned",  "Bill returned",  "Bill returned with objection"),
    ("bill.rejected",  "Bill rejected",  "Bill rejected"),
]
RULES = [
    ("bill.submitted", "Notify Accounts Officer (bill)", "ROLE", "role_ACCOUNTS_OFFICER",
     "Bill awaiting verification", "A bill has been submitted and is awaiting your verification."),
    ("bill.approved", "Notify Originator (bill approved)", "DYNAMIC_FIELD", "created_by",
     "Bill approved", "Your bill has been approved."),
    ("bill.returned", "Notify Originator (bill returned)", "DYNAMIC_FIELD", "created_by",
     "Bill returned", "Your bill was returned with objection for correction."),
    ("bill.rejected", "Notify Originator (bill rejected)", "DYNAMIC_FIELD", "created_by",
     "Bill rejected", "Your bill was rejected."),
]
def stat(sql, color, icon, prefix="₹ ", suffix=""):
    return sql, {"color": color, "icon": icon, "value_key": "v", "prefix": prefix, "suffix": suffix}
WIDGETS = [
    ("pending_verif", "Pending Verification", *stat("SELECT COUNT(*) v FROM tb_bill WHERE status='SUBMITTED'", "amber", "Clock", "", "")),
    ("pending_appr",  "Pending Approval",     *stat("SELECT COUNT(*) v FROM tb_bill WHERE status='VERIFIED'", "orange", "ClipboardCheck", "", "")),
    ("approved",      "Approved Bills",       *stat("SELECT COUNT(*) v FROM tb_bill WHERE status='APPROVED'", "green", "FileCheck", "", "")),
    ("net",           "Net Payable (Approved)",*stat("SELECT COALESCE(SUM(net_amount),0) v FROM tb_bill WHERE status='APPROVED'", "indigo", "Banknote")),
    ("ded",           "Total Deductions",     *stat("SELECT COALESCE(SUM(deduction_total),0) v FROM tb_bill", "rose", "Scissors")),
    ("docs",          "Supporting Documents", *stat("SELECT COUNT(*) v FROM tb_bill_document", "cyan", "Paperclip", "", "")),
]
REPORTS = [
    ("BIL_R01", "Bill Register",
     "SELECT b.bill_number, bt.code_desc AS bill_type, b.claimant_reference, b.invoice_number, b.gross_amount, b.deduction_total, b.net_amount, b.status "
     "FROM tb_bill b LEFT JOIN code_master bt ON bt.code_mst_id=b.bill_type_id AND bt.code_group_id=31 ORDER BY b.id DESC"),
    ("BIL_R02", "Bill Pending-Actions Worklist",
     "SELECT b.bill_number, b.claimant_reference, b.net_amount, b.status, "
     "CASE b.status WHEN 'SUBMITTED' THEN 'Verification' WHEN 'VERIFIED' THEN 'Approval' ELSE b.status END AS pending_with, b.updated_at "
     "FROM tb_bill b WHERE b.status IN ('SUBMITTED','VERIFIED') ORDER BY b.updated_at"),
    ("BIL_R03", "Deduction / TDS Register",
     "SELECT b.bill_number, dt.code_desc AS deduction_type, d.percentage, d.amount, h.code AS recipient_head "
     "FROM tb_bill_line_deduction d LEFT JOIN tb_bill_line l ON l.id=d.head_id LEFT JOIN tb_bill b ON b.id=l.head_id "
     "LEFT JOIN code_master dt ON dt.code_mst_id=d.deduction_type_id AND dt.code_group_id=34 "
     "LEFT JOIN master_account_heads h ON h.id=d.recipient_account_head_id ORDER BY d.id"),
    ("BIL_R04", "Bill Line Items Register",
     "SELECT b.bill_number, l.line_no, i.name AS item, l.qty, l.rate, l.taxable_amount, l.net_payable "
     "FROM tb_bill_line l LEFT JOIN tb_bill b ON b.id=l.head_id LEFT JOIN master_item_master i ON i.id=l.item_id ORDER BY l.head_id, l.line_no"),
]
CHECKLIST = [
    ("BILL_INVOICE", "Invoice / Bill Copy", "tb_bill", "DRAFT", True),
    ("BILL_SANCTION","Sanction Reference Copy", "tb_bill", "DRAFT", False),
    ("BILL_WCC",     "Work Completion Certificate", "tb_bill", "DRAFT", False),
]
ROLES = ["role_ACCOUNTS_OFFICER", "role_SANCTION_AUTHORITY", "role_SUPER_ADMIN"]

async def _try(db, sql, params=None):
    try:
        await db.execute(text(sql), params or {}); await db.commit()
    except Exception:
        await db.rollback()

async def main():
    async with AsyncSessionLocal() as db:
        for tbl, name, expr in CHECKS:
            await _try(db, f"ALTER TABLE {tbl} ADD CONSTRAINT {name} CHECK ({expr})")
        for code, label, desc in EVENTS:
            await _try(db, "INSERT INTO cfg_notification_events (code,label,module_code,description,is_active) VALUES (:c,:l,'BILL',:d,TRUE) ON CONFLICT (code) DO NOTHING", {"c": code, "l": label, "d": desc})
        for ev, rn, at, av, subj, body in RULES:
            exr = (await db.execute(text("SELECT 1 FROM cfg_notification_rules WHERE event_code=:e AND rule_name=:n"), {"e": ev, "n": rn})).scalar()
            if not exr:
                await _try(db, """INSERT INTO cfg_notification_rules (event_code,rule_name,channel,template_subject,template_body,audience_type,audience_value,is_active,priority)
                    VALUES (:e,:n,'INBOX',:s,:b,:at,:av,TRUE,10)""", {"e": ev, "n": rn, "s": subj, "b": body, "at": at, "av": av})
        # doc checklist
        for cc, dn, tbl, stage, mand in CHECKLIST:
            exd = (await db.execute(text("SELECT 1 FROM cfg_doc_checklist WHERE checklist_code=:c"), {"c": cc})).scalar()
            if not exd:
                await _try(db, """INSERT INTO cfg_doc_checklist (checklist_code,document_name,table_code,applicable_stage,is_mandatory,max_size_mb,is_active,sort_order)
                    VALUES (:c,:d,:t,:s,:m,10.0,TRUE,0)""", {"c": cc, "d": dn, "t": tbl, "s": stage, "m": mand})
        # dashboard
        await _try(db, "DELETE FROM cfg_dashboard_widgets WHERE dashboard_id IN (SELECT id FROM cfg_dashboards WHERE name='Bill Dashboard')")
        await _try(db, "DELETE FROM cfg_dashboard_roles WHERE dashboard_id IN (SELECT id FROM cfg_dashboards WHERE name='Bill Dashboard')")
        await _try(db, "DELETE FROM cfg_dashboards WHERE name='Bill Dashboard'")
        did = (await db.execute(text("INSERT INTO cfg_dashboards (name,description,is_default,is_active) VALUES ('Bill Dashboard','Bills, verification/approval queues, deductions & documents',FALSE,TRUE) RETURNING id"))).scalar()
        await db.commit()
        gx = 0
        for i, (key, title, sql, cfg) in enumerate(WIDGETS):
            await _try(db, """INSERT INTO cfg_dashboard_widgets (dashboard_id,widget_key,widget_type,title,sql_query,config,grid_x,grid_y,grid_w,grid_h,sort_order)
                VALUES (:d,:k,'stat_card',:t,:q,CAST(:c AS JSONB),:x,0,3,2,:o)""",
                {"d": did, "k": key, "t": title, "q": sql, "c": json.dumps(cfg), "x": gx, "o": i})
            gx = (gx + 3) % 12
        for r in ROLES:
            await _try(db, "INSERT INTO cfg_dashboard_roles (dashboard_id,role_code) VALUES (:d,:r)", {"d": did, "r": r})
        # reports
        for code, name, sql in REPORTS:
            await _try(db, "DELETE FROM cfg_reports WHERE report_code=:c", {"c": code})
            await _try(db, """INSERT INTO cfg_reports (report_code,report_name,description,query_type,sql_query,parameters,module_code,allowed_roles,chart_type,is_dashboard,export_allowed,is_active)
                VALUES (:c,:n,:d,'SQL',:q,CAST(:p AS JSONB),'BILL',CAST(:r AS JSONB),'TABLE',FALSE,TRUE,TRUE)""",
                {"c": code, "n": name, "d": f"{name} (Bill module)", "q": sql,
                 "p": json.dumps([{"code": "fy", "label": "Financial Year"}, {"code": "office", "label": "Office"}]),
                 "r": json.dumps(ROLES)})
        # verify
        ck = (await db.execute(text("SELECT conname FROM pg_constraint WHERE conname LIKE 'ck_bill%' ORDER BY 1"))).fetchall()
        ev = (await db.execute(text("SELECT count(*) FROM cfg_notification_events WHERE module_code='BILL'"))).scalar()
        w = (await db.execute(text("SELECT count(*) FROM cfg_dashboard_widgets WHERE dashboard_id=:d"), {"d": did})).scalar()
        rc = (await db.execute(text("SELECT count(*) FROM cfg_reports WHERE module_code='BILL'"))).scalar()
        dc = (await db.execute(text("SELECT count(*) FROM cfg_doc_checklist WHERE table_code='tb_bill'"))).scalar()
        print("=== BILL PHASE 5-6 ===")
        print("CHECK constraints:", [x[0] for x in ck])
        print(f"notif events={ev}; dashboard widgets={w}; reports={rc}; doc checklist={dc}")
        bad = []
        for code, name, sql in REPORTS:
            try:
                await db.execute(text(sql))
            except Exception as e:
                bad.append((code, str(e)[:60]))
            await db.rollback()
        print("report SQL errors:", bad or "none")

asyncio.run(main())
