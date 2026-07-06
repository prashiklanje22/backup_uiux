import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from app.generator.engine import generate_table
from sqlalchemy import text

async def main():
    async with AsyncSessionLocal() as db:
        result = await generate_table('customer_master', db)
        print("Generated files:")
        for f in result.get('files', []):
            print(f"  {f}")
        print("Done")

asyncio.run(main())
