import asyncio, json
from sqlalchemy import text
from app.core.database import AsyncSessionLocal
from app.core.security import hash_password

# ── 1. Validation enforcement: DB CHECK constraints (amount > 0), NULL-tolerant for head rows ──
CHECKS = [
    ("tb_budget_estimates",            "ck_bgt_est_amt",   "proposed_estimate IS NULL OR proposed_estimate > 0"),
    ("tb_budget_allocations",          "ck_bgt_alc_amt",   "total_allocation IS NULL OR total_allocation > 0"),
    ("tb_budget_distributions",        "ck_bgt_dst_amt",   "amount_distributed IS NULL OR amount_distributed > 0"),
    ("tb_budget_reappropriations",     "ck_bgt_reapp_amt", "amount_proposed IS NULL OR amount_proposed > 0"),
    ("tb_budget_surrenders",           "ck_bgt_surr_amt",  "amount_surrendered IS NULL OR amount_surrendered > 0"),
    ("tb_budget_supplementary_requests","ck_bgt_supp_amt", "additional_requirement IS NULL OR additional_requirement > 0"),
]

# ── 2. Notification events + rules ──
EVENTS = [
    ("budget.submitted","Budget record submitted","New budget record awaiting verification"),
    ("budget.approved","Budget record approved","Budget record approved"),
    ("budget.returned","Budget record returned","Budget record returned for correction"),
    ("budget.rejected","Budget record rejected","Budget record rejected"),
]
RULES = [
    # event_code, rule_name, audience_type, audience_value, subject, body
    ("budget.submitted","Notify Accounts Officer","ROLE","role_ACCOUNTS_OFFICER",
     "Budget record {{application_number}} awaiting verification",
     "A budget record ({{form_code}} #{{record_id}}) has been submitted and is awaiting your verification."),
    ("budget.approved","Notify Originator (approved)","DYNAMIC_FIELD","created_by",
     "Budget record {{application_number}} approved",
     "Your budget record ({{form_code}} #{{record_id}}) has been approved."),
    ("budget.returned","Notify Originator (returned)","DYNAMIC_FIELD","created_by",
     "Budget record {{application_number}} returned",
     "Your budget record ({{form_code}} #{{record_id}}) was returned for correction."),
    ("budget.rejected","Notify Originator (rejected)","DYNAMIC_FIELD","created_by",
     "Budget record {{application_number}} rejected",
     "Your budget record ({{form_code}} #{{record_id}}) was rejected."),
]

# ── 3. Entity / Branch / Users ──
USERS = [
    ("budget.maker",   "Budget Maker (DDO)",   "role_DDO_MAKER"),
    ("budget.checker", "Accounts Officer",     "role_ACCOUNTS_OFFICER"),
    ("budget.officer", "Budget Officer",       "role_BUDGET_OFFICER"),
    ("audit.user",     "Audit User",           "role_AUDIT_USER"),
]

async def main():
    async with AsyncSessionLocal() as db:
        log = []

        # 1. CHECK constraints
        added = []
        for tbl, name, expr in CHECKS:
            try:
                await db.execute(text(f"ALTER TABLE {tbl} ADD CONSTRAINT {name} CHECK ({expr})"))
                await db.commit(); added.append(name)
            except Exception:
                await db.rollback()
        log.append(f"CHECK constraints present (added now: {added})")

        # 2. Notification events + rules
        for code,label,desc in EVENTS:
            await db.execute(text("""INSERT INTO cfg_notification_events (code,label,module_code,description,is_active)
                VALUES (:c,:l,'BUDGET',:d,TRUE) ON CONFLICT (code) DO NOTHING"""), {"c":code,"l":label,"d":desc})
        await db.commit()
        for ev,rn,at,av,subj,body in RULES:
            ex=(await db.execute(text("SELECT id FROM cfg_notification_rules WHERE event_code=:e AND rule_name=:n"),{"e":ev,"n":rn})).scalar()
            if not ex:
                await db.execute(text("""INSERT INTO cfg_notification_rules
                    (event_code,rule_name,channel,template_subject,template_body,audience_type,audience_value,is_active,priority)
                    VALUES (:e,:n,'INBOX',:s,:b,:at,:av,TRUE,10)"""),
                    {"e":ev,"n":rn,"s":subj,"b":body,"at":at,"av":av})
        await db.commit()
        log.append(f"notification events={len(EVENTS)} rules={len(RULES)}")

        # 3. Entity
        eid=(await db.execute(text("SELECT entity_id FROM entity_master WHERE entity_code='EGOV'"))).scalar()
        if not eid:
            eid=(await db.execute(text("""INSERT INTO entity_master
                (tenant_id,entity_code,entity_name,legal_name,short_name,entity_type,fiscal_year_start_month,timezone_name,is_head_entity,is_active,is_deleted)
                VALUES (1,'EGOV','eGalaxy Government','eGalaxy Government Entity','eGov','GOVERNMENT',4,'Asia/Kolkata',TRUE,TRUE,FALSE) RETURNING entity_id"""))).scalar()
        # Branch (only 1)
        bid=(await db.execute(text("SELECT branch_id FROM branch_master WHERE branch_code='HO' AND entity_id=:e"),{"e":eid})).scalar()
        if not bid:
            bid=(await db.execute(text("""INSERT INTO branch_master
                (tenant_id,entity_id,branch_code,branch_name,branch_short_name,branch_type,is_head_office,is_active,is_deleted)
                VALUES (1,:e,'HO','Head Office','HO','HEAD_OFFICE',TRUE,TRUE,FALSE) RETURNING branch_id"""),{"e":eid})).scalar()
        await db.commit()
        log.append(f"entity_id={eid} branch_id={bid}")

        # Users under the branch (password 123456)
        ph = hash_password("123456")
        office=(await db.execute(text("SELECT id FROM offices WHERE office_code='FIN-DDO-A1'"))).scalar()
        created_users=[]
        for login,name,role in USERS:
            uid=(await db.execute(text("SELECT id FROM app_users WHERE login_id=:l"),{"l":login})).scalar()
            if not uid:
                uid=(await db.execute(text("""INSERT INTO app_users
                    (login_id,full_name,email,password_hash,is_active,is_superuser,mfa_enabled,user_type,tenant_id,entity_id,branch_id,office_id,auth_mode)
                    VALUES (:l,:n,:em,:ph,TRUE,FALSE,FALSE,'INTERNAL',1,:e,:b,:o,'PASSWORD') RETURNING id"""),
                    {"l":login,"n":name,"em":f"{login}@egov.local","ph":ph,"e":eid,"b":bid,"o":office})).scalar()
            else:
                await db.execute(text("UPDATE app_users SET password_hash=:ph,entity_id=:e,branch_id=:b,office_id=:o WHERE id=:id"),
                    {"ph":ph,"e":eid,"b":bid,"o":office,"id":uid})
            # role
            rid=(await db.execute(text("SELECT id FROM roles WHERE role_code=:r"),{"r":role})).scalar()
            if rid:
                exr=(await db.execute(text("SELECT 1 FROM user_roles WHERE user_id=:u AND role_id=:r"),{"u":uid,"r":rid})).scalar()
                if not exr:
                    await db.execute(text("INSERT INTO user_roles (user_id,role_id) VALUES (:u,:r)"),{"u":uid,"r":rid})
            # office mapping
            if office:
                exo=(await db.execute(text("SELECT 1 FROM user_offices WHERE user_id=:u AND office_id=:o"),{"u":uid,"o":office})).scalar()
                if not exo:
                    await db.execute(text("INSERT INTO user_offices (user_id,office_id) VALUES (:u,:o)"),{"u":uid,"o":office})
            created_users.append((login,role,uid))
        # set admin password to 123456 too (per request "all users")
        await db.execute(text("UPDATE app_users SET password_hash=:ph WHERE login_id='admin'"),{"ph":ph})
        await db.commit()
        log.append(f"users: {created_users} + admin pw reset")

        print("=== FINAL SEED ===")
        for l in log: print(" -", l)
        # verify
        n_users=(await db.execute(text("SELECT login_id, entity_id, branch_id FROM app_users ORDER BY id"))).fetchall()
        print(" all users:", [tuple(x) for x in n_users])
        ck=(await db.execute(text("SELECT conname FROM pg_constraint WHERE conname LIKE 'ck_bgt_%' ORDER BY 1"))).fetchall()
        print(" check constraints:", [x[0] for x in ck])

asyncio.run(main())
