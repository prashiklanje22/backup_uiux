"""
Masters Router — generic lookup + CRUD for all master/reference tables.
"""
from __future__ import annotations
import re
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgCustomMaster

router = APIRouter(prefix="/masters", tags=["Masters"])

# ─── Per-table config: display expression, search expression, filter ──────────
# display = SQL expression for the human-readable label shown in dropdown
# search  = SQL expression used for ILIKE search
# filter  = WHERE clause always applied (e.g. only active records)

_SAFE_COL = re.compile(r'^[a-z_][a-z0-9_]*$')

MASTER_CONFIG: dict[str, dict] = {
    "financial_years": {
        "display": "year_code || ' — ' || year_name",
        "search":  "year_code || ' ' || year_name",
        "filter":  "1=1",
        "order":   "year_code DESC",
    },
    "departments": {
        "display": "dept_code || ' — ' || dept_name",
        "search":  "dept_name || ' ' || dept_code",
        "filter":  "is_active = true",
        "order":   "dept_name",
    },
    "offices": {
        "display": "office_code || ' — ' || office_name",
        "search":  "office_name || ' ' || office_code",
        "filter":  "is_active = true",
        "order":   "office_name",
    },
    "budget_heads": {
        "display": "head_code || ' — ' || head_name",
        "search":  "head_name || ' ' || head_code",
        "filter":  "is_active = true",
        "order":   "head_code",
    },
    "app_users": {
        "display": "full_name || ' (' || login_id || ')'",
        "search":  "full_name || ' ' || login_id",
        "filter":  "is_active = true",
        "order":   "full_name",
    },
    "roles": {
        "display": "role_code || ' — ' || role_name",
        "search":  "role_name || ' ' || role_code",
        "filter":  "is_active = true",
        "order":   "role_name",
    },
    "countries": {
        "display": "country_code || ' — ' || country_name",
        "search":  "country_name || ' ' || country_code",
        "filter":  "is_active = true",
        "order":   "country_name",
    },
    "states": {
        "display": "state_code || ' — ' || state_name",
        "search":  "state_name || ' ' || state_code",
        "filter":  "is_active = true",
        "order":   "state_name",
    },
    "cities": {
        "display": "city_name || COALESCE(' (' || (SELECT state_code FROM states WHERE states.id = cities.state_id) || ')', '')",
        "search":  "city_name",
        "filter":  "is_active = true",
        "order":   "city_name",
    },
}


@router.get("/{table_name}/lookup")
async def master_lookup(
    table_name: str,
    q: Optional[str]  = Query(None, description="Search text"),
    id: Optional[int] = Query(None, description="Fetch single item by ID"),
    limit: int        = Query(50, ge=1, le=200),
    cascade_col: Optional[str] = Query(None, description="Column to filter by (cascade)"),
    cascade_val: Optional[int] = Query(None, description="Value to filter cascade_col by"),
    db: AsyncSession  = Depends(get_db),
    user              = Depends(get_current_user),
):
    """
    Generic searchable dropdown for any master table.
    Returns list of { id, display } objects.
    Pass ?id=N to fetch a single item (used to resolve stored IDs to labels).
    """
    if table_name not in MASTER_CONFIG:
        # Check if it's a custom master table (table_name matches master_<code>)
        cm_result = await db.execute(
            select(CfgCustomMaster).where(CfgCustomMaster.table_name == table_name)
        )
        if not cm_result.scalar_one_or_none():
            raise HTTPException(404, f"Master table '{table_name}' not found or not exposed")
        # Use generic config for all custom masters
        cfg = {
            "display": "code || ' — ' || name",
            "search":  "name || ' ' || code",
            "filter":  "is_active = true",
            "order":   "name",
        }
    else:
        cfg = MASTER_CONFIG[table_name]

    params: dict = {"limit": limit}

    where_clauses = [cfg["filter"]]

    if cascade_col is not None and cascade_val is not None:
        if _SAFE_COL.match(cascade_col):
            where_clauses.append(f"{cascade_col} = :cascade_val")
            params["cascade_val"] = cascade_val

    if id is not None:
        where_clauses.append("id = :id")
        params["id"] = id
    elif q:
        where_clauses.append(f"({cfg['search']}) ILIKE '%' || :q || '%'")
        params["q"] = q

    where_sql = " AND ".join(where_clauses)

    sql = text(f"""
        SELECT id, {cfg['display']} AS display
        FROM   {table_name}
        WHERE  {where_sql}
        ORDER  BY {cfg['order']}
        LIMIT  :limit
    """)

    result = await db.execute(sql, params)
    rows = result.all()
    return [{"id": row[0], "display": row[1]} for row in rows]


@router.get("/{table_name}")
async def list_master(
    table_name: str,
    q: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """Same as /lookup — alias used by some frontend components."""
    return await master_lookup(table_name, q=q, id=None, limit=100, db=db, user=user)
