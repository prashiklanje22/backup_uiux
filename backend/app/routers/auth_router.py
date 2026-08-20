from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta
from app.core.database import get_db
from app.core.security import verify_password, hash_password, create_access_token, create_refresh_token
from app.core.dependencies import get_current_user
<<<<<<< HEAD
=======
from app.core import totp, oidc, i18n
>>>>>>> origin/main
from app.models.auth_models import AppUser, UserSession, UserRole, Role, PortalUser, PortalUserSystemRole

router = APIRouter(prefix="/auth", tags=["Auth"])


class LoginRequest(BaseModel):
    login_id: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: dict


<<<<<<< HEAD
@router.post("/login", response_model=TokenResponse)
=======
class MfaSetupRequest(BaseModel):
    mfa_token: Optional[str] = None   # present only during forced enrolment at login


class MfaConfirmRequest(BaseModel):
    code: str
    mfa_token: Optional[str] = None   # present only during forced enrolment at login


class MfaDisableRequest(BaseModel):
    code: str


# ══════════════════════════════════════════════════════════════════════════════
#  Helpers
# ══════════════════════════════════════════════════════════════════════════════
async def _app_user_context(db: AsyncSession, u: AppUser):
    roles_result = await db.execute(
        select(Role.role_code).join(UserRole, Role.id == UserRole.role_id)
        .where(UserRole.user_id == u.id)
    )
    roles = [r[0] for r in roles_result.all()]
    if u.branch_id is not None:
        scope = "BRANCH"
    elif u.entity_id is not None:
        scope = "ENTITY"
    else:
        scope = "SUPER"
    resolved_type = "SUPER_ADMIN" if u.is_superuser else (u.user_type or "DEVELOPER")
    locale = i18n.resolve_locale(getattr(u, "locale", None))
    return roles, scope, resolved_type, locale


async def _issue_app_user(db: AsyncSession, u: AppUser) -> dict:
    """Build the final token response for an app user and stamp last_login."""
    roles, scope, resolved_type, locale = await _app_user_context(db, u)
    token_data = {
        "sub":            u.id,
        "login_id":       u.login_id,
        "roles":          roles,
        "user_type":      resolved_type,
        "is_portal_user": False,
        "tenant_id":      u.tenant_id,
        "entity_id":      u.entity_id,
        "branch_id":      u.branch_id,
        "user_scope":     scope,
        "locale":         locale,
    }
    access_token  = create_access_token(token_data)
    refresh_token = create_refresh_token({"sub": u.id, "is_portal_user": False})

    await db.execute(
        update(AppUser).where(AppUser.id == u.id)
        .values(last_login=datetime.now(timezone.utc))
    )
    await db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {
            "id":             u.id,
            "login_id":       u.login_id,
            "full_name":      u.full_name,
            "email":          u.email,
            "is_superuser":   u.is_superuser,
            "user_type":      resolved_type,
            "is_portal_user": False,
            "mfa_enabled":    u.mfa_enabled,
            "roles":          roles,
            "tenant_id":      u.tenant_id,
            "entity_id":      u.entity_id,
            "branch_id":      u.branch_id,
            "user_scope":     scope,
            "locale":         locale,
        },
    }


def _mfa_token(user_id: int, purpose: str) -> str:
    """Short-lived signed token that stands in for a session while MFA completes."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.MFA_CHALLENGE_TTL_MINUTES)
    payload = {"sub": str(user_id), "type": "mfa", "purpose": purpose, "exp": expire}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def _mfa_active() -> bool:
    return settings.AUTH_MODE == "local" and settings.MFA_ENABLED


def _mfa_required_for(u: AppUser) -> bool:
    """Does policy force this user to have MFA enrolled?"""
    if not _mfa_active():
        return False
    mode = (settings.MFA_ENFORCE or "optional").lower()
    if mode == "required":
        return True
    if mode == "admins":
        return bool(u.is_superuser or (u.user_type or "").upper().endswith("ADMIN"))
    return False


async def _actor_from(db: AsyncSession, mfa_token: Optional[str],
                      authorization: Optional[str]) -> tuple[AppUser, bool]:
    """
    Resolve the acting app user for the MFA management endpoints. Accepts either a
    login-time enrolment token (body `mfa_token`) or a normal Bearer access token
    (security settings page). Returns (user, is_enrolment_flow).
    """
    uid: Optional[int] = None
    enroll = False
    if mfa_token:
        p = decode_token(mfa_token)
        if not p or p.get("type") != "mfa":
            raise HTTPException(status_code=401, detail="Invalid or expired MFA session")
        uid = int(p["sub"])
        enroll = p.get("purpose") == "enroll"
    elif authorization and authorization.lower().startswith("bearer "):
        p = decode_token(authorization.split(" ", 1)[1])
        if not p or p.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token")
        if p.get("is_portal_user"):
            raise HTTPException(status_code=400, detail="MFA applies to platform users only")
        uid = int(p["sub"])
    else:
        raise HTTPException(status_code=401, detail="Not authenticated")

    user = (await db.execute(select(AppUser).where(AppUser.id == uid))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user, enroll


# ══════════════════════════════════════════════════════════════════════════════
#  Public config — the frontend asks this before showing the login screen
# ══════════════════════════════════════════════════════════════════════════════
@router.get("/config")
async def auth_config():
    return {
        "auth_mode":            settings.AUTH_MODE,                 # local | oidc
        "mfa_enabled":          _mfa_active(),                     # local TOTP switch
        "mfa_enforce":          settings.MFA_ENFORCE,
        "oidc_enabled":         settings.AUTH_MODE == "oidc" and oidc.is_configured(),
        "oidc_login_url":       "/auth/oidc/login",
        "local_login_allowed":  settings.AUTH_MODE == "local" or settings.OIDC_ALLOW_LOCAL_FALLBACK,
        # i18n — the SPA reads this on boot to decide which locales to expose in
        # the language switcher and how to format numbers/dates.
        "locales_enabled":      i18n.enabled_locales(),
        "default_locale":       i18n.default_locale(),
        "number_format":        (settings.NUMBER_FORMAT or "IND").upper(),   # IND | INT
    }


class LocaleUpdate(BaseModel):
    locale: str


@router.post("/me/locale")
async def set_my_locale(payload: LocaleUpdate, user=Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    """Persist the user's preferred UI locale. Validated against LOCALES_ENABLED."""
    resolved = i18n.resolve_locale(payload.locale)
    await db.execute(update(AppUser).where(AppUser.id == user.id).values(locale=resolved))
    await db.commit()
    return {"ok": True, "locale": resolved}


# ══════════════════════════════════════════════════════════════════════════════
#  Local login (password) — now MFA-aware
# ══════════════════════════════════════════════════════════════════════════════
@router.post("/login")
>>>>>>> origin/main
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    # ── 1. Check app_users first ──────────────────────────────────────────────
    result = await db.execute(select(AppUser).where(AppUser.login_id == payload.login_id))
    app_user = result.scalar_one_or_none()

    if app_user and verify_password(payload.password, app_user.password_hash):
        if not app_user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

        roles_result = await db.execute(
            select(Role.role_code).join(UserRole, Role.id == UserRole.role_id)
            .where(UserRole.user_id == app_user.id)
        )
        roles = [r[0] for r in roles_result.all()]

        if app_user.branch_id is not None:
            user_scope = "BRANCH"
        elif app_user.entity_id is not None:
            user_scope = "ENTITY"
        else:
            user_scope = "SUPER"

        # Resolve user_type — superusers are always SUPER_ADMIN
        resolved_type = "SUPER_ADMIN" if app_user.is_superuser else (app_user.user_type or "DEVELOPER")

        token_data = {
            "sub":            app_user.id,
            "login_id":       app_user.login_id,
            "roles":          roles,
            "user_type":      resolved_type,
            "is_portal_user": False,
            "tenant_id":      app_user.tenant_id,
            "entity_id":      app_user.entity_id,
            "branch_id":      app_user.branch_id,
            "user_scope":     user_scope,
        }
        access_token  = create_access_token(token_data)
        refresh_token = create_refresh_token({"sub": app_user.id, "is_portal_user": False})

        await db.execute(
            update(AppUser).where(AppUser.id == app_user.id)
            .values(last_login=datetime.now(timezone.utc))
        )
        await db.commit()

        return {
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "bearer",
            "user": {
                "id":             app_user.id,
                "login_id":       app_user.login_id,
                "full_name":      app_user.full_name,
                "email":          app_user.email,
                "is_superuser":   app_user.is_superuser,
                "user_type":      resolved_type,
                "is_portal_user": False,
                "mfa_enabled":    app_user.mfa_enabled,
                "roles":          roles,
                "tenant_id":      app_user.tenant_id,
                "entity_id":      app_user.entity_id,
                "branch_id":      app_user.branch_id,
                "user_scope":     user_scope,
            },
        }

    # ── 2. Fall through to portal_users ──────────────────────────────────────
    portal_result = await db.execute(select(PortalUser).where(PortalUser.login_id == payload.login_id))
    portal_user = portal_result.scalar_one_or_none()

    if not portal_user or not verify_password(payload.password, portal_user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    if not portal_user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    # Load system roles assigned to this portal user
    pr_result = await db.execute(
        select(Role.role_code)
        .join(PortalUserSystemRole, Role.id == PortalUserSystemRole.role_id)
        .where(PortalUserSystemRole.portal_user_id == portal_user.id)
    )
    portal_roles = [r[0] for r in pr_result.all()]

    token_data = {
        "sub":            portal_user.id,
        "login_id":       portal_user.login_id,
        "roles":          portal_roles,
        "user_type":      "PORTAL_USER",
        "is_portal_user": True,
        "tenant_id":      portal_user.tenant_id,
        "entity_id":      portal_user.entity_id,
        "branch_id":      portal_user.branch_id,
        "user_scope":     "BRANCH" if portal_user.branch_id else "ENTITY",
    }
    access_token  = create_access_token(token_data)
    refresh_token = create_refresh_token({"sub": portal_user.id, "is_portal_user": True})

    await db.execute(
        update(PortalUser).where(PortalUser.id == portal_user.id)
        .values(last_login=datetime.now(timezone.utc))
    )
    await db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {
            "id":             portal_user.id,
            "login_id":       portal_user.login_id,
            "full_name":      portal_user.full_name,
            "email":          portal_user.email,
            "is_superuser":   False,
            "user_type":      "PORTAL_USER",
            "is_portal_user": True,
            "mfa_enabled":    False,
            "roles":          portal_roles,
            "tenant_id":      portal_user.tenant_id,
            "entity_id":      portal_user.entity_id,
            "branch_id":      portal_user.branch_id,
            "user_scope":     "BRANCH" if portal_user.branch_id else "ENTITY",
        },
    }


@router.get("/me")
async def get_me(user: AppUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    roles_result = await db.execute(
        select(Role.role_code).join(UserRole, Role.id == UserRole.role_id)
        .where(UserRole.user_id == user.id)
    )
    roles = [r[0] for r in roles_result.all()]

    if user.branch_id is not None:
        me_scope = "BRANCH"
    elif user.entity_id is not None:
        me_scope = "ENTITY"
    else:
        me_scope = "SUPER"

    return {
        "id":           user.id,
        "login_id":     user.login_id,
        "full_name":    user.full_name,
        "email":        user.email,
        "mobile":       user.mobile,
        "is_superuser": user.is_superuser,
        "mfa_enabled":  user.mfa_enabled,
        "department_id":user.department_id,
        "office_id":    user.office_id,
        "tenant_id":    user.tenant_id,
        "entity_id":    user.entity_id,
        "branch_id":    user.branch_id,
        "user_scope":   me_scope,
        "roles":        roles,
    }


@router.post("/logout")
async def logout(user: AppUser = Depends(get_current_user)):
    return {"message": "Logged out successfully"}
