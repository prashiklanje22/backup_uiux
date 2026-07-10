"""
Form Access — reads/writes role_permissions (the single source of truth).
Old cfg_form_access and cfg_user_form_access tables have been dropped.
"""
from __future__ import annotations
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenTable, CfgReport, CfgCustomPage
from app.models.auth_models import AppUser, Role, UserRole, RolePermission, PortalUserSystemRole

router = APIRouter(tags=["Form Access"])


# ── Users list (Users tab in Access Control) ──────────────────────────────────

@router.get("/admin/form-access/users")
async def list_users_with_access(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Returns all active users with their roles and how many forms they can view
    (derived from role_permissions based on their assigned roles).
    """
    users_result = await db.execute(
        select(AppUser).where(AppUser.is_active == True).order_by(AppUser.full_name)  # noqa: E712
    )
    users = users_result.scalars().all()

    # role_id → role_code
    roles_result = await db.execute(select(Role.id, Role.role_code))
    role_id_to_code = {rid: rc for rid, rc in roles_result.all()}

    # user_id → [role_code, ...]
    ur_result = await db.execute(select(UserRole.user_id, UserRole.role_id))
    user_roles: dict[int, list[str]] = {}
    user_role_ids: dict[int, list[int]] = {}
    for uid, rid in ur_result.all():
        user_roles.setdefault(uid, []).append(role_id_to_code.get(rid, "?"))
        user_role_ids.setdefault(uid, []).append(rid)

    # role_id → set of form_codes with can_view=True
    rp_result = await db.execute(
        select(RolePermission.role_id, RolePermission.form_code)
        .where(RolePermission.can_view == True, RolePermission.form_code.isnot(None))  # noqa: E712
    )
    role_forms: dict[int, set[str]] = {}
    for rid, fc in rp_result.all():
        role_forms.setdefault(rid, set()).add(fc)

    return [
        {
            "id":           u.id,
            "login_id":     u.login_id,
            "full_name":    u.full_name,
            "is_superuser": u.is_superuser,
            "roles":        [{"role_code": rc} for rc in user_roles.get(u.id, [])],
            "form_count":   len(
                {fc for rid in user_role_ids.get(u.id, []) for fc in role_forms.get(rid, set())}
            ) if not u.is_superuser else None,
        }
        for u in users
    ]


# ── All forms list (form picker in Access Control right panel) ────────────────

@router.get("/admin/form-access/forms")
async def list_all_forms(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """All generated forms + active custom pages for the form-access panel."""
    forms_result = await db.execute(
        select(CfgGenTable)
        .where(or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'))
        .order_by(CfgGenTable.module_code, CfgGenTable.order_index)
    )
    forms = [
        {"table_code": f.table_code, "display_name": f.display_name, "module_code": f.module_code, "form_type": "form"}
        for f in forms_result.scalars().all()
    ]

    pages_result = await db.execute(
        select(CfgCustomPage)
        .where(CfgCustomPage.is_active == True)   # noqa: E712
        .order_by(CfgCustomPage.module_code, CfgCustomPage.order_index)
    )
    pages = [
        {"table_code": p.page_code, "display_name": p.page_title, "module_code": p.module_code, "form_type": "page"}
        for p in pages_result.scalars().all()
    ]

    return forms + pages


# ── /user/form-access — what forms can the current user see ──────────────────

@router.get("/user/form-access")
async def get_my_form_access(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Returns list of form_codes the current user can VIEW.
    Superusers see all forms.
    Other users see forms where any of their roles has can_view=True in role_permissions.
    """
    if user.is_superuser:
        forms_res = await db.execute(
            select(CfgGenTable.table_code)
            .where(or_(CfgGenTable.form_type.is_(None), CfgGenTable.form_type != 'LINES'))
        )
        pages_res = await db.execute(
            select(CfgCustomPage.page_code).where(CfgCustomPage.is_active == True)  # noqa: E712
        )
        return [r[0] for r in forms_res.all()] + [r[0] for r in pages_res.all()]

    # Portal users: same as app users — PortalUserSystemRole → RolePermission
    if user.is_portal_user:
        sr_result = await db.execute(
            select(PortalUserSystemRole.role_id)
            .where(PortalUserSystemRole.portal_user_id == user.id)
        )
        role_ids = [r[0] for r in sr_result.all()]
        if not role_ids:
            return []
        rp_result = await db.execute(
            select(RolePermission.form_code)
            .where(
                RolePermission.role_id.in_(role_ids),
                RolePermission.can_view == True,  # noqa: E712
                RolePermission.form_code.isnot(None),
            )
            .distinct()
        )
        return [r[0] for r in rp_result.all()]

    # App users (non-portal, non-superuser): look up UserRole → RolePermission
    ur_result = await db.execute(
        select(UserRole.role_id)
        .where(UserRole.user_id == user.id)
    )
    role_ids = [r[0] for r in ur_result.all()]
    if not role_ids:
        return []

    rp_result = await db.execute(
        select(RolePermission.form_code)
        .where(
            RolePermission.role_id.in_(role_ids),
            RolePermission.can_view == True,  # noqa: E712
            RolePermission.form_code.isnot(None),
        )
        .distinct()
    )
    return [r[0] for r in rp_result.all()]


# ── Report Access — per-role GET / PUT ────────────────────────────────────────

class ReportAccessItem(BaseModel):
    report_id: int
    can_run:   bool

class ReportAccessPayload(BaseModel):
    access: list[ReportAccessItem]


@router.get("/admin/roles/{role_code}/report-access")
async def get_role_report_access(
    role_code: str,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """All reports with whether this role can run them."""
    result = await db.execute(
        select(CfgReport)
        .where(CfgReport.is_active == True)   # noqa: E712
        .order_by(CfgReport.module_code, CfgReport.report_name)
    )
    reports = result.scalars().all()
    return [
        {
            "id":          r.id,
            "report_code": r.report_code,
            "report_name": r.report_name,
            "module_code": r.module_code,
            "can_run": role_code in {
                x.strip() for x in (r.allowed_roles or "").split(",") if x.strip()
            },
        }
        for r in reports
    ]


@router.put("/admin/roles/{role_code}/report-access")
async def set_role_report_access(
    role_code: str,
    payload:   ReportAccessPayload,
    db: AsyncSession = Depends(get_db),
    user = Depends(get_current_user),
):
    """Add or remove role_code from each report's allowed_roles."""
    for item in payload.access:
        result = await db.execute(
            select(CfgReport).where(CfgReport.id == item.report_id)
        )
        report = result.scalar_one_or_none()
        if not report:
            continue

        current = {x.strip() for x in (report.allowed_roles or "").split(",") if x.strip()}
        if item.can_run:
            current.add(role_code)
        else:
            current.discard(role_code)

        report.allowed_roles = ",".join(sorted(current)) if current else None

    await db.commit()
    return {"ok": True}
