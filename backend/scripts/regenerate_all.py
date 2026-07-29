"""Regenerate ALL forms for the current database as TypeScript.

Run this on any environment (server) AFTER deploying new code, against that
environment's own DB — generated files are per-database build artifacts and must
be produced locally, not pulled from git.

What it does:
  1. Sweeps any stale old-extension generated files (.jsx/.js/routes.jsx) so there
     are no .jsx/.tsx collisions.
  2. Regenerates every active, generated, non-LINES form via generate_table()
     (child/LINES tables are regenerated automatically by their parent HEAD form).
     The engine emits .tsx/.ts and drops stale old-extension siblings.
  3. Prints a summary and confirms no .jsx/.js remain.

Usage (from backend/, with the venv + DATABASE_URL of the target environment):
    python scripts/regenerate_all.py
Then rebuild the frontend:  cd ../frontend && npm ci && npm run build
"""
import asyncio
import os
import sys

# Make this runnable from any directory: put backend/ on sys.path (so `app`
# imports) and chdir into it (so the app's .env / relative paths resolve).
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _BACKEND_DIR)
os.chdir(_BACKEND_DIR)

from sqlalchemy import select
from app.core.database import AsyncSessionLocal
from app.generator.engine import generate_table, FRONTEND_DIR
from app.models.config_models import CfgGenTable


def _sweep_stale():
    """Delete pre-TypeScript generated files so no .jsx/.tsx collision remains."""
    removed = 0
    pages = FRONTEND_DIR / "pages"
    services = FRONTEND_DIR / "services"
    for d, patterns in ((pages, ("*.jsx", "*.js")), (services, ("*.js",))):
        if d.exists():
            for pat in patterns:
                for f in d.glob(pat):
                    f.unlink(); removed += 1
    old_routes = FRONTEND_DIR / "routes.jsx"
    if old_routes.exists():
        old_routes.unlink(); removed += 1
    return removed


async def main():
    swept = _sweep_stale()
    print(f"swept {swept} stale .jsx/.js generated file(s)")
    async with AsyncSessionLocal() as db:
        rows = (await db.execute(
            select(CfgGenTable.table_code, CfgGenTable.form_type)
            .where(CfgGenTable.is_generated == True,        # noqa: E712
                   CfgGenTable.form_type != 'LINES')
            .order_by(CfgGenTable.module_code, CfgGenTable.order_index)
        )).all()
        ok, bad = [], []
        for code, ftype in rows:
            try:
                r = await generate_table(code, db)
                (ok if r.get("success") else bad).append((code, ftype, r.get("error")))
            except Exception as e:  # noqa: BLE001
                bad.append((code, ftype, str(e)[:160]))
        print(f"=== regenerated {len(ok)} ok, {len(bad)} failed (of {len(rows)}) ===")
        for c, f, _ in ok:
            print(f"  OK   [{f}] {c}")
        for c, f, err in bad:
            print(f"  FAIL [{f}] {c} :: {err}")

    # sanity: no .jsx/.js should remain
    leftover_jsx = list((FRONTEND_DIR / "pages").glob("*.jsx")) if (FRONTEND_DIR / "pages").exists() else []
    leftover_js = list((FRONTEND_DIR / "services").glob("*.js")) if (FRONTEND_DIR / "services").exists() else []
    tsx = len(list((FRONTEND_DIR / "pages").glob("*.tsx"))) if (FRONTEND_DIR / "pages").exists() else 0
    print(f"generated tree: {tsx} .tsx pages; leftover .jsx/.js: {len(leftover_jsx) + len(leftover_js)}")
    if leftover_jsx or leftover_js:
        print("  WARNING leftover:", [p.name for p in leftover_jsx + leftover_js])
    print("Next: cd ../frontend && npm ci && npm run build")


if __name__ == "__main__":
    asyncio.run(main())
