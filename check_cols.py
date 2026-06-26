import asyncio
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text

engine = create_async_engine('postgresql+asyncpg://gfp_user:gfp_pass@localhost:5432/gfp_platform_db')

async def main():
    async with engine.connect() as conn:
        r = await conn.execute(text(
            "SELECT id, column_code, column_label, section_name, order_index "
            "FROM cfg_gen_columns WHERE table_code='demo_emp_onboarding' ORDER BY order_index"
        ))
        rows = r.fetchall()
        print("Columns:")
        for row in rows:
            d = dict(row._mapping)
            print("  id=%-4s order=%-3s code=%-25s section=%r" % (
                d['id'], d['order_index'], d['column_code'], d['section_name']))

asyncio.run(main())
