"""
Server-side i18n helpers.

Kept small on purpose — the bulk of translation lives on the frontend via
i18next. This module handles the cases the frontend can't reach:

  1. Reading a JSONB translation field (`column_label`, `display_name`, ...)
     in a given locale for server-generated output — reports, exports.
  2. Resolving the effective locale for a user (JWT claim, DB row, default).

PDFs currently render in English regardless of the caller's locale (product
decision — see settings.DEFAULT_LOCALE). The helper is written locale-agnostic
so a future "PDFs in user's locale" toggle is a one-line change.
"""
from __future__ import annotations
from typing import Any, Optional

from app.core.config import settings


def enabled_locales() -> list[str]:
    return [c.strip() for c in (settings.LOCALES_ENABLED or "en").split(",") if c.strip()]


def default_locale() -> str:
    """Configured DEFAULT_LOCALE, falling back to the first enabled locale."""
    d = (settings.DEFAULT_LOCALE or "").strip()
    locs = enabled_locales()
    return d if d in locs else (locs[0] if locs else "en")


def resolve_locale(preferred: Optional[str]) -> str:
    """
    Given a user-preferred locale (from JWT / user row / Accept-Language),
    return the closest enabled locale. Never returns a locale outside the
    LOCALES_ENABLED whitelist.
    """
    if not preferred:
        return default_locale()
    p = preferred.split("-")[0].split("_")[0].strip().lower()
    locs = enabled_locales()
    return p if p in locs else default_locale()


def pick_label(raw: Any, locale: Optional[str] = None) -> str:
    """
    Read a label value that may be stored EITHER as a plain string (legacy)
    OR as a JSON-encoded translations dict ('{"en":"Vendor","hi":"विक्रेता"}').

    Order: JSON dict is tried first if the string looks like an object.
    Falls through to `translate()` for actual dict inputs. Returns "" for None.
    """
    if raw is None:
        return ""
    if isinstance(raw, dict):
        return translate(raw, locale)
    if isinstance(raw, str):
        s = raw.strip()
        if s.startswith("{") and s.endswith("}"):
            try:
                import json
                parsed = json.loads(s)
                if isinstance(parsed, dict):
                    return translate(parsed, locale)
            except Exception:
                pass
        return raw
    return str(raw)


def translate(value: Any, locale: Optional[str] = None) -> str:
    """
    Read a translated value from either shape:
      - JSONB dict:  {"en": "Vendor", "hi": "विक्रेता"}  → returns the locale's value
      - Plain str/None: returned as-is (legacy rows before JSONB migration)

    Resolution order: requested locale → default locale → first available →
    empty string. Always returns a str (never None) so callers can concatenate
    without null-guards.
    """
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        loc = resolve_locale(locale)
        if loc in value and value[loc]:
            return str(value[loc])
        dloc = default_locale()
        if dloc in value and value[dloc]:
            return str(value[dloc])
        # First non-empty in insertion order
        for v in value.values():
            if v:
                return str(v)
    return str(value)
