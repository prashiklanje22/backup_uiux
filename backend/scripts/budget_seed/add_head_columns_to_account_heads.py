"""Add Major Head + Minor Head dropdowns (and companion code columns) to the
account_heads custom master. The FK columns save the id; the CRUD auto-fills the
companion <base>_code column with the selected record's code on select."""
import asyncio
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

MASTER = "account_heads"
TABLE  = "master_account_heads"

# (column_code, label, is_fk, fk_ref_table, order_index)
COLS = [
    ("major_head_id",   "Major Head", True,  "master_major_heads", 10),
    ("major_head_code", "Major Head Code", False, None, 11),
    ("minor_head_id",   "Minor Head", True,  "master_minor_heads", 12),
    ("minor_head_code", "Minor Head Code", False, None, 13),
    # Combined code: "<major head code>-<minor head code>-<account head code>" (auto-built in the form)
    ("full_head_code",  "Full Head Code (Major-Minor-Account)", False, None, 14),
]

async def _try(db, sql, params=None):
    """Run one statement in its own savepoint so a failure (e.g. constraint exists) doesn't abort the rest."""
    try:
        await db.execute(text(sql), params or {}); await db.commit()
    except Exception:
        await db.rollback()

async def main():
    async with AsyncSessionLocal() as db:
        for col, label, is_fk, ref, idx in COLS:
            sqltype = "INTEGER" if is_fk else "VARCHAR(50)"
            await _try(db, f"ALTER TABLE {TABLE} ADD COLUMN IF NOT EXISTS {col} {sqltype}")
            if is_fk:
                await _try(db, f"ALTER TABLE {TABLE} ADD CONSTRAINT fk_{TABLE}_{col} FOREIGN KEY ({col}) REFERENCES {ref}(id) ON DELETE SET NULL")
            ex = (await db.execute(text("SELECT 1 FROM cfg_custom_master_columns WHERE master_code=:m AND column_code=:c"), {"m": MASTER, "c": col})).scalar()
            if not ex:
                await _try(db, """INSERT INTO cfg_custom_master_columns
                    (master_code, column_code, column_label, column_type, is_required, order_index, is_foreign_key, fk_ref_table, fk_ref_column)
                    VALUES (:m,:c,:l,:ct,FALSE,:idx,:fk,:rt,:rc)""",
                    {"m": MASTER, "c": col, "l": label, "ct": ("INTEGER" if is_fk else "TEXT"),
                     "idx": idx, "fk": is_fk, "rt": ref, "rc": ("id" if is_fk else None)})
        cols = (await db.execute(text("SELECT column_code, column_label, is_foreign_key, fk_ref_table FROM cfg_custom_master_columns WHERE master_code=:m ORDER BY order_index"), {"m": MASTER})).mappings().all()
        print("account_heads extra columns:")
        for c in cols: print("  ", dict(c))

asyncio.run(main())
