import asyncio
import re
import asyncpg

DB = 'postgresql://los_platform_db:los_platform_db@10.200.10.36:5432/los_platform_db'
PATTERN = r'[^a-z0-9_]'

async def main():
    conn = await asyncpg.connect(DB)

    rows = await conn.fetch(
        "SELECT id, table_code, column_code FROM cfg_gen_columns WHERE column_code ~ $1 ORDER BY table_code",
        PATTERN
    )

    if not rows:
        print('No unsanitized column codes found.')
        await conn.close()
        return

    print(f'Found {len(rows)} bad column codes:')
    for r in rows:
        clean = re.sub(PATTERN, '_', r['column_code'].lower())
        print(f'  id={r["id"]}  table={r["table_code"]}  {r["column_code"]}  ->  {clean}')

    for r in rows:
        clean = re.sub(PATTERN, '_', r['column_code'].lower())
        await conn.execute(
            "UPDATE cfg_gen_columns SET column_code = $1 WHERE id = $2",
            clean, r['id']
        )
        print(f'  Updated id={r["id"]}: {r["column_code"]} -> {clean}')

    print('Done.')
    await conn.close()

asyncio.run(main())
