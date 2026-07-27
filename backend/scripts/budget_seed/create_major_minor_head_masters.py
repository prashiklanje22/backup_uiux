"""Create two custom masters (Master Hub): Major Head + Minor Head.
- major_heads  → master_major_heads : code 3 chars starting '110'
- minor_heads  → master_minor_heads : code starting '01', with a Major Head dropdown (FK)
Both appear as their own CRUD forms in Master Hub. Built on local gfp_db."""
import asyncio
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

BASE_TABLE = """
    CREATE TABLE IF NOT EXISTS {table} (
        id          SERIAL PRIMARY KEY,
        code        VARCHAR(50)  UNIQUE NOT NULL,
        name        VARCHAR(200) NOT NULL,
        description TEXT,
        is_active   BOOLEAN DEFAULT TRUE,
        created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        tenant_id   INTEGER, entity_id INTEGER, branch_id INTEGER,
        created_by  INTEGER, updated_by INTEGER,
        updated_at  TIMESTAMP WITH TIME ZONE
    )"""

async def ensure_master(db, code, name, table, desc):
    exists = (await db.execute(text("SELECT 1 FROM cfg_custom_masters WHERE master_code=:c"), {"c": code})).scalar()
    await db.execute(text(BASE_TABLE.format(table=table)))
    if not exists:
        await db.execute(text("""INSERT INTO cfg_custom_masters (master_code, master_name, table_name, description, module_code, is_active)
            VALUES (:c,:n,:t,:d,'BUDGET',TRUE)"""), {"c": code, "n": name, "t": table, "d": desc})

async def add_check(db, table, name, expr):
    try:
        await db.execute(text(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({expr})")); await db.commit()
    except Exception:
        await db.rollback()

async def add_fk_column(db, master_code, table, col, label, ref_table):
    # physical column + FK constraint
    await db.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} INTEGER"))
    try:
        await db.execute(text(f"ALTER TABLE {table} ADD CONSTRAINT fk_{table}_{col} FOREIGN KEY ({col}) REFERENCES {ref_table}(id) ON DELETE SET NULL"))
    except Exception:
        pass
    # registry column (drives the CRUD dropdown)
    ex = (await db.execute(text("SELECT 1 FROM cfg_custom_master_columns WHERE master_code=:m AND column_code=:c"), {"m": master_code, "c": col})).scalar()
    if not ex:
        await db.execute(text("""INSERT INTO cfg_custom_master_columns
            (master_code, column_code, column_label, column_type, is_required, order_index, is_foreign_key, fk_ref_table, fk_ref_column)
            VALUES (:m,:c,:l,'INTEGER',TRUE,1,TRUE,:rt,'id')"""),
            {"m": master_code, "c": col, "l": label, "rt": ref_table})

async def main():
    async with AsyncSessionLocal() as db:
        # 1. Major Head master
        await ensure_master(db, "major_heads", "Major Head", "master_major_heads",
                             "Major heads of account (3-char code, prefix 110).")
        await db.commit()
        await add_check(db, "master_major_heads", "ck_major_head_code", "char_length(code) = 3 AND code LIKE '110%'")

        # 2. Minor Head master + Major Head dropdown (FK)
        await ensure_master(db, "minor_heads", "Minor Head", "master_minor_heads",
                            "Minor heads of account (code prefix 01), each mapped to a Major head.")
        await db.commit()
        await add_check(db, "master_minor_heads", "ck_minor_head_code", "code LIKE '01%'")
        await add_fk_column(db, "minor_heads", "master_minor_heads", "major_head_id", "Major Head", "master_major_heads")
        await db.commit()

        # 3. Sample rows (demonstrate the dropdown + CHECKs)
        await db.execute(text("INSERT INTO master_major_heads (code,name,is_active) VALUES ('110','General Administration',TRUE) ON CONFLICT (code) DO NOTHING"))
        await db.commit()
        mid = (await db.execute(text("SELECT id FROM master_major_heads WHERE code='110'"))).scalar()
        for code, name in [("01", "Salaries"), ("0102", "Office Expenses")]:
            await db.execute(text("INSERT INTO master_minor_heads (code,name,major_head_id,is_active) VALUES (:c,:n,:m,TRUE) ON CONFLICT (code) DO NOTHING"),
                             {"c": code, "n": name, "m": mid})
        await db.commit()

        # 4. verify
        print("=== MAJOR/MINOR HEAD MASTERS ===")
        for m in (await db.execute(text("SELECT master_code, master_name, table_name FROM cfg_custom_masters WHERE master_code IN ('major_heads','minor_heads') ORDER BY master_code"))).mappings():
            print(" master:", dict(m))
        cols = (await db.execute(text("SELECT column_code, column_label, is_foreign_key, fk_ref_table FROM cfg_custom_master_columns WHERE master_code='minor_heads'"))).mappings().all()
        print(" minor extra columns:", [dict(c) for c in cols])
        maj = (await db.execute(text("SELECT code,name FROM master_major_heads ORDER BY code"))).fetchall()
        minr = (await db.execute(text("SELECT m.code, m.name, j.code major FROM master_minor_heads m LEFT JOIN master_major_heads j ON j.id=m.major_head_id ORDER BY m.code"))).fetchall()
        print(" major rows:", [tuple(x) for x in maj])
        print(" minor rows (code,name,major):", [tuple(x) for x in minr])
        # CHECK enforcement proof
        for tbl, bad in [("master_major_heads", "999"), ("master_minor_heads", "99")]:
            try:
                await db.execute(text(f"INSERT INTO {tbl} (code,name) VALUES (:c,'bad')"), {"c": bad}); await db.commit()
                print(f" CHECK on {tbl}: FAILED to block '{bad}' (bad)")
            except Exception:
                await db.rollback(); print(f" CHECK on {tbl}: blocked invalid code '{bad}' OK")

asyncio.run(main())
