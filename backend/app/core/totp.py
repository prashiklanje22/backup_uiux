"""
Local TOTP (Time-based One-Time Password) helpers.

Used only when AUTH_MODE=local and MFA is enabled. Wraps pyotp + qrcode so the
auth router can enrol a user (generate a secret + QR), then verify the rotating
6-digit code the user reads from their authenticator app (Google Authenticator,
Microsoft Authenticator, Authy, ...).

No network, no SMS — the secret is shared once via the QR code, after which both
the server and the app derive the same code from (secret + current 30s window).
"""
from __future__ import annotations
import base64
import io

import pyotp
import qrcode

from app.core.config import settings


def generate_secret() -> str:
    """A fresh base32 secret to store against the user (mfa_pending_secret)."""
    return pyotp.random_base32()


def provisioning_uri(secret: str, account_name: str) -> str:
    """
    otpauth:// URI encoded inside the QR code. `account_name` is the user's
    login_id / email; `issuer` is the label the app shows (e.g. "GFP Platform").
    """
    return pyotp.TOTP(secret).provisioning_uri(
        name=account_name,
        issuer_name=settings.MFA_ISSUER,
    )


def qr_data_uri(secret: str, account_name: str) -> str:
    """
    A PNG QR code of the provisioning URI as a `data:image/png;base64,...` string
    the frontend can drop straight into an <img src=...>. Keeps the secret off the
    network as a scannable image rather than plain text.
    """
    uri = provisioning_uri(secret, account_name)
    img = qrcode.make(uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def verify_code(secret: str, code: str, *, valid_window: int = 1) -> bool:
    """
    Check a 6-digit code against the secret. `valid_window=1` also accepts the
    adjacent 30s windows so a code entered near a rollover (or on a slightly
    skewed clock) still succeeds.
    """
    if not secret or not code:
        return False
    code = code.strip().replace(" ", "")
    if not code.isdigit():
        return False
    try:
        return pyotp.TOTP(secret).verify(code, valid_window=valid_window)
    except Exception:
        return False
