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


# ─── Document-file encryption (bytes) ─────────────────────────────────────────

_doc_fernet = None
_doc_loaded = False


def _get_doc_fernet():
    """Fernet for document files — uses DOC_ENCRYPTION_KEY, falling back to
    FIELD_ENCRYPTION_KEY so a single key can serve both if desired."""
    global _doc_fernet, _doc_loaded
    if _doc_loaded:
        return _doc_fernet
    _doc_loaded = True
    from app.core.config import settings
    key = (settings.DOC_ENCRYPTION_KEY or settings.FIELD_ENCRYPTION_KEY or "").strip()
    if not key:
        return None
    from cryptography.fernet import Fernet
    _doc_fernet = Fernet(key.encode())
    return _doc_fernet


def doc_encryption_available() -> bool:
    return _get_doc_fernet() is not None


def encrypt_bytes(data: bytes) -> bytes:
    f = _get_doc_fernet()
    if f is None:
        return data
    return f.encrypt(data)


def decrypt_bytes(data: bytes) -> bytes:
    f = _get_doc_fernet()
    if f is None:
        return data
    try:
        from cryptography.fernet import InvalidToken
        return f.decrypt(data)
    except (InvalidToken, Exception):
        return data
