"""Regenerate every HEAD_LINES + BATCH_GRID form after the B7 template fixes."""
import asyncio
from sqlalchemy import select
from app.core.database import AsyncSessionLocal
from app.generator.engine import generate_table
from app.models.config_models import CfgGenTable


async def main():
    async with AsyncSessionLocal() as db:
        rows = (await db.execute(
            select(CfgGenTable.table_code, CfgGenTable.form_type)
            .where(CfgGenTable.form_type.in_(['HEAD_LINES', 'BATCH_GRID']))
        )).all()
        print(f"Forms to regenerate: {len(rows)}")
        ok, bad = [], []
        for code, ftype in rows:
            try:
                res = await generate_table(code, db)
                (ok if res.get("success") else bad).append((code, ftype, res.get("error")))
            except Exception as e:
                bad.append((code, ftype, str(e)[:120]))
        for c, f, _ in ok:
            print(f"  OK   [{f}] {c}")
        for c, f, err in bad:
            print(f"  FAIL [{f}] {c} :: {err}")
        print(f"\n=== {len(ok)} ok, {len(bad)} failed ===")


asyncio.run(main())
