import asyncio, json
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

SNAP = "tb_budget_balance_snapshots"
def stat(sql, color, icon, prefix="₹ ", suffix=""):
    return sql, {"color": color, "icon": icon, "value_key": "v", "prefix": prefix, "suffix": suffix}

WIDGETS = [
    ("alloc",  "Allocated Budget",   *stat(f"SELECT COALESCE(SUM(total_allocation),0) v FROM {SNAP}", "indigo","TrendingUp")),
    ("util",   "Utilized (Comm+Exp)",*stat(f"SELECT COALESCE(SUM(committed_amount+expenditure_amount),0) v FROM {SNAP}","amber","Activity")),
    ("avail",  "Available Balance",  *stat(f"SELECT COALESCE(SUM(available_balance),0) v FROM {SNAP}","green","Wallet")),
    ("resv",   "Reserved",           *stat(f"SELECT COALESCE(SUM(reserved_amount),0) v FROM {SNAP}","cyan","Lock")),
    ("supp",   "Supplementary",      *stat(f"SELECT COALESCE(SUM(supplementary_addition),0) v FROM {SNAP}","purple","PlusCircle")),
    ("surr",   "Surrendered",        *stat(f"SELECT COALESCE(SUM(surrendered_amount),0) v FROM {SNAP}","rose","MinusCircle")),
    ("reapp",  "Re-approp. Pending", *stat("SELECT COUNT(*) v FROM tb_budget_reappropriations WHERE approval_status IS DISTINCT FROM 'APPROVED'","orange","Repeat","","")),
    ("frozen", "Frozen Heads",       *stat("SELECT COUNT(*) v FROM tb_budget_freeze_periods WHERE is_active","slate","Snowflake","","")),
]
TABLE_WIDGET = ("headbal","Head-wise Balance","data_table",
    f"""SELECT h.code AS "Budget Head", h.name AS "Name",
           SUM(s.total_allocation) AS "Allocated", SUM(s.committed_amount+s.expenditure_amount) AS "Utilized",
           SUM(s.available_balance) AS "Available"
        FROM {SNAP} s JOIN master_account_heads h ON h.id=s.account_head_id
        GROUP BY h.code,h.name ORDER BY h.code""", {})

REPORTS = [
 ("BGT_R01","Budget Estimate Register","SELECT e.estimate_number,fy.year_code,d.dept_name,o.office_name,h.code head,e.proposed_estimate FROM tb_budget_estimates e LEFT JOIN financial_years fy ON fy.id=e.financial_year_id LEFT JOIN departments d ON d.id=e.department_id LEFT JOIN offices o ON o.id=e.office_id LEFT JOIN master_account_heads h ON h.id=e.account_head_id WHERE e.parent_id IS NOT NULL ORDER BY e.id"),
 ("BGT_R02","Budget Allocation Register","SELECT a.allocation_number,fy.year_code,h.code head,a.total_allocation,a.allocation_date FROM tb_budget_allocations a LEFT JOIN financial_years fy ON fy.id=a.financial_year_id LEFT JOIN master_account_heads h ON h.id=a.account_head_id ORDER BY a.id"),
 ("BGT_R03","Budget Distribution Statement","SELECT d.distribution_number,a.allocation_number parent,o.office_name receiving_office,d.amount_distributed FROM tb_budget_distributions d LEFT JOIN tb_budget_allocations a ON a.id=d.parent_allocation_id LEFT JOIN offices o ON o.id=d.receiving_office_id ORDER BY d.id"),
 ("BGT_R04","Budget Utilization Report","SELECT h.code head,SUM(s.total_allocation) allocated,SUM(s.committed_amount+s.expenditure_amount) utilized,SUM(s.available_balance) available FROM tb_budget_balance_snapshots s JOIN master_account_heads h ON h.id=s.account_head_id GROUP BY h.code ORDER BY h.code"),
 ("BGT_R05","Head-wise Balance Report","SELECT h.code head,h.name,SUM(s.total_allocation) allocated,SUM(s.reserved_amount) reserved,SUM(s.available_balance) available FROM tb_budget_balance_snapshots s JOIN master_account_heads h ON h.id=s.account_head_id GROUP BY h.code,h.name ORDER BY h.code"),
 ("BGT_R06","Office-wise Availability","SELECT o.office_name,SUM(s.total_allocation) allocated,SUM(s.available_balance) available FROM tb_budget_balance_snapshots s LEFT JOIN offices o ON o.id=s.office_id GROUP BY o.office_name ORDER BY o.office_name"),
 ("BGT_R07","Re-appropriation Register","SELECT proposal_number,fy.year_code,amount_proposed,approval_status FROM tb_budget_reappropriations r LEFT JOIN financial_years fy ON fy.id=r.financial_year_id ORDER BY r.id"),
 ("BGT_R08","Surrender Register","SELECT surrender_number,fy.year_code,amount_surrendered,surrender_date FROM tb_budget_surrenders s LEFT JOIN financial_years fy ON fy.id=s.financial_year_id ORDER BY s.id"),
 ("BGT_R09","Supplementary Register","SELECT proposal_number,fy.year_code,additional_requirement,urgency_category FROM tb_budget_supplementary_requests s LEFT JOIN financial_years fy ON fy.id=s.financial_year_id ORDER BY s.id"),
 ("BGT_R10","Budget Freeze / Period-Close Report","SELECT freeze_request_number,fy.year_code,period_label,freeze_type,module_scope FROM tb_budget_freeze_periods f LEFT JOIN financial_years fy ON fy.id=f.financial_year_id ORDER BY f.id"),
]
ROLES = ["role_BUDGET_OFFICER","role_TREASURY_ADMIN","role_SUPER_ADMIN"]

async def main():
    async with AsyncSessionLocal() as db:
        # Dashboard
        await db.execute(text("DELETE FROM cfg_dashboard_widgets WHERE dashboard_id IN (SELECT id FROM cfg_dashboards WHERE name='Budget Control Dashboard')"))
        await db.execute(text("DELETE FROM cfg_dashboard_roles WHERE dashboard_id IN (SELECT id FROM cfg_dashboards WHERE name='Budget Control Dashboard')"))
        await db.execute(text("DELETE FROM cfg_dashboards WHERE name='Budget Control Dashboard'"))
        did=(await db.execute(text("INSERT INTO cfg_dashboards (name,description,is_default,is_active) VALUES ('Budget Control Dashboard','Allocation, utilization, availability, freezes & threshold breaches (spec §11)',FALSE,TRUE) RETURNING id"))).scalar()
        gx=0; gy=0
        for i,(key,title,wtype,sql,cfg) in enumerate([(*w,) for w in [(k,t,'stat_card',s,c) for (k,t,s,c) in WIDGETS]] + [TABLE_WIDGET]):
            if wtype=='stat_card':
                await db.execute(text("""INSERT INTO cfg_dashboard_widgets (dashboard_id,widget_key,widget_type,title,sql_query,config,grid_x,grid_y,grid_w,grid_h,sort_order)
                    VALUES (:d,:k,:wt,:t,:q,CAST(:c AS JSONB),:x,:y,3,2,:o)"""),
                    {"d":did,"k":key,"wt":wtype,"t":title,"q":sql,"c":json.dumps(cfg),"x":gx,"y":gy,"o":i})
                gx+=3
                if gx>=12: gx=0; gy+=2
            else:
                await db.execute(text("""INSERT INTO cfg_dashboard_widgets (dashboard_id,widget_key,widget_type,title,sql_query,config,grid_x,grid_y,grid_w,grid_h,sort_order)
                    VALUES (:d,:k,:wt,:t,:q,CAST(:c AS JSONB),0,:y,12,4,:o)"""),
                    {"d":did,"k":key,"wt":wtype,"t":title,"q":sql,"c":json.dumps(cfg),"y":gy+2,"o":i})
        for r in ROLES:
            await db.execute(text("INSERT INTO cfg_dashboard_roles (dashboard_id,role_code) VALUES (:d,:r)"),{"d":did,"r":r})
        await db.commit()

        # Reports
        for code,name,sql in REPORTS:
            await db.execute(text("DELETE FROM cfg_reports WHERE report_code=:c"),{"c":code})
            await db.execute(text("""INSERT INTO cfg_reports (report_code,report_name,description,query_type,sql_query,parameters,module_code,allowed_roles,chart_type,is_dashboard,export_allowed,is_active)
                VALUES (:c,:n,:d,'SQL',:q,CAST(:p AS JSONB),'BUDGET',CAST(:r AS JSONB),'TABLE',FALSE,TRUE,TRUE)"""),
                {"c":code,"n":name,"d":f"{name} (spec §12)","q":sql,
                 "p":json.dumps([{"code":"fy","label":"Financial Year"},{"code":"office","label":"Office"}]),
                 "r":json.dumps(ROLES)})
        await db.commit()

        w=(await db.execute(text("SELECT count(*) FROM cfg_dashboard_widgets WHERE dashboard_id=:d"),{"d":did})).scalar()
        rc=(await db.execute(text("SELECT count(*) FROM cfg_reports WHERE module_code='BUDGET'"))).scalar()
        print(f"Dashboard id={did} widgets={w}; reports={rc}")
        # smoke-test each report SQL executes
        bad=[]
        for code,name,sql in REPORTS:
            try:
                await db.execute(text(sql));
            except Exception as e:
                bad.append((code,str(e)[:60]))
        print("report SQL errors:", bad or "none")
        # smoke-test widget SQLs
        badw=[]
        for (k,t,s,c) in WIDGETS:
            try: await db.execute(text(s))
            except Exception as e: badw.append((k,str(e)[:50]))
        try: await db.execute(text(TABLE_WIDGET[3]))
        except Exception as e: badw.append((TABLE_WIDGET[0],str(e)[:50]))
        print("widget SQL errors:", badw or "none")

asyncio.run(main())
