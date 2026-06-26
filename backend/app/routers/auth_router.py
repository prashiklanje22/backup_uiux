from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta
from app.core.database import get_db
from app.core.security import verify_password, hash_password, create_access_token, create_refresh_token
from app.core.dependencies import get_current_user
from app.models.auth_models import AppUser, UserSession, UserRole, Role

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
    result = await db.execute(select(AppUser).where(AppUser.login_id == payload.login_id))
    user = result.scalar_one_or_none()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    # Get user roles
    roles_result = await db.execute(
        select(Role.role_code).join(UserRole, Role.id == UserRole.role_id)
        .where(UserRole.user_id == user.id)
    )
    roles = [r[0] for r in roles_result.all()]

    # Resolve user scope
    if user.branch_id is not None:
        user_scope = "BRANCH"
    elif user.entity_id is not None:
        user_scope = "ENTITY"
    else:
        user_scope = "SUPER"

    token_data = {
        "sub":        user.id,
        "login_id":   user.login_id,
        "roles":      roles,
        "tenant_id":  user.tenant_id,
        "entity_id":  user.entity_id,
        "branch_id":  user.branch_id,
        "user_scope": user_scope,
    }
    access_token = create_access_token(token_data)
    refresh_token = create_refresh_token({"sub": user.id})

    # Update last login
    await db.execute(
        update(AppUser).where(AppUser.id == user.id)
        .values(last_login=datetime.now(timezone.utc))
    )
    await db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {
            "id":          user.id,
            "login_id":    user.login_id,
            "full_name":   user.full_name,
            "email":       user.email,
            "is_superuser":user.is_superuser,
            "mfa_enabled": user.mfa_enabled,
            "roles":       roles,
            "tenant_id":   user.tenant_id,
            "entity_id":   user.entity_id,
            "branch_id":   user.branch_id,
            "user_scope":  user_scope,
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
