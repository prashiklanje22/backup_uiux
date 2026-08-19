"""
Search API — one endpoint, three flavors:

  GET /search?q=BILL-2026-00042                              → global ⌘K search
  GET /search?form_code=bill&status=SUBMITTED&from=...       → per-form filter list
  GET /search?form_code=bill&facets=1                        → facet counts (bucket agg)

Enforces tenant / entity / branch scoping ON THE SERVER — always. A logged-in
user physically can't ask for records outside their scope; the filter is
appended before the query ever reaches OpenSearch. This matches the existing
scoping model used by every other list endpoint.

Returns 503 with a clean message when SEARCH_ENABLED=false or the cluster is
unreachable — never leaks a stack trace to the UI.
"""
from __future__ import annotations
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.dependencies import get_current_user
from app.core import search as _search

router = APIRouter(prefix="/search", tags=["Search"])


def _scope_filter(user) -> list[dict]:
    """
    Build the always-on OpenSearch filter clauses for the acting user's scope.
    A branch-scoped user sees only their branch; entity-scoped sees their
    entity; SUPER sees everything.
    """
    scope = getattr(user, "user_scope", None)
    out: list[dict] = []
    if scope == "BRANCH" and getattr(user, "branch_id", None) is not None:
        out.append({"term": {"branch_id": int(user.branch_id)}})
    elif scope == "ENTITY" and getattr(user, "entity_id", None) is not None:
        out.append({"term": {"entity_id": int(user.entity_id)}})
    # SUPER — no scope filter appended
    if getattr(user, "tenant_id", None) is not None:
        out.append({"term": {"tenant_id": int(user.tenant_id)}})
    return out


@router.get("")
async def search(
    q:          Optional[str] = Query(None, description="Free-text query for the ⌘K bar."),
    form_code:  Optional[str] = Query(None, description="Restrict to a single form."),
    status:     Optional[str] = Query(None, description="Restrict to a workflow status."),
    date_from:  Optional[str] = Query(None, description="ISO date lower bound on created_at."),
    date_to:    Optional[str] = Query(None, description="ISO date upper bound on created_at."),
    department: Optional[int] = Query(None, description="Restrict to a department id."),
    page:       int           = Query(1,  ge=1),
    size:       int           = Query(20, ge=1, le=100),
    facets:     bool          = Query(False, description="Also return per-form + per-status bucket counts."),
    user = Depends(get_current_user),
):
    if not _search.is_enabled():
        raise HTTPException(status_code=503, detail="Search is not enabled on this server")

    # ── Build the query ────────────────────────────────────────────────────
    must:   list[dict] = []
    filter_: list[dict] = _scope_filter(user)

    if q:
        must.append({
            "multi_match": {
                "query":     q,
                "fields":    ["full_text^2", "record_number^3"],
                "fuzziness": "AUTO",
                "operator":  "and",
            },
        })
    if form_code:   filter_.append({"term":  {"form_code": form_code}})
    if status:      filter_.append({"term":  {"status":    status}})
    if department:  filter_.append({"term":  {"department_id": int(department)}})
    if date_from or date_to:
        rng: dict = {}
        if date_from: rng["gte"] = date_from
        if date_to:   rng["lte"] = date_to
        filter_.append({"range": {"created_at": rng}})

    body: dict = {
        "from": (page - 1) * size,
        "size": size,
        "query": {"bool": {"must": must or [{"match_all": {}}], "filter": filter_}},
        "sort":  [{"updated_at": {"order": "desc", "missing": "_last"}}, "_score"],
        "_source": {"excludes": ["_raw"]},   # keep the response small
    }
    if facets:
        body["aggs"] = {
            "by_form_code": {"terms": {"field": "form_code", "size": 30}},
            "by_status":    {"terms": {"field": "status",    "size": 20}},
        }

    # ── Execute ────────────────────────────────────────────────────────────
    client = _search.get_client()
    try:
        resp = await client.search(index=_search.index_name("records"), body=body)
    except Exception as e:      # noqa: BLE001
        # Cluster down / index missing / auth error — a clean 503, never a stack.
        raise HTTPException(status_code=503, detail=f"Search unavailable: {type(e).__name__}")

    hits  = resp.get("hits", {})
    total = (hits.get("total") or {}).get("value", 0) if isinstance(hits.get("total"), dict) else hits.get("total", 0)

    items = []
    for h in hits.get("hits", []):
        src = h.get("_source") or {}
        src["_score"] = h.get("_score")
        items.append(src)

    out: dict = {
        "total": total,
        "page":  page,
        "size":  size,
        "items": items,
    }
    if facets:
        aggs = resp.get("aggregations") or {}
        out["facets"] = {
            "form_code": [{"key": b["key"], "count": b["doc_count"]} for b in (aggs.get("by_form_code") or {}).get("buckets", [])],
            "status":    [{"key": b["key"], "count": b["doc_count"]} for b in (aggs.get("by_status")    or {}).get("buckets", [])],
        }
    return out


@router.get("/health")
async def search_health(user = Depends(get_current_user)):
    """Small self-test for the admin panel: is search on, and is the cluster reachable?"""
    if not _search.is_enabled():
        return {"enabled": False}
    try:
        client = _search.get_client()
        info = await client.info()
        return {"enabled": True, "cluster": info.get("cluster_name"), "version": (info.get("version") or {}).get("number")}
    except Exception as e:      # noqa: BLE001
        return {"enabled": True, "reachable": False, "error": type(e).__name__}
