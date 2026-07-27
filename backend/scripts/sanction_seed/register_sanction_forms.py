"""Sanction Phase 1 — register + generate the 6 forms (table-source SINGLE) bound to tb_sanction_*."""
import asyncio
from sqlalchemy import text, delete
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenColumn, CfgGenTable
from app.generator.engine import generate_table

FYR  = dict(ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name")
DEPT = dict(ref_type="MASTER", ref_target="departments", ref_display="dept_code,dept_name")
OFF  = dict(ref_type="MASTER", ref_target="offices", ref_display="office_code,office_name")
HEAD = dict(ref_type="MASTER", ref_target="master_account_heads", ref_display="code,name")
STYPE= dict(ref_type="MASTER", ref_target="master_sanction_types", ref_display="code,name")
def STATIC(*vl): return dict(ref_type="STATIC", static_options=[{"value": v, "label": l} for v, l in vl])
def FORM(tc, label_key): return dict(ref_type="FORM", ref_target=tc, ref_filter="APPROVED", ref_config={"label_key": label_key})

def C(code, label, dtype, order, section, req=False, ro=False, show_list=False, span=2, **ref):
    return dict(column_code=code, column_label=label, data_type=dtype, order_index=order, section_name=section,
                is_required=req, is_readonly=ro, show_in_list=show_list, show_in_form=True, col_span=span,
                ref_type=ref.get("ref_type"), ref_target=ref.get("ref_target"),
                ref_display_fields=ref.get("ref_display"), static_options=ref.get("static_options"),
                ref_filter=ref.get("ref_filter"), ref_config=ref.get("ref_config"))

FORMS = [
 dict(tc="sanction_request", name="Sanction Request", icon="📝", tb="tb_sanction_request",
   prefix="SNR", target="request_number", txn=True, wf=True, cols=[
    C("request_number","Request Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("sanction_type","Sanction Type","VARCHAR",20,"Identification",req=True,show_list=True,**STYPE),
    C("department_id","Department","INTEGER",30,"Identification",req=True,**DEPT),
    C("office_id","Office","INTEGER",40,"Identification",req=True,show_list=True,**OFF),
    C("account_head_id","Budget Head","INTEGER",50,"Classification",req=True,**HEAD),
    C("purpose","Purpose","TEXT",60,"Details",req=True,span=4),
    C("proposed_amount","Proposed Amount (Rs.)","NUMERIC",70,"Amounts",req=True,show_list=True),
    C("budget_availability","Budget Availability (Rs.)","NUMERIC",80,"Amounts",ro=True),
    C("beneficiary_vendor_work_link","Beneficiary / Vendor / Work","VARCHAR",90,"Details"),
    C("expected_outcome","Expected Outcome","TEXT",100,"Details",span=4),
    C("draft_order_template","Draft Order Template","TEXT",110,"Documents",span=4),
    C("supporting_documents","Supporting Documents","VARCHAR",120,"Documents"),
   ]),
 dict(tc="sanction_order", name="Sanction Order", icon="📜", tb="tb_sanction_order",
   prefix="SO", target="sanction_order_number", txn=True, wf=True, cols=[
    C("sanction_order_number","Sanction Order Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("sanction_date","Sanction Date","DATE",20,"Identification",req=True,show_list=True),
    C("financial_year_id","Financial Year","INTEGER",25,"Identification",req=True,**FYR),
    C("office_id","Office","INTEGER",28,"Identification",req=True,**OFF),
    C("authority_name","Authority Name","VARCHAR",30,"Authority",req=True),
    C("authority_designation","Authority Designation","VARCHAR",40,"Authority",req=True),
    C("sanction_amount","Sanction Amount (Rs.)","NUMERIC",50,"Amounts",req=True,show_list=True),
    C("account_head_id","Budget Head","INTEGER",60,"Classification",req=True,**HEAD),
    C("conditions","Conditions","TEXT",70,"Details",span=4),
    C("validity_period","Validity Period","VARCHAR",80,"Details"),
    C("release_schedule","Release Schedule","TEXT",90,"Details",span=4),
    C("digital_signature","Digital Signature","TEXT",100,"Issue"),
    C("order_pdf","Order PDF","TEXT",110,"Issue",ro=True),
    C("dispatch_status","Dispatch Status","VARCHAR",120,"Issue",**STATIC(("PENDING","Pending"),("DISPATCHED","Dispatched"),("DELIVERED","Delivered"))),
   ]),
 dict(tc="sanction_approval_note", name="Sanction Approval Note", icon="🗒️", tb="tb_sanction_approval_note",
   prefix="SAN", target="note_number", txn=False, wf=False, cols=[
    C("note_number","Note Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("linked_request_id","Linked Request","INTEGER",20,"Identification",req=True,show_list=True,**FORM("sanction_request","request_number")),
    C("financial_concurrence_required","Financial Concurrence Required","BOOLEAN",30,"Checks"),
    C("legal_vetting_required","Legal / Vetting Required","BOOLEAN",40,"Checks"),
    C("budget_certificate","Budget Certificate","VARCHAR",50,"Checks"),
    C("file_movement_history","File Movement History","TEXT",60,"Notes",span=4),
    C("recommendation","Recommendation","TEXT",70,"Notes",span=4),
    C("approver_remarks","Approver Remarks","TEXT",80,"Notes",span=4),
    C("approval_decision","Approval Decision","VARCHAR",90,"Notes",**STATIC(("APPROVED","Approved"),("RETURNED","Returned"),("REJECTED","Rejected"))),
   ]),
 dict(tc="sanction_revision", name="Sanction Revision", icon="✏️", tb="tb_sanction_revision",
   prefix="SRV", target="revision_number", txn=True, wf=True, cols=[
    C("revision_number","Revision Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("original_sanction_id","Original Sanction","INTEGER",20,"Identification",req=True,show_list=True,**FORM("sanction_order","sanction_order_number")),
    C("revision_type","Revision Type","VARCHAR",30,"Identification",req=True,**STATIC(("AMOUNT","Amount"),("VALIDITY","Validity"),("SCOPE","Scope"),("OTHER","Other"))),
    C("old_amount","Old Amount (Rs.)","NUMERIC",40,"Amounts",req=True,ro=True),
    C("revised_amount","Revised Amount (Rs.)","NUMERIC",50,"Amounts",req=True,show_list=True),
    C("old_validity","Old Validity","VARCHAR",60,"Validity"),
    C("revised_validity","Revised Validity","VARCHAR",70,"Validity"),
    C("reason","Reason","TEXT",80,"Justification",span=4),
    C("financial_impact","Financial Impact","TEXT",90,"Justification",span=4),
    C("document_upload","Document","VARCHAR",100,"Documents"),
   ]),
 dict(tc="sanction_cancellation", name="Sanction Cancellation", icon="🚫", tb="tb_sanction_cancellation",
   prefix="SCN", target="cancellation_number", txn=True, wf=True, cols=[
    C("cancellation_number","Cancellation Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("original_sanction_id","Original Sanction","INTEGER",20,"Identification",req=True,show_list=True,**FORM("sanction_order","sanction_order_number")),
    C("unutilized_amount","Unutilized Amount (Rs.)","NUMERIC",30,"Amounts",req=True,show_list=True),
    C("reason","Reason","TEXT",40,"Justification",req=True,span=4),
    C("recovery_required","Recovery Required","BOOLEAN",50,"Recovery"),
    C("voucher_payment_linkage","Voucher / Payment Linkage","TEXT",60,"Recovery",span=4),
    C("cancellation_date","Cancellation Date","DATE",70,"Recovery"),
    C("authority_approval","Authority Approval","VARCHAR",80,"Approval"),
    C("accounting_reversal_status","Accounting Reversal Status","VARCHAR",90,"Approval",**STATIC(("PENDING","Pending"),("REVERSED","Reversed"),("NOT_REQUIRED","Not Required"))),
   ]),
 dict(tc="sanction_release_schedule", name="Sanction Release Schedule", icon="📅", tb="tb_sanction_release_schedule",
   prefix="SRS", target="schedule_number", txn=True, wf=False, cols=[
    C("schedule_number","Schedule Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("sanction_order_id","Sanction Order","INTEGER",20,"Identification",req=True,show_list=True,**FORM("sanction_order","sanction_order_number")),
    C("tranche_number","Tranche Number","VARCHAR",30,"Tranche",req=True,show_list=True),
    C("tranche_amount","Tranche Amount (Rs.)","NUMERIC",40,"Tranche",req=True,show_list=True),
    C("release_condition","Release Condition","TEXT",50,"Tranche",span=4),
    C("due_date","Due Date","DATE",60,"Tranche"),
    C("utilization_certificate_required","Utilization Certificate Required","BOOLEAN",70,"Tranche"),
    C("linked_payment_request","Linked Payment Request","VARCHAR",80,"Tranche"),
   ]),
]

async def series_for(db, tc, prefix, target):
    if not prefix: return None
    ex = (await db.execute(text("SELECT id FROM doc_series WHERE form_code=:f"), {"f": tc})).scalar()
    if ex: return ex
    return (await db.execute(text("""
        INSERT INTO doc_series (form_code,prefix,separator,zero_padding,start_from,reset_period,fy_start_month,
            include_period_in_no,period_format,scope_level,target_column,series_name,is_active,is_locked)
        VALUES (:f,:p,'/',5,1,'FINANCIAL_YEAR',4,TRUE,'YY-YY','GLOBAL',:t,:n,TRUE,FALSE) RETURNING id
    """), {"f": tc, "p": prefix, "t": target, "n": f"{tc} series"})).scalar()

async def main():
    async with AsyncSessionLocal() as db:
        # order needs FY + office for the ledger COMMITMENT key (added to the form; ensure physical)
        for sql in ["ALTER TABLE tb_sanction_order ADD COLUMN IF NOT EXISTS financial_year_id INTEGER",
                    "ALTER TABLE tb_sanction_order ADD COLUMN IF NOT EXISTS office_id INTEGER"]:
            try:
                await db.execute(text(sql)); await db.commit()
            except Exception:
                await db.rollback()
        out = []
        for f in FORMS:
            tc = f["tc"]
            sid = await series_for(db, tc, f["prefix"], f["target"]); await db.commit()
            await db.execute(delete(CfgGenColumn).where(CfgGenColumn.table_code == tc))
            await db.execute(delete(CfgGenTable).where(CfgGenTable.table_code == tc)); await db.commit()
            db.add(CfgGenTable(table_code=tc, table_name=f["name"], display_name=f["name"], module_code="SANCTION",
                icon=f["icon"], form_type="SINGLE", source_type="TABLE", source_tables=[f["tb"]],
                doc_series_id=sid, number_prefix=f["prefix"],
                workflow_code=("SANCTION_STD" if f["wf"] else None),
                active_stages=("MAKER,CHECKER,APPROVER" if f["wf"] else None),
                is_transaction=f["txn"], is_generated=False, is_active=True, order_index=f["cols"][0]["order_index"]))
            await db.flush()
            for cd in f["cols"]:
                db.add(CfgGenColumn(table_code=tc, **cd))
            await db.commit()
            res = await generate_table(tc, db)
            out.append((tc, res.get("success"), res.get("errors") or res.get("error")))
        print("=== SANCTION FORMS ===")
        for tc, ok, err in out: print(f"  {tc}: success={ok} err={err}")

asyncio.run(main())
