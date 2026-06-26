"""
Dashboard Engine Admin — CRUD for dashboards and widgets, plus SQL preview.
Security: SELECT-only SQL; superuser only for all mutations.
"""
from __future__ import annotations
import re
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgDashboard, CfgDashboardWidget

router = APIRouter(prefix="/admin/dashboards", tags=["Dashboard Engine"])

FORBIDDEN_KW = re.compile(
    r'\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|GRANT|REVOKE|EXEC|EXECUTE|COPY|pg_read_file)\b',
    re.IGNORECASE,
)


def _validate_sql(sql: str):
    if FORBIDDEN_KW.search(sql):
        raise HTTPException(400, "Only SELECT queries are allowed")
    stripped = sql.strip().upper()
    if not stripped.startswith("SELECT") and not stripped.startswith("WITH"):
        raise HTTPException(400, "Query must start with SELECT or WITH")


def _serialize_rows(result) -> dict:
    columns = list(result.keys())
    rows = [dict(zip(columns, row)) for row in result.all()]
    for row in rows:
        for k, v in row.items():
            if hasattr(v, "isoformat"):
                row[k] = v.isoformat()
            elif v is not None and not isinstance(v, (str, int, float, bool)):
                row[k] = str(v)
    return {"columns": columns, "rows": rows}


# ─── Pydantic schemas ─────────────────────────────────────────────────────────

class DashboardCreate(BaseModel):
    name: str
    description: Optional[str] = None
    is_default: bool = True
    is_active: bool = True


class DashboardUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    is_default: Optional[bool] = None
    is_active: Optional[bool] = None


class WidgetIn(BaseModel):
    widget_key: str
    widget_type: str   # stat_card|bar_chart|line_chart|area_chart|pie_chart|donut_chart|data_table
    title: str
    sql_query: Optional[str] = None
    config: Optional[dict] = None
    grid_x: int = 0
    grid_y: int = 0
    grid_w: int = 4
    grid_h: int = 3


class WidgetUpdate(BaseModel):
    widget_type: Optional[str] = None
    title: Optional[str] = None
    sql_query: Optional[str] = None
    config: Optional[dict] = None
    grid_x: Optional[int] = None
    grid_y: Optional[int] = None
    grid_w: Optional[int] = None
    grid_h: Optional[int] = None


class LayoutSave(BaseModel):
    widgets: List[dict]  # [{widget_key, grid_x, grid_y, grid_w, grid_h}]


class SqlPreviewIn(BaseModel):
    sql_query: str


# ─── Serializers ──────────────────────────────────────────────────────────────

def _dash_dict(d: CfgDashboard) -> dict:
    return {
        "id":          d.id,
        "name":        d.name,
        "description": d.description,
        "is_default":  d.is_default,
        "is_active":   d.is_active,
        "created_by":  d.created_by,
        "created_at":  d.created_at.isoformat() if d.created_at else None,
        "updated_at":  d.updated_at.isoformat() if d.updated_at else None,
    }


def _widget_dict(w: CfgDashboardWidget) -> dict:
    return {
        "id":           w.id,
        "dashboard_id": w.dashboard_id,
        "widget_key":   w.widget_key,
        "widget_type":  w.widget_type,
        "title":        w.title,
        "sql_query":    w.sql_query,
        "config":       w.config or {},
        "grid_x":       w.grid_x,
        "grid_y":       w.grid_y,
        "grid_w":       w.grid_w,
        "grid_h":       w.grid_h,
        "sort_order":   w.sort_order,
    }


# ─── SQL Preview  (MUST be defined before /{dashboard_id} routes) ─────────────

@router.post("/widget-preview")
async def preview_widget_sql(
    body: SqlPreviewIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """Execute a SELECT and return preview data (admin only, max 200 rows)."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    _validate_sql(body.sql_query)
    clean = body.sql_query.strip().rstrip(";")
    if not re.search(r'\bLIMIT\b', clean, re.IGNORECASE):
        clean = f"{clean}\nLIMIT 200"
    try:
        result = await db.execute(text(clean))
        return _serialize_rows(result)
    except Exception as e:
        raise HTTPException(400, f"Query error: {str(e)[:400]}")


# ─── Dashboard CRUD ───────────────────────────────────────────────────────────

@router.get("")
async def list_dashboards(
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    result = await db.execute(select(CfgDashboard).order_by(CfgDashboard.id))
    return [_dash_dict(d) for d in result.scalars().all()]


@router.post("", status_code=201)
async def create_dashboard(
    body: DashboardCreate,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    d = CfgDashboard(**body.model_dump(), created_by=user.id)
    db.add(d)
    await db.commit()
    await db.refresh(d)
    return _dash_dict(d)


@router.get("/{dashboard_id}")
async def get_dashboard(
    dashboard_id: int,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    d = await db.get(CfgDashboard, dashboard_id)
    if not d:
        raise HTTPException(404, "Dashboard not found")
    ws = await db.execute(
        select(CfgDashboardWidget)
        .where(CfgDashboardWidget.dashboard_id == dashboard_id)
        .order_by(CfgDashboardWidget.sort_order, CfgDashboardWidget.id)
    )
    return {**_dash_dict(d), "widgets": [_widget_dict(w) for w in ws.scalars().all()]}


@router.put("/{dashboard_id}")
async def update_dashboard(
    dashboard_id: int,
    body: DashboardUpdate,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    d = await db.get(CfgDashboard, dashboard_id)
    if not d:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(d, k, v)
    await db.commit()
    await db.refresh(d)
    return _dash_dict(d)


@router.delete("/{dashboard_id}", status_code=204)
async def delete_dashboard(
    dashboard_id: int,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    d = await db.get(CfgDashboard, dashboard_id)
    if not d:
        raise HTTPException(404)
    await db.delete(d)
    await db.commit()


# ─── Widget CRUD ──────────────────────────────────────────────────────────────

@router.post("/{dashboard_id}/widgets", status_code=201)
async def add_widget(
    dashboard_id: int,
    body: WidgetIn,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    if not await db.get(CfgDashboard, dashboard_id):
        raise HTTPException(404, "Dashboard not found")
    if body.sql_query:
        _validate_sql(body.sql_query)
    w = CfgDashboardWidget(dashboard_id=dashboard_id, **body.model_dump())
    db.add(w)
    await db.commit()
    await db.refresh(w)
    return _widget_dict(w)


@router.put("/{dashboard_id}/widgets/{widget_id}")
async def update_widget(
    dashboard_id: int,
    widget_id: int,
    body: WidgetUpdate,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    w = await db.get(CfgDashboardWidget, widget_id)
    if not w or w.dashboard_id != dashboard_id:
        raise HTTPException(404)
    data = body.model_dump(exclude_none=True)
    if "sql_query" in data and data["sql_query"]:
        _validate_sql(data["sql_query"])
    for k, v in data.items():
        setattr(w, k, v)
    await db.commit()
    await db.refresh(w)
    return _widget_dict(w)


@router.delete("/{dashboard_id}/widgets/{widget_id}", status_code=204)
async def delete_widget(
    dashboard_id: int,
    widget_id: int,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    if not user.is_superuser:
        raise HTTPException(403)
    w = await db.get(CfgDashboardWidget, widget_id)
    if not w or w.dashboard_id != dashboard_id:
        raise HTTPException(404)
    await db.delete(w)
    await db.commit()


# ─── Batch layout save (called after drag/resize in the builder) ──────────────

@router.post("/{dashboard_id}/save-layout")
async def save_layout(
    dashboard_id: int,
    body: LayoutSave,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """Batch-update grid positions for all widgets using raw SQL to avoid ORM issues."""
    if not user.is_superuser:
        raise HTTPException(403)
    try:
        for item in body.widgets:
            await db.execute(
                text("""
                    UPDATE cfg_dashboard_widgets
                       SET grid_x = :gx,
                           grid_y = :gy,
                           grid_w = :gw,
                           grid_h = :gh
                     WHERE dashboard_id = :did
                       AND widget_key   = :key
                """),
                {
                    "gx":  int(item.get("grid_x", 0)),
                    "gy":  int(item.get("grid_y", 0)),
                    "gw":  int(item.get("grid_w", 4)),
                    "gh":  int(item.get("grid_h", 3)),
                    "did": dashboard_id,
                    "key": item["widget_key"],
                },
            )
        await db.commit()
        return {"ok": True}
    except Exception as exc:
        await db.rollback()
        raise HTTPException(500, f"Layout save failed: {exc}")
