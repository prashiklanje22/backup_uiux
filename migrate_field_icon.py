import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from sqlalchemy import text

async def main():
    async with AsyncSessionLocal() as db:
        # Add field_icon column
        await db.execute(text(
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS field_icon VARCHAR(50)"
        ))
        # Set Tag icon + exclude_from_save on the profile display group
        await db.execute(text("""
            UPDATE cfg_gen_columns
               SET field_icon       = 'Tag',
                   exclude_from_save = true
             WHERE table_code   = 'customer_master'
               AND column_code  = 'profile_type_lbl'
        """))
        await db.execute(text("""
            UPDATE cfg_gen_columns
               SET exclude_from_save = true
             WHERE table_code   = 'customer_master'
               AND column_code  = 'account_tier_lbl'
        """))
        await db.commit()
        print("Done: field_icon column added, profile_type_lbl updated with Tag icon + exclude_from_save")

asyncio.run(main())
