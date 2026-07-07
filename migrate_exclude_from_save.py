import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from sqlalchemy import text

async def main():
    async with AsyncSessionLocal() as db:
        await db.execute(text(
            "ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS exclude_from_save BOOLEAN DEFAULT FALSE"
        ))
        await db.commit()
        print("Done: exclude_from_save column added")

asyncio.run(main())
