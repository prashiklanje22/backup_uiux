import asyncio
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text

engine = create_async_engine('postgresql+asyncpg://gfp_user:gfp_pass@localhost:5432/gfp_platform_db')

async def main():
    async with engine.connect() as conn:
        r = await conn.execute(text(
            "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name"
        ))
        for row in r.fetchall():
            print(row[0])

asyncio.run(main())
