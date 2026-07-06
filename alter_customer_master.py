import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from sqlalchemy import text

NEW_COLS = [
    ('profile_type_lbl',    'VARCHAR(255)'),
    ('account_tier_lbl',    'VARCHAR(50)'),
    ('zone_id',             'INTEGER'),
    ('zone_contact_person', 'VARCHAR(255)'),
    ('vendor_id',           'INTEGER'),
    ('vendor_phone',        'VARCHAR(50)'),
]

async def main():
    async with AsyncSessionLocal() as db:
        for col_name, pg_type in NEW_COLS:
            await db.execute(text(
                f"ALTER TABLE form_customer_master ADD COLUMN IF NOT EXISTS {col_name} {pg_type}"
            ))
            print(f"  ADD COLUMN {col_name} {pg_type}")
        await db.commit()
        print("Done")

asyncio.run(main())
