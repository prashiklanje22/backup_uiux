from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.core.database import get_db
from app.core.security import decode_token

bearer_scheme = HTTPBearer(auto_error=False)


class AuthUser:
    """
    Authenticated user — wraps AppUser with pre-loaded role codes and tenant/entity/branch scope.
    Populated by get_current_user and usable throughout all routers.
    """
    def __init__(self, user, roles: set[str], payload: dict | None = None):
        self.id           = user.id
        self.login_id     = user.login_id
        self.full_name    = user.full_name
        self.email        = user.email
        self.mobile       = user.mobile
        self.is_active    = user.is_active
        self.is_superuser = user.is_superuser
        self.mfa_enabled  = user.mfa_enabled
        self.department_id= user.department_id
        self.office_id    = user.office_id
        self.role_codes   = roles          # set of role_code strings
        # Multi-tenant scoping — sourced from JWT payload when available
        _p = payload or {}
        self.tenant_id    = _p.get("tenant_id") or getattr(user, "tenant_id", None)
        self.entity_id    = _p.get("entity_id") or getattr(user, "entity_id", None)
        self.branch_id    = _p.get("branch_id") or getattr(user, "branch_id", None)
        self.user_scope   = _p.get("user_scope") or self._resolve_scope()

    def _resolve_scope(self) -> str:
        """Derive scope from entity/branch assignments."""
        if self.branch_id is not None:
            return "BRANCH"
        if self.entity_id is not None:
            return "ENTITY"
        return "SUPER"

    def has_role(self, *roles: str) -> bool:
        """Return True if user is superuser OR has any of the given roles."""
        if self.is_superuser:
            return True
        return bool(self.role_codes & set(roles))

    def can_perform(self, required_role_csv: str | None) -> bool:
        """
        Check if user can perform an action with required_role as
        comma-separated string (e.g. "BUDGET_MAKER,ADMIN").
        Returns True for superusers or if required_role is empty.
        """
        if self.is_superuser:
            return True
        if not required_role_csv:
            return True
        allowed = {r.strip() for r in required_role_csv.split(",")}
        return bool(self.role_codes & allowed)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> AuthUser:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    from app.models.auth_models import AppUser
    sub = payload.get("sub")
    result = await db.execute(select(AppUser).where(AppUser.id == int(sub) if sub else None))
    user = result.scalar_one_or_none()

    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")

    # Load role codes — prefer token (fast) but fall back to DB for accuracy
    roles_from_token = set(payload.get("roles", []))
    return AuthUser(user, roles_from_token, payload)


async def require_admin(user: AuthUser = Depends(get_current_user)) -> AuthUser:
    if not user.is_superuser:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return user
