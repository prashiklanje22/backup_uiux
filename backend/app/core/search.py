"""
OpenSearch client wrapper for GFP business search.

Kept intentionally small and lazy: the client is only built when SEARCH_ENABLED
is true, so a deployment that doesn't use search doesn't need OpenSearch running
at all. The rest of the platform (`gfp_search_outbox` inserts, trigger, model
generation) doesn't depend on this module — if the cluster is down or off, the
outbox just accumulates and drains later when it's back.
"""
from __future__ import annotations
from typing import Optional
from urllib.parse import urlparse

from opensearchpy._async.client import AsyncOpenSearch

from app.core.config import settings

_client: Optional[AsyncOpenSearch] = None


def is_enabled() -> bool:
    return bool(settings.SEARCH_ENABLED and settings.SEARCH_URL)


def index_name(kind: str) -> str:
    """Fully-qualified index name: e.g. 'gfp_records', 'gfp_documents'."""
    prefix = (settings.SEARCH_INDEX_PREFIX or "gfp").strip("_")
    return f"{prefix}_{kind}"


def _build_client() -> AsyncOpenSearch:
    u = urlparse(settings.SEARCH_URL)
    host = {
        "host":   u.hostname or "localhost",
        "port":   u.port or (443 if u.scheme == "https" else 9200),
        "scheme": u.scheme or "http",
    }
    auth = None
    if settings.SEARCH_USERNAME and settings.SEARCH_PASSWORD:
        auth = (settings.SEARCH_USERNAME, settings.SEARCH_PASSWORD)
    return AsyncOpenSearch(
        hosts=[host],
        http_auth=auth,
        use_ssl=(host["scheme"] == "https"),
        verify_certs=bool(settings.SEARCH_VERIFY_SSL) if host["scheme"] == "https" else False,
        ssl_show_warn=False,
        timeout=15,
        max_retries=int(settings.SEARCH_MAX_RETRIES or 5),
        retry_on_timeout=True,
    )


def get_client() -> AsyncOpenSearch:
    """Lazy singleton — first call constructs, subsequent calls reuse."""
    global _client
    if _client is None:
        _client = _build_client()
    return _client


async def close_client():
    global _client
    if _client is not None:
        try:
            await _client.close()
        except Exception:
            pass
        _client = None


# ── Index mappings ────────────────────────────────────────────────────────────
# One shared mapping per index kind. Kept deliberately loose (dynamic:true) so
# new form fields index automatically without a migration — OpenSearch handles
# it via dynamic type inference. Explicit fields below are the ones we know we
# will always need (used by scoping + core sort/filter paths).

RECORDS_MAPPING = {
    "mappings": {
        "dynamic": True,
        "properties": {
            "form_code":          {"type": "keyword"},
            "record_id":          {"type": "long"},
            "record_number":      {"type": "keyword"},
            "application_id":     {"type": "long"},
            "status":             {"type": "keyword"},
            "current_stage_code": {"type": "keyword"},
            "tenant_id":          {"type": "long"},
            "entity_id":          {"type": "long"},
            "branch_id":          {"type": "long"},
            "department_id":      {"type": "long"},
            "office_id":          {"type": "long"},
            "created_by":         {"type": "long"},
            "created_at":         {"type": "date"},
            "updated_at":         {"type": "date"},
            # BM25-analyzed catch-all for the global search bar
            "full_text":          {"type": "text"},
        },
    },
}

DOCUMENTS_MAPPING = {
    "mappings": {
        "dynamic": True,
        "properties": {
            "doc_id":           {"type": "long"},
            "filename":         {"type": "text"},
            "mime_type":        {"type": "keyword"},
            "size":             {"type": "long"},
            "doc_type_code":    {"type": "keyword"},
            "application_id":   {"type": "long"},
            "form_code":        {"type": "keyword"},
            "record_id":        {"type": "long"},
            "uploaded_by":      {"type": "long"},
            "uploaded_at":      {"type": "date"},
            "tenant_id":        {"type": "long"},
            "entity_id":        {"type": "long"},
            "branch_id":        {"type": "long"},
            "full_text":        {"type": "text"},   # OCR text later
        },
    },
}

MASTERS_MAPPING = {
    "mappings": {
        "dynamic": True,
        "properties": {
            "master_kind":    {"type": "keyword"},
            "master_id":      {"type": "long"},
            "code":           {"type": "keyword"},
            "display":        {"type": "text"},
            "tenant_id":      {"type": "long"},
            "entity_id":      {"type": "long"},
            "branch_id":      {"type": "long"},
        },
    },
}

MAPPINGS = {
    "records":   RECORDS_MAPPING,
    "documents": DOCUMENTS_MAPPING,
    "masters":   MASTERS_MAPPING,
}


async def ensure_indices():
    """Create the required indices with mappings if they don't exist. Idempotent."""
    c = get_client()
    for kind, body in MAPPINGS.items():
        name = index_name(kind)
        exists = await c.indices.exists(index=name)
        if not exists:
            await c.indices.create(index=name, body=body)


def doc_id(form_code: str, record_id: int) -> str:
    """Deterministic OpenSearch _id so upserts don't create duplicates."""
    return f"{form_code}:{record_id}"
