"""
Clear code_snippet on profile_type_lbl (make it truly hardcoded, not derived).
Set default_value to a fixed text — change 'Standard Customer' to whatever you need.
"""
import asyncio, sys, os
os.environ['DATABASE_URL'] = 'postgresql+asyncpg://gfp_platform_db:gfp_platform_db@localhost:5432/gfp_platform_db'
sys.path.insert(0, 'D:/claude/gfp/backend')
from app.core.database import AsyncSessionLocal
from sqlalchemy import text

HARDCODED_VALUE = 'Standard Customer'   # <-- change this to whatever text you want

async def main():
    async with AsyncSessionLocal() as db:
        await db.execute(text("""
            UPDATE cfg_gen_columns
               SET code_snippet   = NULL,
                   default_value  = :val
             WHERE table_code = 'customer_master'
               AND column_code = 'profile_type_lbl'
        """), {'val': HARDCODED_VALUE})
        await db.commit()
        print(f"profile_type_lbl -> default_value='{HARDCODED_VALUE}', code_snippet cleared")

asyncio.run(main())
