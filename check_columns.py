import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from sqlalchemy import text

async def main():
    async with AsyncSessionLocal() as db:
        r = await db.execute(text(
            "SELECT column_code, show_in_form, group_code, group_label, sub_width, order_index "
            "FROM cfg_gen_columns WHERE table_code='customer_master' ORDER BY order_index"
        ))
        for row in r.fetchall():
            print(row)

asyncio.run(main())
