"""
OpenID Connect (OIDC) client — used only when AUTH_MODE=oidc.

Talks to an external Identity Provider (Keycloak) using the Authorization Code
flow:

  1. build_authorize_url()  -> where we send the browser to log in
  2. (user authenticates at Keycloak, which redirects back with ?code=&state=)
  3. exchange_code()        -> swap the code for tokens at the IdP
  4. validate_id_token()    -> verify the returned id_token's signature via JWKS
                               and return its claims (sub, email, username, ...)

Discovery document and JWKS are fetched from the IdP and cached in-process.
Nothing here touches the DB — account lookup / provisioning lives in the router.
"""
from __future__ import annotations
import time
import secrets
from typing import Optional
from urllib.parse import urlencode

import httpx
from jose import jwt, JWTError

from app.core.config import settings

# ── tiny in-process caches (IdP metadata rarely changes) ──────────────────────
_DISCOVERY: dict = {}          # {"data": {...}, "exp": epoch}
_JWKS: dict = {}               # {"data": {...}, "exp": epoch}
_TTL = 3600                    # 1h


def is_configured() -> bool:
    return bool(settings.OIDC_ISSUER and settings.OIDC_CLIENT_ID)


async def _get_discovery() -> dict:
    now = time.time()
    if _DISCOVERY.get("data") and _DISCOVERY.get("exp", 0) > now:
        return _DISCOVERY["data"]
    url = settings.OIDC_ISSUER.rstrip("/") + "/.well-known/openid-configuration"
    async with httpx.AsyncClient(verify=settings.OIDC_VERIFY_SSL, timeout=15) as c:
        r = await c.get(url)
        r.raise_for_status()
        data = r.json()
    _DISCOVERY.update(data=data, exp=now + _TTL)
    return data


async def _get_jwks() -> dict:
    now = time.time()
    if _JWKS.get("data") and _JWKS.get("exp", 0) > now:
        return _JWKS["data"]
    disc = await _get_discovery()
    async with httpx.AsyncClient(verify=settings.OIDC_VERIFY_SSL, timeout=15) as c:
        r = await c.get(disc["jwks_uri"])
        r.raise_for_status()
        data = r.json()
    _JWKS.update(data=data, exp=now + _TTL)
    return data


def make_state() -> str:
    """A short-lived signed token that round-trips through the IdP to defeat CSRF."""
    payload = {
        "nonce": secrets.token_urlsafe(16),
        "type": "oidc_state",
        "exp": int(time.time()) + 600,   # 10 min to complete the login
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def verify_state(state: str) -> bool:
    try:
        payload = jwt.decode(state, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload.get("type") == "oidc_state"
    except JWTError:
        return False


async def build_authorize_url(state: str) -> str:
    disc = await _get_discovery()
    params = {
        "client_id":     settings.OIDC_CLIENT_ID,
        "response_type": "code",
        "scope":         settings.OIDC_SCOPES,
        "redirect_uri":  settings.OIDC_REDIRECT_URI,
        "state":         state,
    }
    return disc["authorization_endpoint"] + "?" + urlencode(params)


async def exchange_code(code: str) -> dict:
    """Swap the authorization code for the token set at the IdP token endpoint."""
    disc = await _get_discovery()
    data = {
        "grant_type":    "authorization_code",
        "code":          code,
        "redirect_uri":  settings.OIDC_REDIRECT_URI,
        "client_id":     settings.OIDC_CLIENT_ID,
        "client_secret": settings.OIDC_CLIENT_SECRET,
    }
    async with httpx.AsyncClient(verify=settings.OIDC_VERIFY_SSL, timeout=15) as c:
        r = await c.post(disc["token_endpoint"], data=data,
                         headers={"Content-Type": "application/x-www-form-urlencoded"})
        r.raise_for_status()
        return r.json()


async def validate_id_token(id_token: str) -> dict:
    """
    Verify the id_token signature against the IdP JWKS and return its claims.
    Raises JWTError on any failure (bad signature, wrong audience, expired).
    """
    jwks = await _get_jwks()
    disc = await _get_discovery()
    # python-jose picks the matching JWK by the token's `kid`.
    claims = jwt.decode(
        id_token,
        jwks,
        algorithms=["RS256", "ES256", "RS384", "RS512"],
        audience=settings.OIDC_CLIENT_ID,
        issuer=disc.get("issuer") or settings.OIDC_ISSUER.rstrip("/"),
        options={"verify_at_hash": False},
    )
    return claims


async def end_session_url(post_logout_redirect: Optional[str] = None) -> Optional[str]:
    """Keycloak logout URL, if the IdP advertises one (RP-initiated logout)."""
    disc = await _get_discovery()
    endpoint = disc.get("end_session_endpoint")
    if not endpoint:
        return None
    if post_logout_redirect:
        return endpoint + "?" + urlencode({"post_logout_redirect_uri": post_logout_redirect,
                                           "client_id": settings.OIDC_CLIENT_ID})
    return endpoint
