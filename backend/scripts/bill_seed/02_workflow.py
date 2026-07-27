"""Bill Phase 2 — BILL_STD workflow (Maker → Checker → Approver).
Reuses existing roles; same status vocabulary as SANCTION_STD (proven with the
workflow engine, inbox, WorkflowTimeline and the HEAD_LINES status badges)."""
import asyncio
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

WF = "BILL_STD"
MK = "role_DDO_MAKER,role_SUPER_ADMIN"
CK = "role_ACCOUNTS_OFFICER,role_SUPER_ADMIN"
AP = "role_SANCTION_AUTHORITY,role_SUPER_ADMIN"
TRANSITIONS = [
    ("DRAFT","SUBMITTED","SUBMIT","Submit for Verification",MK,True,0),
    ("RETURNED","SUBMITTED","SUBMIT","Resubmit",MK,True,0),
    ("SUBMITTED","VERIFIED","VERIFY","Verify & Forward",CK,True,0),
    ("SUBMITTED","RETURNED","RETURN","Return with Objection",CK,True,2),
    ("VERIFIED","APPROVED","APPROVE","Approve Bill",AP,True,0),
    ("VERIFIED","RETURNED","RETURN","Return with Objection",AP,True,2),
    ("VERIFIED","REJECTED","REJECT","Reject",AP,True,1),
]
STAGE_ROLE = [("MAKER","role_DDO_MAKER"),("CHECKER","role_ACCOUNTS_OFFICER"),("APPROVER","role_SANCTION_AUTHORITY")]
WF_FORMS = ["bill"]

async def main():
    async with AsyncSessionLocal() as db:
        await db.execute(text("DELETE FROM cfg_workflow_transitions WHERE workflow_code=:w"), {"w": WF})
        await db.execute(text("DELETE FROM cfg_workflow_stages WHERE workflow_code=:w"), {"w": WF})
        await db.execute(text("DELETE FROM cfg_workflows WHERE workflow_code=:w"), {"w": WF})
        await db.execute(text("""INSERT INTO cfg_workflows (workflow_code,workflow_name,initial_status,inbox_mode,is_active)
            VALUES (:w,'Bill Standard Workflow','DRAFT',FALSE,TRUE)"""), {"w": WF})
        for stage, idx in [("MAKER",1),("CHECKER",2),("APPROVER",3)]:
            await db.execute(text("""INSERT INTO cfg_workflow_stages (workflow_code,stage_code,order_index,is_active,sla_warning_pct)
                VALUES (:w,:s,:o,TRUE,25)"""), {"w": WF, "s": stage, "o": idx})
        for fs, ts, ac, al, rr, rem, oi in TRANSITIONS:
            await db.execute(text("""INSERT INTO cfg_workflow_transitions
                (workflow_code,from_status,to_status,action_code,action_label,required_role,requires_remarks,is_active,order_index,has_condition)
                VALUES (:w,:fs,:ts,:ac,:al,:rr,:rem,TRUE,:oi,FALSE)"""),
                {"w": WF, "fs": fs, "ts": ts, "ac": ac, "al": al, "rr": rr, "rem": rem, "oi": oi})
        for stage, role in STAGE_ROLE:
            ex = (await db.execute(text("SELECT 1 FROM cfg_stage_role WHERE stage_code=:s AND role_code=:r"), {"s": stage, "r": role})).scalar()
            if not ex:
                await db.execute(text("INSERT INTO cfg_stage_role (stage_code,role_code) VALUES (:s,:r)"), {"s": stage, "r": role})
        await db.execute(text("DELETE FROM cfg_workflow_forms WHERE workflow_code=:w"), {"w": WF})
        for fc in WF_FORMS:
            for stage in ("MAKER","CHECKER","APPROVER"):
                await db.execute(text("""INSERT INTO cfg_workflow_forms (workflow_code,form_code,stage_code,order_index,is_required)
                    VALUES (:w,:f,:s,0,TRUE)"""), {"w": WF, "f": fc, "s": stage})
        await db.commit()
        st = (await db.execute(text("SELECT count(*) FROM cfg_workflow_stages WHERE workflow_code=:w"), {"w": WF})).scalar()
        tr = (await db.execute(text("SELECT count(*) FROM cfg_workflow_transitions WHERE workflow_code=:w"), {"w": WF})).scalar()
        print(f"BILL_STD: stages={st} transitions={tr}")

asyncio.run(main())
