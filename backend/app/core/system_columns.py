"""
Optional system columns — admin can toggle these onto any DB Designer table.
When a column is present on a form's physical table, its value is stamped
automatically on every save (create/update). Nothing is written to columns that
don't exist, so this is safe for tables that opt out.

Registry: {column_name: SQL type}. Kept here so DB Designer (DDL) and the
generated routers (auto-fill) share one source of truth.
"""
from __future__ import annotations
from typing import Optional
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# column_name → (SQL type, human label)
OPTIONAL_SYSTEM_COLUMNS: dict[str, tuple[str, str]] = {
    "display_transaction_no": ("VARCHAR(50)",  "Display Transaction No"),
    "financial_year":    ("VARCHAR(20)",  "Financial Year"),
    "department":        ("INTEGER",      "Department"),
    "office":            ("INTEGER",      "Office / DDO"),
    "transaction_type":  ("VARCHAR(50)",  "Transaction Type"),
    "module_name":       ("VARCHAR(50)",  "Module Name"),
    "source_channel":    ("VARCHAR(30)",  "Source Channel"),
    "source_ip_device":  ("VARCHAR(200)", "Source IP / Device"),
    "geo_tag":           ("VARCHAR(120)", "Geo-tag"),
    "version_number":    ("INTEGER",      "Version Number"),
    "current_owner_role":("VARCHAR(100)", "Current Owner Role"),
    "attachment_count":  ("INTEGER",      "Attachment Count"),
    "data_quality_score":("NUMERIC(5,2)", "Data Quality Score"),
    "retention_category":("VARCHAR(50)",  "Retention Category"),
}

# Names that are optional-system (used to protect them from user-column handling)
OPTIONAL_SYSTEM_COLUMN_NAMES = set(OPTIONAL_SYSTEM_COLUMNS.keys())


def system_column_ddl(name: str) -> Optional[str]:
    """Return a column DDL fragment for an optional system column, or None."""
    spec = OPTIONAL_SYSTEM_COLUMNS.get(name)
    if not spec:
        return None
    return f'"{name}" {spec[0]}'


async def _module_name(db: AsyncSession, table_code: str) -> Optional[str]:
    try:
        return (await db.execute(
            text("SELECT module_code FROM cfg_gen_tables WHERE table_code = :t"),
            {"t": table_code},
        )).scalar()
    except Exception:
        return None


async def _transaction_type(db: AsyncSession, table_code: str) -> Optional[str]:
    """The T-Code id linked to this form in Form Designer (cfg_gen_tables.t_code_id).
    Stored as the id so records can join back to the t_code master."""
    try:
        tcid = (await db.execute(
            text("SELECT t_code_id FROM cfg_gen_tables WHERE table_code = :t"),
            {"t": table_code},
        )).scalar()
        return str(tcid) if tcid is not None else None
    except Exception:
        return None


async def _owner_role(db: AsyncSession, table_code: str, status: Optional[str]) -> Optional[str]:
    """Best-effort: the role that owns the record at its current status —
    the required_role of the first active transition out of that status."""
    if not status:
        return None
    try:
        wf = (await db.execute(
            text("SELECT workflow_code FROM cfg_gen_tables WHERE table_code = :t"),
            {"t": table_code},
        )).scalar()
        if not wf:
            return None
        return (await db.execute(
            text("""SELECT required_role FROM cfg_workflow_transitions
                    WHERE workflow_code = :w AND from_status = :s AND is_active = TRUE
                    ORDER BY order_index LIMIT 1"""),
            {"w": wf, "s": status},
        )).scalar()
    except Exception:
        return None


async def _attachment_count(db: AsyncSession, table_code: str, record_id: int) -> int:
    try:
        return int((await db.execute(
            text("""SELECT COUNT(*) FROM doc_uploads
                    WHERE table_code = :t AND record_id = :r
                      AND (verification_status IS NULL OR verification_status <> 'REJECTED')"""),
            {"t": table_code, "r": record_id},
        )).scalar() or 0)
    except Exception:
        return 0


async def stamp_system_columns(
    model,
    data: dict,
    *,
    db: AsyncSession,
    table_code: str,
    user=None,
    request=None,
    is_update: bool = False,
    record_id: Optional[int] = None,
    current_version: Optional[int] = None,
) -> dict:
    """Fill any optional system column that EXISTS on `model` into `data`.
    Columns absent from the table are never touched."""
    try:
        cols = set(model.__table__.columns.keys())
    except Exception:
        return data

    if "module_name" in cols:
        mn = await _module_name(db, table_code)
        if mn is not None:
            data["module_name"] = mn

    # Transaction type — from the T-Code linked to this form in Form Designer
    if "transaction_type" in cols and not data.get("transaction_type"):
        tt = await _transaction_type(db, table_code)
        if tt is not None:
            data["transaction_type"] = tt

    if "retention_category" in cols and "retention_category" not in data:
        rc = await _module_name(db, table_code)   # retention derived from module by default
        if rc is not None:
            data["retention_category"] = rc

    # Derived from the user profile (only when the record doesn't already carry a value)
    if user is not None:
        if "department" in cols and not data.get("department"):
            dep = getattr(user, "department_id", None)
            if dep is not None:
                data["department"] = dep
        if "office" in cols and not data.get("office"):
            off = getattr(user, "office_id", None)
            if off is not None:
                data["office"] = off

    if "version_number" in cols:
        if is_update:
            data["version_number"] = int((current_version or 0)) + 1
        else:
            data["version_number"] = 1

    if "current_owner_role" in cols:
        role = await _owner_role(db, table_code, data.get("status"))
        if role is not None:
            data["current_owner_role"] = role

    if "attachment_count" in cols:
        data["attachment_count"] = await _attachment_count(db, table_code, record_id) if record_id else 0

    if request is not None:
        if "source_ip_device" in cols:
            try:
                ip = request.client.host if request.client else ""
            except Exception:
                ip = ""
            ua = (request.headers.get("user-agent") or "")[:150]
            val = " · ".join([p for p in (ip, ua) if p])
            if val:
                data["source_ip_device"] = val[:200]
        if "source_channel" in cols:
            data["source_channel"] = (request.headers.get("x-client-channel") or "WEB")[:30]
        if "geo_tag" in cols:
            g = request.headers.get("x-geo-location")
            if g:
                data["geo_tag"] = g[:120]

    return data
