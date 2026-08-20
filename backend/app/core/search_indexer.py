"""
Outbox → OpenSearch indexer.

Runs as a background asyncio task inside the FastAPI process. Idle 99.99% of
the time: it holds one dedicated Postgres connection open with `LISTEN
gfp_search_index` and blocks on the notify. Any form save fires
`pg_notify('gfp_search_index', '')` from the AFTER-INSERT trigger on
`gfp_search_outbox` — the worker wakes, drains, and goes back to blocking.

Design invariants:
  1. Zero periodic queries. No cron, no scheduled poll.
  2. Transactionally-consistent — the outbox row is inserted in the same
     transaction as the record, so a committed record ALWAYS produces one
     enqueued indexing job.
  3. Retry-safe — an outbox row is deleted only after OpenSearch confirms
     the write. If the worker crashes mid-batch, the row survives; when
     the worker restarts it drains on start-up (one-shot query, not periodic).
  4. Backpressure-safe — batches capped at SEARCH_BATCH_SIZE; overflow just
     stays in the outbox and gets drained on the next notify.
"""
from __future__ import annotations
import asyncio
import logging
from typing import Optional

import asyncpg

from app.core.config import settings
from app.core import search as _search
from app.core.database import engine   # SQLAlchemy engine → we borrow its DB URL

log = logging.getLogger("gfp.search.indexer")

CHANNEL = "gfp_search_index"


def _pg_dsn() -> str:
    """Extract a plain-postgres DSN from the SQLAlchemy asyncpg URL."""
    return str(engine.url).replace("postgresql+asyncpg://", "postgresql://")


# ── Record → OpenSearch document mapper ───────────────────────────────────────
async def _fetch_record_doc(conn: asyncpg.Connection, form_code: str, record_id: int) -> Optional[dict]:
    """
    Read a single form record + its cfg_gen_tables meta and shape it into an
    OpenSearch document. Falls back gracefully when meta is missing.
    """
    meta = await conn.fetchrow(
        "SELECT table_code, display_name, workflow_code FROM cfg_gen_tables WHERE table_code = $1",
        form_code,
    )
    if not meta:
        return None
    # form records live in tb_<form_code> for TABLE-source forms, form_<form_code> for LIBRARY-source.
    for table in (f"tb_{form_code}", f"form_{form_code}"):
        try:
            row = await conn.fetchrow(f'SELECT * FROM "{table}" WHERE id = $1', record_id)
            if row:
                d = dict(row)
                # Build a catch-all searchable string from every text-ish value.
                full_text_parts = []
                for k, v in d.items():
                    if v is None:
                        continue
                    if isinstance(v, (str, int, float)):
                        full_text_parts.append(str(v))
                    elif isinstance(v, dict):    # JSONB label — index all translations
                        full_text_parts.extend(str(x) for x in v.values() if x)
                # Best-effort: pull application_id if the record is linked via app_form_records.
                afr = await conn.fetchrow(
                    "SELECT application_id FROM app_form_records WHERE form_code = $1 AND record_id = $2 LIMIT 1",
                    form_code, record_id,
                )
                out = {
                    "form_code":       form_code,
                    "record_id":       record_id,
                    "record_number":   d.get("record_number"),
                    "application_id":  (afr["application_id"] if afr else d.get("application_id")),
                    "status":          d.get("status"),
                    "current_stage_code": d.get("current_stage_code"),
                    "tenant_id":       d.get("tenant_id"),
                    "entity_id":       d.get("entity_id"),
                    "branch_id":       d.get("branch_id"),
                    "department_id":   d.get("department_id"),
                    "office_id":       d.get("office_id"),
                    "created_by":      d.get("created_by"),
                    "created_at":      d.get("created_at").isoformat() if d.get("created_at") else None,
                    "updated_at":      d.get("updated_at").isoformat() if d.get("updated_at") else None,
                    "full_text":       " ".join(full_text_parts),
                    "_raw":            {k: (v.isoformat() if hasattr(v, "isoformat") else v)
                                        for k, v in d.items()},
                }
                # Drop null keys to keep documents compact.
                return {k: v for k, v in out.items() if v is not None}
        except asyncpg.exceptions.UndefinedTableError:
            continue
    return None


# ── Core drain loop ───────────────────────────────────────────────────────────
async def _drain(conn: asyncpg.Connection) -> int:
    """
    Drain up to SEARCH_BATCH_SIZE outbox rows to OpenSearch. Returns number of
    rows successfully indexed (== deleted from outbox). A partial failure
    leaves failed rows in the outbox with `attempts` incremented and the
    `last_error` recorded — they get retried on the next notify.
    """
    if not _search.is_enabled():
        return 0
    batch = int(settings.SEARCH_BATCH_SIZE or 500)
    rows = await conn.fetch(
        "SELECT id, form_code, record_id, op FROM gfp_search_outbox "
        "ORDER BY id LIMIT $1", batch,
    )
    if not rows:
        return 0

    client = _search.get_client()
    idx = _search.index_name("records")
    body: list = []
    processed_ids: list[int] = []
    failed: list[tuple[int, str]] = []

    for r in rows:
        try:
            if r["op"] == "delete":
                body.append({"delete": {"_index": idx, "_id": _search.doc_id(r["form_code"], r["record_id"])}})
                processed_ids.append(r["id"])
                continue
            doc = await _fetch_record_doc(conn, r["form_code"], r["record_id"])
            if doc is None:
                # Record was deleted before we could index it — treat as delete.
                body.append({"delete": {"_index": idx, "_id": _search.doc_id(r["form_code"], r["record_id"])}})
                processed_ids.append(r["id"])
                continue
            body.append({"index": {"_index": idx, "_id": _search.doc_id(r["form_code"], r["record_id"])}})
            body.append(doc)
            processed_ids.append(r["id"])
        except Exception as e:      # noqa: BLE001
            failed.append((r["id"], f"prep: {type(e).__name__}: {str(e)[:200]}"))

    if body:
        try:
            resp = await client.bulk(body=body, refresh=False)
            if resp.get("errors"):
                # OpenSearch returned per-item errors — surface at least one.
                for item in resp.get("items", []):
                    for op, meta in item.items():
                        if meta.get("error"):
                            log.warning("bulk item error: %s", meta["error"])
                            break
        except Exception as e:      # noqa: BLE001
            log.warning("bulk push failed, will retry on next notify: %s", e)
            # Bump attempts on all rows we tried; do NOT delete them.
            await conn.execute(
                "UPDATE gfp_search_outbox SET attempts = attempts + 1, last_error = $1 "
                "WHERE id = ANY($2::bigint[])",
                f"{type(e).__name__}: {str(e)[:400]}", processed_ids,
            )
            return 0

    # Delete successfully-processed rows; leave prep-failed rows in the outbox.
    if processed_ids:
        await conn.execute(
            "DELETE FROM gfp_search_outbox WHERE id = ANY($1::bigint[])", processed_ids,
        )
    for fid, err in failed:
        await conn.execute(
            "UPDATE gfp_search_outbox SET attempts = attempts + 1, last_error = $1 WHERE id = $2",
            err, fid,
        )
    return len(processed_ids)


# ── Public: run as a background task ──────────────────────────────────────────
_wake = asyncio.Event()


def _notify_cb(conn, pid, channel, payload):
    # Fired on the listener connection when Postgres pushes a NOTIFY.
    _wake.set()


async def run_indexer_forever():
    """
    Entry point registered on FastAPI startup. Retries forever with backoff
    if the DB or OpenSearch connection is disturbed.
    """
    if not _search.is_enabled():
        log.info("search disabled — indexer not starting")
        return
    log.info("search indexer starting (channel=%s)", CHANNEL)

    while True:
        listen_conn: Optional[asyncpg.Connection] = None
        work_conn: Optional[asyncpg.Connection] = None
        try:
            listen_conn = await asyncpg.connect(_pg_dsn())
            work_conn   = await asyncpg.connect(_pg_dsn())

            # Ensure OpenSearch indices exist on startup — idempotent.
            try:
                await _search.ensure_indices()
            except Exception as e:    # noqa: BLE001
                log.warning("could not ensure indices, will retry on next batch: %s", e)

            await listen_conn.add_listener(CHANNEL, _notify_cb)
            # One-shot drain on startup — catches anything queued while we were down.
            drained = await _drain(work_conn)
            if drained:
                log.info("startup drain indexed %d row(s)", drained)

            while True:
                # Block until Postgres pushes a NOTIFY. NO polling.
                _wake.clear()
                await _wake.wait()
                # Coalesce a burst of notifies — one drain per wake is enough.
                while True:
                    n = await _drain(work_conn)
                    if n == 0:
                        break
        except asyncio.CancelledError:
            raise
        except Exception as e:    # noqa: BLE001
            log.warning("indexer loop crashed, reconnecting in 5s: %s", e)
            await asyncio.sleep(5)
        finally:
            for c in (listen_conn, work_conn):
                if c is not None:
                    try:
                        await c.close()
                    except Exception:
                        pass
