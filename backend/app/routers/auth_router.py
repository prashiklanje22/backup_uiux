from fastapi import APIRouter, Depends, HTTPException, status, Request, Header
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta
from urllib.parse import urlencode
import json
import secrets

from jose import jwt

from app.core.database import get_db
from app.core.config import settings
from app.core.security import (
    verify_password, hash_password,
    create_access_token, create_refresh_token, decode_token,
)
from app.core.dependencies import get_current_user
from app.core import totp, oidc, i18n
from app.models.auth_models import AppUser, UserSession, UserRole, Role, PortalUser, PortalUserSystemRole

router = APIRouter(prefix="/auth", tags=["Auth"])


# ══════════════════════════════════════════════════════════════════════════════
#  Schemas
# ══════════════════════════════════════════════════════════════════════════════
class LoginRequest(BaseModel):
    login_id: str
    password: str


class MfaVerifyRequest(BaseModel):
    mfa_token: str
    code: str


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
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    if settings.AUTH_MODE == "oidc" and not settings.OIDC_ALLOW_LOCAL_FALLBACK:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="Password login is disabled — please sign in with SSO.")

    # ── 1. Check app_users first ──────────────────────────────────────────────
    result = await db.execute(select(AppUser).where(AppUser.login_id == payload.login_id))
    app_user = result.scalar_one_or_none()

    if app_user and verify_password(payload.password, app_user.password_hash):
        if not app_user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

        # Already enrolled → require a rotating code before issuing tokens.
        if _mfa_active() and app_user.mfa_enabled and app_user.mfa_secret:
            return {"mfa_required": True, "mfa_setup_required": False,
                    "mfa_token": _mfa_token(app_user.id, "verify")}

        # Policy forces enrolment but the user hasn't set it up yet → enrol now.
        if _mfa_required_for(app_user) and not app_user.mfa_enabled:
            return {"mfa_required": True, "mfa_setup_required": True,
                    "mfa_token": _mfa_token(app_user.id, "enroll")}

        return await _issue_app_user(db, app_user)

    # ── 2. Fall through to portal_users (no MFA) ──────────────────────────────
    portal_result = await db.execute(select(PortalUser).where(PortalUser.login_id == payload.login_id))
    portal_user = portal_result.scalar_one_or_none()

    if not portal_user or not verify_password(payload.password, portal_user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    if not portal_user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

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


# ══════════════════════════════════════════════════════════════════════════════
#  MFA (local TOTP)
# ══════════════════════════════════════════════════════════════════════════════
@router.post("/mfa/verify")
async def mfa_verify(payload: MfaVerifyRequest, db: AsyncSession = Depends(get_db)):
    """Second step of login for an already-enrolled user — swap a valid code for tokens."""
    p = decode_token(payload.mfa_token)
    if not p or p.get("type") != "mfa" or p.get("purpose") != "verify":
        raise HTTPException(status_code=401, detail="Invalid or expired MFA session")

    user = (await db.execute(select(AppUser).where(AppUser.id == int(p["sub"])))).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=403, detail="Account unavailable")
    if not totp.verify_code(user.mfa_secret, payload.code):
        raise HTTPException(status_code=401, detail="Incorrect authentication code")

    return await _issue_app_user(db, user)


@router.post("/mfa/setup")
async def mfa_setup(payload: MfaSetupRequest, db: AsyncSession = Depends(get_db),
                    authorization: Optional[str] = Header(None)):
    """
    Begin enrolment: generate a secret, store it as pending, and return the QR /
    otpauth URI the user scans into their authenticator app. Works both from the
    security settings page (Bearer token) and forced enrolment at login (mfa_token).
    """
    if not _mfa_active():
        raise HTTPException(status_code=400, detail="MFA is not enabled on this server")

    user, _ = await _actor_from(db, payload.mfa_token, authorization)
    secret = totp.generate_secret()
    await db.execute(update(AppUser).where(AppUser.id == user.id).values(mfa_pending_secret=secret))
    await db.commit()

    account = user.email or user.login_id
    return {
        "secret":       secret,
        "otpauth_uri":  totp.provisioning_uri(secret, account),
        "qr":           totp.qr_data_uri(secret, account),
        "issuer":       settings.MFA_ISSUER,
        "account_name": account,
    }


@router.post("/mfa/confirm")
async def mfa_confirm(payload: MfaConfirmRequest, db: AsyncSession = Depends(get_db),
                      authorization: Optional[str] = Header(None)):
    """Verify the first code against the pending secret and turn MFA on."""
    if not _mfa_active():
        raise HTTPException(status_code=400, detail="MFA is not enabled on this server")

    user, enroll = await _actor_from(db, payload.mfa_token, authorization)
    if not user.mfa_pending_secret:
        raise HTTPException(status_code=400, detail="No pending enrolment — start setup first")
    if not totp.verify_code(user.mfa_pending_secret, payload.code):
        raise HTTPException(status_code=400, detail="Incorrect authentication code")

    await db.execute(
        update(AppUser).where(AppUser.id == user.id)
        .values(mfa_enabled=True, mfa_secret=user.mfa_pending_secret, mfa_pending_secret=None)
    )
    await db.commit()

    if enroll:
        # Forced-enrolment path at login — hand back real tokens so the user is now in.
        fresh = (await db.execute(select(AppUser).where(AppUser.id == user.id))).scalar_one()
        return await _issue_app_user(db, fresh)
    return {"ok": True, "mfa_enabled": True}


@router.post("/mfa/disable")
async def mfa_disable(payload: MfaDisableRequest, user=Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
    """Turn MFA off — requires a currently-valid code to prove possession."""
    db_user = (await db.execute(select(AppUser).where(AppUser.id == user.id))).scalar_one_or_none()
    if not db_user:
        raise HTTPException(status_code=404, detail="User not found")
    if db_user.mfa_enabled and db_user.mfa_secret:
        if not totp.verify_code(db_user.mfa_secret, payload.code):
            raise HTTPException(status_code=400, detail="Incorrect authentication code")
    if _mfa_required_for(db_user):
        raise HTTPException(status_code=403,
                            detail="MFA is mandatory for your account and cannot be disabled")

    await db.execute(
        update(AppUser).where(AppUser.id == db_user.id)
        .values(mfa_enabled=False, mfa_secret=None, mfa_pending_secret=None)
    )
    await db.commit()
    return {"ok": True, "mfa_enabled": False}


@router.post("/mfa/reset/{user_id}")
async def mfa_reset(user_id: int, actor=Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)):
    """
    Admin lockout recovery — clear another user's TOTP so they can re-enrol on
    their next login (used when someone loses their authenticator device).
    Cannot set up TOTP for them (the secret must be scanned on their own phone).
    """
    if not (getattr(actor, "is_superuser", False)
            or (getattr(actor, "user_type", "") or "").upper().endswith("ADMIN")):
        raise HTTPException(status_code=403, detail="Not permitted")

    target = (await db.execute(select(AppUser).where(AppUser.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    await db.execute(
        update(AppUser).where(AppUser.id == user_id)
        .values(mfa_enabled=False, mfa_secret=None, mfa_pending_secret=None)
    )
    await db.commit()
    return {"ok": True, "user_id": user_id, "mfa_enabled": False}


# ══════════════════════════════════════════════════════════════════════════════
#  OIDC / Keycloak (SSO)
# ══════════════════════════════════════════════════════════════════════════════
def _redirect_to_spa(fragment: dict) -> RedirectResponse:
    # Tokens travel in the URL fragment (#...), which browsers never send to a
    # server — the SPA reads them client-side. Keeps them out of query strings/logs.
    return RedirectResponse(url=settings.OIDC_POST_LOGIN_REDIRECT + "#" + urlencode(fragment))


@router.get("/oidc/login")
async def oidc_login():
    if not oidc.is_configured():
        raise HTTPException(status_code=400, detail="OIDC is not configured on this server")
    state = oidc.make_state()
    url = await oidc.build_authorize_url(state)
    return RedirectResponse(url=url)


@router.get("/oidc/callback")
async def oidc_callback(request: Request, db: AsyncSession = Depends(get_db)):
    qp = request.query_params
    if qp.get("error"):
        return _redirect_to_spa({"error": qp.get("error_description") or qp.get("error")})

    code, state = qp.get("code"), qp.get("state")
    if not code or not oidc.verify_state(state or ""):
        return _redirect_to_spa({"error": "Invalid SSO response"})

    try:
        tokens = await oidc.exchange_code(code)
        claims = await oidc.validate_id_token(tokens["id_token"])
    except Exception as e:
        return _redirect_to_spa({"error": f"SSO validation failed: {e}"})

    sub      = claims.get("sub")
    username = claims.get(settings.OIDC_USERNAME_CLAIM) or claims.get("email") or sub
    email    = claims.get("email")
    fullname = claims.get("name") or username

    # Link by IdP subject first, then fall back to login_id / email.
    user = (await db.execute(select(AppUser).where(AppUser.external_subject == sub))).scalar_one_or_none()
    if not user:
        user = (await db.execute(select(AppUser).where(AppUser.login_id == username))).scalar_one_or_none()
    if not user and email:
        user = (await db.execute(select(AppUser).where(AppUser.email == email))).scalar_one_or_none()

    if user:
        # Sync profile drift from Keycloak on every SSO login. Only touch a field
        # if Keycloak actually supplied a value (never null-out our copy just
        # because a claim happened to be missing) AND the value actually
        # differs — in the common no-change case this collapses to zero writes.
        changes: dict = {}
        if user.external_subject != sub:                        changes["external_subject"] = sub
        if user.auth_mode != "OIDC":                            changes["auth_mode"]        = "OIDC"
        if fullname and user.full_name != fullname:             changes["full_name"]        = fullname
        if email    and user.email     != email:                changes["email"]            = email
        if changes:
            await db.execute(update(AppUser).where(AppUser.id == user.id).values(**changes))
            # Mirror to the in-memory object so the token response reflects the
            # fresh values without a re-SELECT. The commit is rolled up with
            # _issue_app_user's last_login commit below — one round-trip.
            for k, v in changes.items():
                setattr(user, k, v)
    else:
        if not settings.OIDC_AUTO_PROVISION:
            return _redirect_to_spa({"error": "No GFP account for this SSO user"})
        user = AppUser(
            login_id=username,
            full_name=fullname,
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(24)),  # unusable local password
            auth_mode="OIDC",
            external_subject=sub,
            user_type=settings.OIDC_DEFAULT_USER_TYPE,
            is_active=True,
        )
        db.add(user)
        await db.flush()

    if not user.is_active:
        return _redirect_to_spa({"error": "Account disabled"})

    result = await _issue_app_user(db, user)
    return _redirect_to_spa({
        "access_token":  result["access_token"],
        "refresh_token": result["refresh_token"],
        "user":          json.dumps(result["user"]),
    })


# ══════════════════════════════════════════════════════════════════════════════
#  Session
# ══════════════════════════════════════════════════════════════════════════════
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
        "mfa_required": _mfa_required_for(user),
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
