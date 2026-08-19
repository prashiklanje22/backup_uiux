from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta
from app.core.database import get_db
from app.core.security import verify_password, hash_password, create_access_token, create_refresh_token
from app.core.dependencies import get_current_user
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


@router.post("/login", response_model=TokenResponse)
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
