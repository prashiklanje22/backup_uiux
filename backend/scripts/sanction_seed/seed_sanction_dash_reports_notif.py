"""Sanction Phase 4-6 — CHECK validations, notification events/rules, dashboard, reports."""
import asyncio, json
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

CHECKS = [
    ("tb_sanction_request",          "ck_snr_amt",  "proposed_amount IS NULL OR proposed_amount > 0"),
    ("tb_sanction_order",            "ck_so_amt",   "sanction_amount IS NULL OR sanction_amount > 0"),
    ("tb_sanction_revision",         "ck_srv_amt",  "revised_amount IS NULL OR revised_amount > 0"),
    ("tb_sanction_cancellation",     "ck_scn_amt",  "unutilized_amount IS NULL OR unutilized_amount >= 0"),
    ("tb_sanction_release_schedule", "ck_srs_amt",  "tranche_amount IS NULL OR tranche_amount > 0"),
]
EVENTS = [
    ("sanction.submitted", "Sanction submitted", "New sanction record awaiting verification"),
    ("sanction.approved",  "Sanction approved",  "Sanction record approved"),
    ("sanction.returned",  "Sanction returned",  "Sanction record returned for correction"),
    ("sanction.rejected",  "Sanction rejected",  "Sanction record rejected"),
]
RULES = [
    ("sanction.submitted", "Notify Accounts Officer (sanction)", "ROLE", "role_ACCOUNTS_OFFICER",
     "New sanction record awaiting verification", "A sanction record has been submitted and is awaiting your verification."),
    ("sanction.approved", "Notify Originator (sanction approved)", "DYNAMIC_FIELD", "created_by",
     "Sanction approved", "Your sanction record has been approved."),
    ("sanction.returned", "Notify Originator (sanction returned)", "DYNAMIC_FIELD", "created_by",
     "Sanction returned", "Your sanction record was returned for correction."),
    ("sanction.rejected", "Notify Originator (sanction rejected)", "DYNAMIC_FIELD", "created_by",
     "Sanction rejected", "Your sanction record was rejected."),
]
def stat(sql, color, icon, prefix="₹ ", suffix=""):
    return sql, {"color": color, "icon": icon, "value_key": "v", "prefix": prefix, "suffix": suffix}
WIDGETS = [
    ("pending", "Requests Pending", *stat("SELECT COUNT(*) v FROM tb_sanction_request WHERE status IS DISTINCT FROM 'APPROVED'", "amber", "Clock", "", "")),
    ("orders",  "Sanction Orders",  *stat("SELECT COUNT(*) v FROM tb_sanction_order", "indigo", "FileCheck", "", "")),
    ("samount", "Sanctioned Amount",*stat("SELECT COALESCE(SUM(sanction_amount),0) v FROM tb_sanction_order", "green", "Banknote")),
    ("rel",     "Release Schedules",*stat("SELECT COUNT(*) v FROM tb_sanction_release_schedule", "cyan", "CalendarClock", "", "")),
    ("rev",     "Revisions",        *stat("SELECT COUNT(*) v FROM tb_sanction_revision", "purple", "Pencil", "", "")),
    ("can",     "Cancellations",    *stat("SELECT COUNT(*) v FROM tb_sanction_cancellation", "rose", "Ban", "", "")),
]
REPORTS = [
    ("SNC_R01", "Sanction Request Register", "SELECT r.request_number, s.name sanction_type, d.dept_name, o.office_name, h.code head, r.proposed_amount, r.status FROM tb_sanction_request r LEFT JOIN master_sanction_types s ON CAST(s.id AS TEXT)=r.sanction_type LEFT JOIN departments d ON d.id=r.department_id LEFT JOIN offices o ON o.id=r.office_id LEFT JOIN master_account_heads h ON h.id=r.account_head_id ORDER BY r.id"),
    ("SNC_R02", "Sanction Order Register", "SELECT so.sanction_order_number, so.sanction_date, fy.year_code, h.code head, so.sanction_amount, so.dispatch_status FROM tb_sanction_order so LEFT JOIN financial_years fy ON fy.id=so.financial_year_id LEFT JOIN master_account_heads h ON h.id=so.account_head_id ORDER BY so.id"),
    ("SNC_R03", "Sanction Revision Register", "SELECT rv.revision_number, o.sanction_order_number, rv.revision_type, rv.old_amount, rv.revised_amount FROM tb_sanction_revision rv LEFT JOIN tb_sanction_order o ON o.id=rv.original_sanction_id ORDER BY rv.id"),
    ("SNC_R04", "Sanction Cancellation Register", "SELECT c.cancellation_number, o.sanction_order_number, c.unutilized_amount, c.accounting_reversal_status FROM tb_sanction_cancellation c LEFT JOIN tb_sanction_order o ON o.id=c.original_sanction_id ORDER BY c.id"),
    ("SNC_R05", "Sanction Release Schedule Register", "SELECT rs.schedule_number, o.sanction_order_number, rs.tranche_number, rs.tranche_amount, rs.due_date FROM tb_sanction_release_schedule rs LEFT JOIN tb_sanction_order o ON o.id=rs.sanction_order_id ORDER BY rs.id"),
]
ROLES = ["role_SANCTION_AUTHORITY", "role_BUDGET_OFFICER", "role_SUPER_ADMIN"]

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
            await _try(db, "INSERT INTO cfg_notification_events (code,label,module_code,description,is_active) VALUES (:c,:l,'SANCTION',:d,TRUE) ON CONFLICT (code) DO NOTHING", {"c": code, "l": label, "d": desc})
        for ev, rn, at, av, subj, body in RULES:
            exr = (await db.execute(text("SELECT 1 FROM cfg_notification_rules WHERE event_code=:e AND rule_name=:n"), {"e": ev, "n": rn})).scalar()
            if not exr:
                await _try(db, """INSERT INTO cfg_notification_rules (event_code,rule_name,channel,template_subject,template_body,audience_type,audience_value,is_active,priority)
                    VALUES (:e,:n,'INBOX',:s,:b,:at,:av,TRUE,10)""", {"e": ev, "n": rn, "s": subj, "b": body, "at": at, "av": av})
        # dashboard
        await _try(db, "DELETE FROM cfg_dashboard_widgets WHERE dashboard_id IN (SELECT id FROM cfg_dashboards WHERE name='Sanction Dashboard')")
        await _try(db, "DELETE FROM cfg_dashboard_roles WHERE dashboard_id IN (SELECT id FROM cfg_dashboards WHERE name='Sanction Dashboard')")
        await _try(db, "DELETE FROM cfg_dashboards WHERE name='Sanction Dashboard'")
        did = (await db.execute(text("INSERT INTO cfg_dashboards (name,description,is_default,is_active) VALUES ('Sanction Dashboard','Sanction requests, orders, releases, revisions & cancellations (spec §11)',FALSE,TRUE) RETURNING id"))).scalar()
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
                VALUES (:c,:n,:d,'SQL',:q,CAST(:p AS JSONB),'SANCTION',CAST(:r AS JSONB),'TABLE',FALSE,TRUE,TRUE)""",
                {"c": code, "n": name, "d": f"{name} (spec §12)", "q": sql,
                 "p": json.dumps([{"code": "fy", "label": "Financial Year"}, {"code": "office", "label": "Office"}]),
                 "r": json.dumps(ROLES)})
        # verify
        ck = (await db.execute(text("SELECT conname FROM pg_constraint WHERE conname LIKE 'ck_s%_amt' ORDER BY 1"))).fetchall()
        ev = (await db.execute(text("SELECT count(*) FROM cfg_notification_events WHERE module_code='SANCTION'"))).scalar()
        w = (await db.execute(text("SELECT count(*) FROM cfg_dashboard_widgets WHERE dashboard_id=:d"), {"d": did})).scalar()
        rc = (await db.execute(text("SELECT count(*) FROM cfg_reports WHERE module_code='SANCTION'"))).scalar()
        print("=== SANCTION PHASE 4-6 ===")
        print("CHECK constraints:", [x[0] for x in ck])
        print(f"notif events={ev}; dashboard widgets={w}; reports={rc}")
        bad = []
        for code, name, sql in REPORTS:
            try:
                await db.execute(text(sql))
            except Exception as e:
                bad.append((code, str(e)[:50]))
            await db.rollback()
        print("report SQL errors:", bad or "none")

asyncio.run(main())
