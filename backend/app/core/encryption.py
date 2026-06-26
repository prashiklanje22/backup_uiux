from __future__ import annotations

_fernet = None
_loaded = False


def _get_fernet():
    global _fernet, _loaded
    if _loaded:
        return _fernet
    _loaded = True
    from app.core.config import settings
    key = settings.FIELD_ENCRYPTION_KEY.strip()
    if not key:
        return None
    from cryptography.fernet import Fernet
    _fernet = Fernet(key.encode())
    return _fernet


def encrypt_field(value: str) -> str:
    f = _get_fernet()
    if f is None:
        return value
    return f.encrypt(value.encode()).decode()


def decrypt_field(value: str) -> str:
    f = _get_fernet()
    if f is None:
        return value
    try:
        from cryptography.fernet import InvalidToken
        return f.decrypt(value.encode()).decode()
    except (InvalidToken, Exception):
        return value
