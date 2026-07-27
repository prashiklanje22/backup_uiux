"""Bill Phase 1 — register + generate the Bill (HEAD_LINES multi-child) form.
- bill_line / bill_line_deduction / bill_document registered as child forms (TABLE source).
- bill registered as HEAD_LINES with child_collections = lines(+deductions sub) + documents(tab).
- Dropdowns use CODE_MASTER groups (31-38); Sanction Reference is a FORM ref that auto-fills
  account head / FY / office. Then generate_table('bill') emits everything (incl. child routers)."""
import asyncio
from sqlalchemy import text, delete
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenColumn, CfgGenTable
from app.generator.engine import generate_table

# ── ref helpers ────────────────────────────────────────────────────────────
def MASTER(t, disp): return dict(ref_type="MASTER", ref_target=t, ref_display=disp)
def CODE(gid):       return dict(ref_type="CODE_MASTER", ref_target=str(gid))
def FORM(tc, label): return dict(ref_type="FORM", ref_target=tc, ref_filter="APPROVED", ref_config={"label_key": label})
HEADM = MASTER("master_account_heads", "code,name")
ITEM  = MASTER("master_item_master", "code,name")
UOM   = MASTER("master_uom", "code,name")

def C(code, label, dtype, order, section="Details", req=False, ro=False, show_list=False, form=True,
      span=2, snippet=None, default=None, **ref):
    return dict(column_code=code, column_label=label, data_type=dtype, order_index=order, section_name=section,
                is_required=req, is_readonly=ro, show_in_list=show_list, show_in_form=form, col_span=span,
                code_snippet=snippet, default_value=default,
                ref_type=ref.get("ref_type"), ref_target=ref.get("ref_target"),
                ref_display_fields=ref.get("ref_display"), static_options=ref.get("static_options"),
                ref_filter=ref.get("ref_filter"), ref_config=ref.get("ref_config"))

TAXABLE_SNIPPET = "return Number((Number(row.qty||0)*Number(row.rate||0)).toFixed(2))"
NET_SNIPPET     = "return Number((Number(row.taxable_amount||0)-Number(row.deduction_total||0)).toFixed(2))"

# ── HEAD: bill ───────────────────────────────────────────────────────────────
BILL_COLS = [
    C("bill_number","Bill Number","VARCHAR",10,"Bill Registration",ro=True,show_list=True),
    C("bill_type_id","Bill Type","INTEGER",20,"Bill Registration",req=True,show_list=True,**CODE(31)),
    C("claimant_type_id","Claimant Type","INTEGER",30,"Bill Registration",req=True,**CODE(32)),
    C("claimant_reference","Claimant / Vendor / Employee ID","VARCHAR",40,"Bill Registration",req=True),
    C("invoice_number","Invoice / Reference Number","VARCHAR",50,"Bill Registration",req=True),
    C("invoice_date","Invoice Date","DATE",60,"Bill Registration",req=True),
    C("sanction_order_id","Sanction Order","INTEGER",70,"Bill Registration",span=4,**FORM("sanction_order","sanction_order_number")),
    C("account_head_id","Account Head","INTEGER",80,"Bill Registration",req=True,**HEADM),
    C("financial_year_id","Financial Year","INTEGER",90,"Bill Registration",req=True,**MASTER("financial_years","year_code,year_name")),
    C("office_id","Office","INTEGER",100,"Bill Registration",req=True,**MASTER("offices","office_code,office_name")),
    C("department_id","Department","INTEGER",110,"Bill Registration",req=True,**MASTER("departments","dept_code,dept_name")),
    C("budget_availability","Budget Availability (Rs.)","NUMERIC",120,"Bill Registration",ro=True),
    C("due_date","Due Date","DATE",130,"Bill Registration",req=True),
    C("narration","Narration","TEXT",140,"Bill Registration",span=4),
    C("gross_amount","Gross Amount (Rs.)","NUMERIC",150,"Bill Registration",ro=True),
    C("deduction_total","Total Deductions (Rs.)","NUMERIC",160,"Bill Registration",ro=True),
    C("net_amount","Net Amount (Rs.)","NUMERIC",170,"Bill Registration",ro=True),
]

# ── LINES: bill_line ──────────────────────────────────────────────────────────
LINE_COLS = [
    C("head_id","Head","INTEGER",5,form=False),
    C("line_no","Sl No","INTEGER",10,ro=True,show_list=True,span=1,default="1"),
    C("item_id","Item / Service","INTEGER",20,req=True,show_list=True,span=2,**ITEM),
    C("item_description","Item Description","VARCHAR",30,span=4),
    C("qty","Qty","NUMERIC",40,req=True,show_list=True,span=1),
    C("uom_id","Unit","INTEGER",50,span=1,**UOM),
    C("rate","Rate","NUMERIC",60,req=True,show_list=True,span=1),
    C("taxable_amount","Taxable Amount","NUMERIC",70,ro=True,show_list=True,span=1,snippet=TAXABLE_SNIPPET),
    C("deduction_total","Deduction Total","NUMERIC",80,ro=True,span=1),
    C("net_payable","Net Payable","NUMERIC",90,ro=True,show_list=True,span=1,snippet=NET_SNIPPET),
]

# ── SUB: bill_line_deduction ───────────────────────────────────────────────────
DED_COLS = [
    C("head_id","Head","INTEGER",5,form=False),
    C("deduction_type_id","Deduction Type","INTEGER",10,req=True,span=1,**CODE(34)),
    C("basis","Basis","INTEGER",20,span=1,**CODE(35)),
    C("percentage","%","NUMERIC",30,span=1),
    C("amount","Amount","NUMERIC",40,span=1),
    C("recipient_account_head_id","Recipient Account Head","INTEGER",50,span=1,**HEADM),
    C("tax_id","Tax ID (if applicable)","VARCHAR",60,span=1),
    C("mode","Auto/Manual","INTEGER",70,span=1,**CODE(36)),
    C("remittance_due_date","Remittance Due","DATE",80,span=1),
]

# ── CHILD (tab): bill_document ─────────────────────────────────────────────────
DOC_COLS = [
    C("head_id","Head","INTEGER",5,form=False),
    C("document_type_id","Document Type","INTEGER",10,req=True,show_list=True,span=1,**CODE(33)),
    C("document_number","Document Number","VARCHAR",20,show_list=True,span=1),
    C("issue_date","Issue Date","DATE",30,span=1),
    C("issuing_party","Issuing Party","VARCHAR",40,span=1),
    C("file_name","File","VARCHAR",50,span=1),
    C("sign_status","Signature Status","INTEGER",60,span=1,**CODE(37)),
    C("verify_status","Verification Status","INTEGER",70,span=1,**CODE(38)),
    C("reviewer_remarks","Reviewer Remarks","TEXT",80,span=1),
]

CHILD_COLLECTIONS = [
    {"code": "lines", "table": "bill_line", "link_column": "head_id", "render": "inline_grid",
     "label": "Bill Line Items", "add_label": "+ Add Line Item",
     "sub_tables": [{"code": "deductions", "table": "bill_line_deduction", "link_column": "head_id",
                     "render": "modal_subgrid", "label": "Deduction & Tax", "add_label": "+ Add Deduction / Tax Row"}]},
    {"code": "documents", "table": "bill_document", "link_column": "head_id", "render": "tab",
     "label": "Supporting Documents", "add_label": "+ Add Supporting Document", "is_document_collection": True},
]

CHILDREN = [
    ("bill_line",           "Bill Line",           "tb_bill_line",           LINE_COLS),
    ("bill_line_deduction", "Bill Line Deduction", "tb_bill_line_deduction", DED_COLS),
    ("bill_document",       "Bill Document",       "tb_bill_document",       DOC_COLS),
]

async def series_for(db, tc, prefix, target):
    ex = (await db.execute(text("SELECT id FROM doc_series WHERE form_code=:f"), {"f": tc})).scalar()
    if ex: return ex
    return (await db.execute(text("""
        INSERT INTO doc_series (form_code,prefix,separator,zero_padding,start_from,reset_period,fy_start_month,
            include_period_in_no,period_format,scope_level,target_column,series_name,is_active,is_locked)
        VALUES (:f,:p,'-',5,1,'FINANCIAL_YEAR',4,TRUE,'YYYY','GLOBAL',:t,:n,TRUE,FALSE) RETURNING id
    """), {"f": tc, "p": prefix, "t": target, "n": f"{tc} series"})).scalar()

async def register(db, tc, name, tb, cols, *, form_type, module="BILL", backend_only=False,
                   child_collections=None, doc_series_id=None, prefix=None, workflow=None, txn=False, icon=None):
    await db.execute(delete(CfgGenColumn).where(CfgGenColumn.table_code == tc))
    await db.execute(delete(CfgGenTable).where(CfgGenTable.table_code == tc)); await db.commit()
    db.add(CfgGenTable(table_code=tc, table_name=name, display_name=name, module_code=module, icon=icon,
        form_type=form_type, source_type="TABLE", source_tables=[tb], is_backend_only=backend_only,
        child_collections=child_collections, doc_series_id=doc_series_id, number_prefix=prefix,
        workflow_code=workflow, active_stages=("MAKER,CHECKER,APPROVER" if workflow else None),
        is_transaction=txn, is_generated=False, is_active=True, order_index=cols[0]["order_index"]))
    await db.flush()
    for cd in cols:
        db.add(CfgGenColumn(table_code=tc, **cd))
    await db.commit()

async def main():
    async with AsyncSessionLocal() as db:
        # 1. children first (so the head's child_collections resolve + routers generate)
        for tc, name, tb, cols in CHILDREN:
            await register(db, tc, name, tb, cols, form_type="LINES", backend_only=True)
        # 2. head
        sid = await series_for(db, "bill", "B", "bill_number"); await db.commit()
        await register(db, "bill", "Bill Registration", "tb_bill", BILL_COLS, form_type="HEAD_LINES",
                       child_collections=CHILD_COLLECTIONS, doc_series_id=sid, prefix="B",
                       workflow="BILL_STD", txn=True, icon="🧾")
        # 3. generate the head (also generates every child + sub-table router)
        res = await generate_table("bill", db)
        print("=== BILL PHASE 1 ===")
        print("generate bill:", "OK" if res.get("success") else "FAIL", res.get("error") or res.get("errors") or "")
        forms = (await db.execute(text("SELECT table_code,form_type,child_collections IS NOT NULL AS cc FROM cfg_gen_tables WHERE module_code='BILL' ORDER BY table_code"))).fetchall()
        for f in forms: print(f"  {f[0]} [{f[1]}] child_collections={f[2]}")

asyncio.run(main())
