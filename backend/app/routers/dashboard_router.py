"""
Dashboard — live stats from all generated form tables, plus engine-configured dashboards.
"""
from __future__ import annotations
import re
import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenTable, CfgDashboard, CfgDashboardWidget

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("")
async def get_dashboard(
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    # ── All generated tables ──────────────────────────────────────────────
    tbl_result = await db.execute(
        select(CfgGenTable)
        .where(
            CfgGenTable.is_generated == True,             # noqa: E712
            or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'),
        )
        .order_by(CfgGenTable.module_code, CfgGenTable.order_index)
    )
    tables = tbl_result.scalars().all()

    if not tables:
        return _empty()

    # ── Build UNION ALL for status + created_at counts ────────────────────
    today = datetime.date.today()

    parts = []
    for t in tables:
        db_table = f"form_{t.table_code}"
        parts.append(
            f"SELECT '{t.table_code}' AS table_code, "
            f"'{t.display_name}' AS display_name, "
            f"status, created_at, updated_at, id "
            f"FROM {db_table}"
        )
    union_sql = " UNION ALL ".join(parts)

    all_rows = await db.execute(text(f"SELECT * FROM ({union_sql}) t"))
    rows = all_rows.all()

    # ── Aggregate stats ───────────────────────────────────────────────────
    pending_total  = 0
    approved_today = 0
    records_today  = 0

    # pending_by_form: {table_code: {display_name, count}}
    pending_map = {}
    # all_by_form: {table_code: {display_name, total, by_status}}
    form_stats  = {}

    for row in rows:
        tc, disp, status, created_at, updated_at, rec_id = row

        # Normalise datetime (may be datetime or date)
        rec_date = created_at.date() if hasattr(created_at, 'date') else created_at
        upd_date = updated_at.date() if hasattr(updated_at, 'date') else updated_at

        if tc not in form_stats:
            form_stats[tc] = {"display_name": disp, "total": 0, "by_status": {}}
        form_stats[tc]["total"] += 1
        form_stats[tc]["by_status"][status] = form_stats[tc]["by_status"].get(status, 0) + 1

        if status == "SUBMITTED":
            pending_total += 1
            if tc not in pending_map:
                pending_map[tc] = {"table_code": tc, "display_name": disp, "count": 0}
            pending_map[tc]["count"] += 1

        if rec_date == today:
            records_today += 1
        if status == "APPROVED" and upd_date == today:
            approved_today += 1

    # ── Budget summary: allotted by status from form_budget_allocation ────
    budget_summary = []
    budget_tbl = next((t for t in tables if t.table_code == "budget_allocation"), None)
    if budget_tbl:
        try:
            ba_rows = await db.execute(text("""
                SELECT
                    bh.head_name,
                    SUM(ba.amount)  AS total_amount,
                    ba.status
                FROM form_budget_allocation ba
                JOIN budget_heads bh ON ba.budget_head_id = bh.id
                GROUP BY bh.head_name, ba.status
                ORDER BY bh.head_name
            """))
            head_map = {}
            for r in ba_rows.all():
                head, amt, status = r
                if head not in head_map:
                    head_map[head] = {"head_name": head, "allotted": 0.0, "approved": 0.0, "pending": 0.0}
                head_map[head]["allotted"] += float(amt or 0)
                if status == "APPROVED":
                    head_map[head]["approved"] += float(amt or 0)
                elif status in ("SUBMITTED", "DRAFT", "RETURNED"):
                    head_map[head]["pending"] += float(amt or 0)
            budget_summary = list(head_map.values())
        except Exception:
            pass

    # ── Recent records (last 10 updated) ─────────────────────────────────
    recent = []
    recent_sql = (
        "SELECT table_code, display_name, status, updated_at, id FROM ("
        + union_sql
        + ") t ORDER BY updated_at DESC LIMIT 10"
    )
    try:
        recent_rows = await db.execute(text(recent_sql))
        for r in recent_rows.all():
            tc, disp, status, updated_at, rec_id = r
            recent.append({
                "table_code":   tc,
                "display_name": disp,
                "record_id":    rec_id,
                "status":       status,
                "updated_at":   updated_at.isoformat() if hasattr(updated_at, 'isoformat') else str(updated_at),
            })
    except Exception:
        pass

    # ── Active financial year ─────────────────────────────────────────────
    active_fy = None
    try:
        fy_row = await db.execute(text(
            "SELECT year_code, year_name FROM financial_years WHERE is_current = true LIMIT 1"
        ))
        fy = fy_row.first()
        if fy:
            active_fy = {"year_code": fy[0], "year_name": fy[1]}
    except Exception:
        pass

    return {
        "stats": {
            "pending_approvals": pending_total,
            "records_today":     records_today,
            "approved_today":    approved_today,
            "total_forms":       len(tables),
        },
        "active_fy":      active_fy,
        "pending_by_form": sorted(pending_map.values(), key=lambda x: -x["count"]),
        "form_stats":     [
            {"table_code": k, **v}
            for k, v in sorted(form_stats.items(), key=lambda x: x[1]["total"], reverse=True)
        ],
        "budget_summary": budget_summary,
        "recent_records": recent,
    }


def _empty():
    return {
        "stats": {"pending_approvals": 0, "records_today": 0, "approved_today": 0, "total_forms": 0},
        "active_fy": None, "pending_by_form": [], "form_stats": [],
        "budget_summary": [], "recent_records": [],
    }


# ─── Dashboard Engine — configured dashboards for users ───────────────────────

_FORBIDDEN = re.compile(
    r'\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|GRANT|REVOKE|EXEC|EXECUTE|COPY)\b',
    re.IGNORECASE,
)


@router.get("/configured")
async def get_configured_dashboard(
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """Return the dashboard for this user, chosen by role.

    Precedence:
      1. A dashboard assigned to one of the user's roles (role-specific).
      2. A dashboard with no role assignment (global — everyone).
      3. Any active dashboard (last resort).
    Within each tier, is_default wins, then lowest id.
    """
    # user's role codes
    role_rows = await db.execute(text(
        "SELECT r.role_code FROM user_roles ur "
        "JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = :uid"
    ), {"uid": user.id})
    role_codes = [r[0] for r in role_rows.all()]

    dashboard = None
    # 1) role-specific
    if role_codes:
        row = await db.execute(text("""
            SELECT d.id, d.name, d.description
            FROM   cfg_dashboards d
            JOIN   cfg_dashboard_roles dr ON dr.dashboard_id = d.id
            WHERE  d.is_active = true AND dr.role_code = ANY(:codes)
            ORDER  BY d.is_default DESC, d.id
            LIMIT  1
        """), {"codes": role_codes})
        dashboard = row.first()
    # 2) global (no role assignment)
    if dashboard is None:
        row = await db.execute(text("""
            SELECT d.id, d.name, d.description
            FROM   cfg_dashboards d
            WHERE  d.is_active = true
              AND  NOT EXISTS (SELECT 1 FROM cfg_dashboard_roles dr WHERE dr.dashboard_id = d.id)
            ORDER  BY d.is_default DESC, d.id
            LIMIT  1
        """))
        dashboard = row.first()
    # 3) last resort — any active dashboard
    if dashboard is None:
        row = await db.execute(text("""
            SELECT d.id, d.name, d.description
            FROM   cfg_dashboards d
            WHERE  d.is_active = true
            ORDER  BY d.is_default DESC, d.id
            LIMIT  1
        """))
        dashboard = row.first()
    if dashboard is None:
        return None

    ws = await db.execute(
        select(CfgDashboardWidget)
        .where(CfgDashboardWidget.dashboard_id == dashboard.id)
        .order_by(CfgDashboardWidget.sort_order, CfgDashboardWidget.id)
    )
    widgets = ws.scalars().all()
    return {
        "id":          dashboard.id,
        "name":        dashboard.name,
        "description": dashboard.description,
        "widgets": [
            {
                "id":          w.id,
                "widget_key":  w.widget_key,
                "widget_type": w.widget_type,
                "title":       w.title,
                "sql_query":   w.sql_query,
                "config":      w.config or {},
                "grid_x":      w.grid_x,
                "grid_y":      w.grid_y,
                "grid_w":      w.grid_w,
                "grid_h":      w.grid_h,
            }
            for w in widgets
        ],
    }


class WidgetDataIn(BaseModel):
    widget_key: str
    sql_query: str


@router.post("/widget-data")
async def get_widget_data(
    body: WidgetDataIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """Execute a widget's SQL and return data for the user-facing dashboard view."""
    if _FORBIDDEN.search(body.sql_query):
        raise HTTPException(400, "Invalid query")
    stripped = body.sql_query.strip().upper()
    if not stripped.startswith("SELECT") and not stripped.startswith("WITH"):
        raise HTTPException(400, "Only SELECT queries allowed")
    clean = body.sql_query.strip().rstrip(";")
    if not re.search(r'\bLIMIT\b', clean, re.IGNORECASE):
        clean = f"{clean}\nLIMIT 1000"
    try:
        result = await db.execute(text(clean))
        columns = list(result.keys())
        rows    = [dict(zip(columns, row)) for row in result.all()]
        for row in rows:
            for k, v in row.items():
                if hasattr(v, "isoformat"):
                    row[k] = v.isoformat()
                elif v is not None and not isinstance(v, (str, int, float, bool)):
                    row[k] = str(v)
        return {"columns": columns, "rows": rows}
    except Exception as e:
        raise HTTPException(400, f"Query error: {str(e)[:300]}")
