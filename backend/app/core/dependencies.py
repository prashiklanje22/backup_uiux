from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.core.database import get_db
from app.core.security import decode_token

bearer_scheme = HTTPBearer(auto_error=False)


class AuthUser:
    """
    Authenticated user — wraps AppUser or PortalUser with pre-loaded role codes and scope.
    Populated by get_current_user and usable throughout all routers.
    """
    def __init__(self, user, roles: set[str], payload: dict | None = None):
        self.id             = user.id
        self.login_id       = user.login_id
        self.full_name      = user.full_name
        self.email          = user.email
        self.mobile         = getattr(user, "mobile", None)
        self.is_active      = user.is_active
        self.is_superuser   = getattr(user, "is_superuser", False)
        self.mfa_enabled    = getattr(user, "mfa_enabled", False)
        self.department_id  = getattr(user, "department_id", None)
        self.office_id      = getattr(user, "office_id", None)
        self.role_codes     = roles
        _p = payload or {}
        self.is_portal_user = bool(_p.get("is_portal_user", False))
        self.user_type      = _p.get("user_type") or (
            "SUPER_ADMIN" if self.is_superuser else
            "PORTAL_USER" if self.is_portal_user else
            getattr(user, "user_type", "DEVELOPER") or "DEVELOPER"
        )
        self.tenant_id      = _p.get("tenant_id") or getattr(user, "tenant_id", None)
        self.entity_id      = _p.get("entity_id") or getattr(user, "entity_id", None)
        self.branch_id      = _p.get("branch_id") or getattr(user, "branch_id", None)
        self.user_scope     = _p.get("user_scope") or self._resolve_scope()

    def _resolve_scope(self) -> str:
        if self.branch_id is not None:
            return "BRANCH"
        if self.entity_id is not None:
            return "ENTITY"
        return "SUPER"

    def has_role(self, *roles: str) -> bool:
        if self.is_superuser:
            return True
        return bool(self.role_codes & set(roles))

    def can_perform(self, required_role_csv: str | None) -> bool:
        if self.is_superuser:
            return True
        if not required_role_csv:
            return True
        allowed = {r.strip() for r in required_role_csv.split(",")}
        return bool(self.role_codes & allowed)

    @property
    def is_entity_admin(self) -> bool:
        return self.user_type == "ENTITY_ADMIN"


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> AuthUser:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    sub = payload.get("sub")
    roles_from_token = set(payload.get("roles", []))

    if payload.get("is_portal_user"):
        from app.models.auth_models import PortalUser
        result = await db.execute(select(PortalUser).where(PortalUser.id == int(sub) if sub else None))
        user = result.scalar_one_or_none()
    else:
        from app.models.auth_models import AppUser
        result = await db.execute(select(AppUser).where(AppUser.id == int(sub) if sub else None))
        user = result.scalar_one_or_none()

    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")

    return AuthUser(user, roles_from_token, payload)


async def require_admin(user: AuthUser = Depends(get_current_user)) -> AuthUser:
    if not user.is_superuser:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return user
