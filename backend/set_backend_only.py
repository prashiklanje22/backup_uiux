import asyncio
from sqlalchemy import select, text
from app.core.database import AsyncSessionLocal
from app.models.config_models import CfgGenTable

async def main():
    async with AsyncSessionLocal() as db:
        await db.execute(text("UPDATE cfg_gen_tables SET is_backend_only = TRUE WHERE table_code = 'inventory'"))
        await db.commit()
        print('Done')

asyncio.run(main())
