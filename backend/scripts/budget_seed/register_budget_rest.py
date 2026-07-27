import asyncio
from sqlalchemy import text, delete
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenTable, CfgGenColumn
from app.generator.engine import generate_table

FYR   = dict(ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name")
HEAD  = dict(ref_type="MASTER", ref_target="master_account_heads", ref_display="code,name")   # labeled Budget Head
OFF   = dict(ref_type="MASTER", ref_target="offices", ref_display="office_code,office_name")
DEPT  = dict(ref_type="MASTER", ref_target="departments", ref_display="dept_code,dept_name")
FUND  = dict(ref_type="MASTER", ref_target="master_fund_sources", ref_display="code,name")
TCODE = dict(ref_type="MASTER", ref_target="t_code", ref_display="trans_type_code,trans_type_name")
OVRT  = dict(ref_type="MASTER", ref_target="master_override_types", ref_display="code,name")
def STATIC(*vl): return dict(ref_type="STATIC", static_options=[{"value":v,"label":l} for v,l in vl])

MODULES = STATIC(("BUDGET","Budget"),("SANCTION","Sanction"),("BILL","Bill"),("PAYMENT","Payment"),("PROCUREMENT","Procurement"),("WORKS","Works"))

def C(code,label,dtype,order,section,req=False,ro=False,show_list=False,lfilter=False,span=2,**ref):
    return dict(column_code=code,column_label=label,data_type=dtype,order_index=order,section_name=section,
                is_required=req,is_readonly=ro,show_in_list=show_list,is_list_filter=lfilter,col_span=span,
                ref_type=ref.get("ref_type"),ref_target=ref.get("ref_target"),
                ref_display_fields=ref.get("ref_display"),static_options=ref.get("static_options"))

FORMS = [
 dict(tc="budget_allocation", name="Budget Allocation", icon="💰", tb="tb_budget_allocations",
   prefix="AL", target="allocation_number", txn=True, wf=True, cols=[
    C("allocation_number","Allocation Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("financial_year_id","Financial Year","INTEGER",20,"Identification",req=True,show_list=True,**FYR),
    C("source_authority","Source Authority","VARCHAR",30,"Identification",**FUND),
    C("receiving_department_id","Receiving Department","INTEGER",40,"Identification",**DEPT),
    C("account_head_id","Budget Head","INTEGER",50,"Allocation Details",req=True,show_list=True,lfilter=True,**HEAD),
    C("total_allocation","Total Allocation (Rs.)","NUMERIC",60,"Allocation Details",req=True,show_list=True),
    C("allocation_date","Allocation Date","DATE",70,"Allocation Details"),
    C("release_tranche","Release Tranche","VARCHAR",80,"Allocation Details",**STATIC(("FIRST","First"),("SECOND","Second"),("THIRD","Third"),("SPECIAL","Special"))),
    C("conditions","Conditions","TEXT",90,"Conditions",span=4),
    C("utilization_rule","Utilization Rule","TEXT",100,"Conditions",span=4),
    C("freeze_flag","Freeze on Approval","BOOLEAN",110,"Conditions"),
    C("document_reference","Document Reference","VARCHAR",120,"Conditions"),
   ]),
 dict(tc="budget_distribution", name="Budget Distribution", icon="📦", tb="tb_budget_distributions",
   prefix="DS", target="distribution_number", txn=True, wf=True, cols=[
    C("distribution_number","Distribution Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("parent_allocation_id","Parent Allocation","INTEGER",20,"Identification",req=True,show_list=True,ref_type="FORM",ref_target="budget_allocation",ref_display="allocation_number"),
    C("receiving_office_id","Receiving Office","INTEGER",30,"Identification",req=True,show_list=True,**OFF),
    C("amount_distributed","Amount Distributed (Rs.)","NUMERIC",40,"Distribution Details",req=True,show_list=True),
    C("distribution_percentage","Distribution %","NUMERIC",50,"Distribution Details"),
    C("purpose","Purpose","TEXT",60,"Distribution Details",span=4),
    C("valid_from","Valid From","DATE",70,"Distribution Details"),
    C("valid_to","Valid To","DATE",80,"Distribution Details"),
    C("budget_control_level","Budget Control Level","VARCHAR",90,"Distribution Details",**STATIC(("HEAD","Head"),("OFFICE","Office"),("SCHEME","Scheme"))),
    C("remarks","Remarks","TEXT",100,"Distribution Details",span=4),
   ]),
 dict(tc="budget_reappropriation", name="Budget Re-appropriation", icon="🔄", tb="tb_budget_reappropriations",
   prefix="RA", target="proposal_number", txn=True, wf=True, cols=[
    C("proposal_number","Proposal Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("financial_year_id","Financial Year","INTEGER",20,"Identification",req=True,show_list=True,**FYR),
    C("from_account_head_id","From Budget Head","INTEGER",30,"Transfer From",req=True,show_list=True,**HEAD),
    C("from_office_id","From Office","INTEGER",40,"Transfer From",req=True,**OFF),
    C("to_account_head_id","To Budget Head","INTEGER",50,"Transfer To",req=True,show_list=True,**HEAD),
    C("to_office_id","To Office","INTEGER",60,"Transfer To",req=True,**OFF),
    C("available_balance","Available Balance (Rs.)","NUMERIC",70,"Amounts",ro=True),
    C("amount_proposed","Amount Proposed (Rs.)","NUMERIC",80,"Amounts",req=True,show_list=True),
    C("reason","Reason","TEXT",90,"Justification",span=4),
    C("rule_reference","Rule Reference","VARCHAR",100,"Justification"),
    C("impact_note","Impact Note","TEXT",110,"Justification",span=4),
   ]),
 dict(tc="budget_surrender", name="Budget Surrender", icon="↩️", tb="tb_budget_surrenders",
   prefix="SR", target="surrender_number", txn=True, wf=True, cols=[
    C("surrender_number","Surrender Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("financial_year_id","Financial Year","INTEGER",20,"Identification",req=True,show_list=True,**FYR),
    C("account_head_id","Budget Head","INTEGER",30,"Identification",req=True,show_list=True,**HEAD),
    C("office_id","Office","INTEGER",40,"Identification",req=True,**OFF),
    C("available_balance","Available Balance (Rs.)","NUMERIC",50,"Amounts",ro=True),
    C("amount_surrendered","Amount Surrendered (Rs.)","NUMERIC",60,"Amounts",req=True,show_list=True),
    C("surrender_date","Surrender Date","DATE",70,"Amounts"),
    C("reason","Reason","TEXT",80,"Justification",span=4),
    C("supporting_note","Supporting Note","TEXT",90,"Justification",span=4),
   ]),
 dict(tc="budget_supplementary", name="Supplementary Budget Proposal", icon="➕", tb="tb_budget_supplementary_requests",
   prefix="SP", target="proposal_number", txn=True, wf=True, cols=[
    C("proposal_number","Proposal Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("financial_year_id","Financial Year","INTEGER",20,"Identification",req=True,show_list=True,**FYR),
    C("account_head_id","Budget Head","INTEGER",30,"Identification",req=True,show_list=True,**HEAD),
    C("department_id","Department","INTEGER",40,"Identification",req=True,**DEPT),
    C("existing_provision","Existing Provision (Rs.)","NUMERIC",50,"Amounts",req=True),
    C("additional_requirement","Additional Requirement (Rs.)","NUMERIC",60,"Amounts",req=True,show_list=True),
    C("urgency_category","Urgency Category","VARCHAR",70,"Amounts",**STATIC(("NORMAL","Normal"),("URGENT","Urgent"),("EMERGENCY","Emergency"))),
    C("justification","Justification","TEXT",80,"Justification",span=4),
    C("expected_utilization","Expected Utilization (Rs.)","NUMERIC",90,"Justification"),
    C("supporting_doc_ref","Supporting Document Ref","VARCHAR",100,"Justification"),
   ]),
 dict(tc="budget_control_rule", name="Budget Control Rule", icon="🛡️", tb="tb_budget_control_rules",
   prefix=None, target=None, txn=False, wf=False, cols=[
    C("rule_code","Rule Code","VARCHAR",10,"Rule",req=True,show_list=True),
    C("rule_name","Rule Name","VARCHAR",20,"Rule",req=True,show_list=True,span=4),
    C("applicable_module","Applicable Module","VARCHAR",30,"Scope",req=True,show_list=True,**MODULES),
    C("account_head_scope_id","Budget Head Scope","INTEGER",40,"Scope",**HEAD),
    C("office_scope_id","Office Scope","INTEGER",50,"Scope",**OFF),
    C("transaction_type","Transaction Type (T-Code)","INTEGER",60,"Scope",**TCODE),
    C("control_type","Control Type","VARCHAR",70,"Thresholds",**STATIC(("PERCENTAGE","Percentage"),("ABSOLUTE","Absolute"))),
    C("warning_threshold_pct","Warning Threshold %","NUMERIC",80,"Thresholds"),
    C("hard_stop_threshold_pct","Hard Stop Threshold %","NUMERIC",90,"Thresholds"),
    C("effective_date","Effective Date","DATE",100,"Validity"),
    C("expiry_date","Expiry Date","DATE",110,"Validity"),
    C("override_role","Override Role","VARCHAR",120,"Validity"),
   ]),
 dict(tc="budget_freeze", name="Budget Freeze / Period Close", icon="🧊", tb="tb_budget_freeze_periods",
   prefix="FZ", target="freeze_request_number", txn=True, wf=False, cols=[
    C("freeze_request_number","Freeze Request Number","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("financial_year_id","Financial Year","INTEGER",20,"Identification",req=True,show_list=True,**FYR),
    C("period_label","Period","VARCHAR",30,"Identification",req=True),
    C("period_start","Period Start","DATE",40,"Identification"),
    C("period_end","Period End","DATE",50,"Identification"),
    C("module_scope","Module","VARCHAR",60,"Scope",req=True,show_list=True,**MODULES),
    C("office_scope_id","Office Scope","INTEGER",70,"Scope",**OFF),
    C("freeze_type","Freeze Type","VARCHAR",80,"Scope",**STATIC(("SOFT","Soft (warn)"),("HARD","Hard (block)"),("FULL_CLOSE","Full Close"))),
    C("freeze_reason","Freeze Reason","TEXT",90,"Details",span=4),
    C("allowed_exceptions","Allowed Exceptions","TEXT",100,"Details",span=4),
    C("unfreeze_rule","Unfreeze Rule","TEXT",110,"Details",span=4),
   ]),
 dict(tc="budget_override", name="Budget Control Override Request", icon="⚠️", tb="tb_budget_override_requests",
   prefix="OVR", target="override_request_number", txn=True, wf=False, cols=[
    C("override_request_number","Override Request ID","VARCHAR",10,"Identification",ro=True,show_list=True),
    C("blocked_form_code","Blocked Form","VARCHAR",20,"Blocked Transaction",show_list=True),
    C("transaction_reference","Transaction Reference","VARCHAR",30,"Blocked Transaction"),
    C("financial_year_id","Financial Year","INTEGER",40,"Blocked Transaction",**FYR),
    C("account_head_id","Budget Head","INTEGER",50,"Blocked Transaction",show_list=True,**HEAD),
    C("office_id","Office","INTEGER",60,"Blocked Transaction",**OFF),
    C("shortfall_amount","Shortfall Amount (Rs.)","NUMERIC",70,"Override",ro=True,show_list=True),
    C("override_type_id","Override Type","INTEGER",80,"Override",req=True,**OVRT),
    C("justification","Justification","TEXT",90,"Override",req=True,span=4),
    C("expiry_date","Expiry Date","DATE",100,"Override"),
   ]),
]

async def series_for(db, tc, prefix, target):
    if not prefix: return None
    ex=(await db.execute(text("SELECT id FROM doc_series WHERE form_code=:f"),{"f":tc})).scalar()
    if ex: return ex
    return (await db.execute(text("""
        INSERT INTO doc_series (form_code,prefix,separator,zero_padding,start_from,reset_period,fy_start_month,
            include_period_in_no,period_format,scope_level,target_column,series_name,is_active,is_locked)
        VALUES (:f,:p,'/',5,1,'FINANCIAL_YEAR',4,TRUE,'YY-YY','GLOBAL',:t,:n,TRUE,FALSE) RETURNING id
    """),{"f":tc,"p":prefix,"t":target,"n":f"{tc} series"})).scalar()

async def main():
    async with AsyncSessionLocal() as db:
        out=[]
        for f in FORMS:
            tc=f["tc"]
            sid=await series_for(db, tc, f["prefix"], f["target"]); await db.commit()
            await db.execute(delete(CfgGenColumn).where(CfgGenColumn.table_code==tc))
            await db.execute(delete(CfgGenTable).where(CfgGenTable.table_code==tc)); await db.commit()
            tbl=CfgGenTable(table_code=tc, table_name=f["name"], display_name=f["name"], module_code="BUDGET",
                icon=f["icon"], form_type="SINGLE", source_type="TABLE", source_tables=[f["tb"]],
                doc_series_id=sid, number_prefix=f["prefix"],
                workflow_code=("BUDGET_STD" if f["wf"] else None),
                active_stages=("MAKER,CHECKER,APPROVER" if f["wf"] else None),
                is_transaction=f["txn"], is_generated=False, is_active=True, order_index=f["cols"][0]["order_index"])
            db.add(tbl); await db.flush()
            for cd in f["cols"]:
                db.add(CfgGenColumn(table_code=tc, show_in_form=True, **cd))
            await db.commit()
            res=await generate_table(tc, db)
            out.append((tc, res.get("success"), res.get("errors") or res.get("error")))
        print("=== REGISTER REST ===")
        for tc,ok,err in out: print(f"  {tc}: success={ok} err={err}")

asyncio.run(main())
