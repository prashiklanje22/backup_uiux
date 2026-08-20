"""
One-shot backfill: enqueue every existing form record for indexing.

Runs on demand — NEVER scheduled. Use when:
  * Turning search on for the first time on an existing deployment.
  * Adding a new form and you want its historical records searchable.
  * Recovering from an accidental purge of `gfp_records`.

It only WRITES to the outbox table; the LISTEN worker inside the running
backend picks up the notifies and pushes to OpenSearch as usual — same path
as every day-to-day save. This means the backfill benefits from all the
retry / batching / mapping code in the worker without duplicating it.

Usage (from backend/, with venv + DATABASE_URL of the target environment):
    python scripts/opensearch_backfill.py                 # every active, non-LINES form
    python scripts/opensearch_backfill.py --form bill     # just one form
    python scripts/opensearch_backfill.py --purge bill    # queue deletes for every record in bill
"""
from __future__ import annotations
import argparse
import asyncio
import os
import sys

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _BACKEND_DIR)
os.chdir(_BACKEND_DIR)

from sqlalchemy import text
from app.core.database import AsyncSessionLocal


async def _forms_to_process(db, only: str | None) -> list[str]:
    q = text(
        "SELECT table_code FROM cfg_gen_tables "
        "WHERE is_generated = true AND is_active = true "
        "  AND (form_type IS NULL OR form_type <> 'LINES') "
        "  AND ($1::text IS NULL OR table_code = $1) "
        "ORDER BY module_code, order_index"
    )
    # asyncpg-style params — SQLAlchemy re-binds. For portability we split.
    if only:
        rows = (await db.execute(text(
            "SELECT table_code FROM cfg_gen_tables WHERE is_generated=true AND is_active=true "
            "AND (form_type IS NULL OR form_type<>'LINES') AND table_code=:c "
            "ORDER BY module_code, order_index"
        ), {"c": only})).all()
    else:
        rows = (await db.execute(text(
            "SELECT table_code FROM cfg_gen_tables WHERE is_generated=true AND is_active=true "
            "AND (form_type IS NULL OR form_type<>'LINES') "
            "ORDER BY module_code, order_index"
        ))).all()
    return [r[0] for r in rows]


async def _table_name(db, form_code: str) -> str | None:
    """
    Figure out which physical table holds this form's rows. Try tb_<code>
    then form_<code>; return None if neither exists.
    """
    for prefix in ("tb_", "form_"):
        exists = (await db.execute(text(
            "SELECT 1 FROM information_schema.tables WHERE table_name = :t"
        ), {"t": f"{prefix}{form_code}"})).scalar()
        if exists:
            return f"{prefix}{form_code}"
    return None


async def _enqueue(db, form_code: str, op: str) -> int:
    """Enqueue every record's id from the form's physical table into the outbox."""
    tbl = await _table_name(db, form_code)
    if not tbl:
        print(f"  SKIP {form_code}: no physical table found")
        return 0
    # Single INSERT ... SELECT so it's one statement, one transaction, one notify.
    n = (await db.execute(text(
        f'INSERT INTO gfp_search_outbox (form_code, record_id, op) '
        f'SELECT :fc, id, :op FROM "{tbl}"'
    ), {"fc": form_code, "op": op})).rowcount
    await db.commit()
    return n or 0


async def main():
    ap = argparse.ArgumentParser(description="One-shot OpenSearch backfill via outbox.")
    ap.add_argument("--form", help="Only backfill this table_code", default=None)
    ap.add_argument("--purge", help="Enqueue deletes for every record in this table_code",
                    default=None)
    args = ap.parse_args()

    async with AsyncSessionLocal() as db:
        if args.purge:
            n = await _enqueue(db, args.purge, "delete")
            print(f"purge: enqueued {n} deletes for {args.purge}")
            return
        forms = await _forms_to_process(db, args.form)
        total = 0
        for fc in forms:
            n = await _enqueue(db, fc, "upsert")
            print(f"  OK   {fc}: enqueued {n}")
            total += n
        print(f"=== enqueued {total} record(s) across {len(forms)} form(s) ===")
        print("Next: the running backend's LISTEN worker will drain the outbox.")
        print("      Watch: SELECT COUNT(*) FROM gfp_search_outbox;")


if __name__ == "__main__":
    asyncio.run(main())
