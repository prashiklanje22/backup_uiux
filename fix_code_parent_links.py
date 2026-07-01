"""
Fix orphan child codes in code_master.
Sets code_sub_group_id = parent's code_mst_id for any child record (parent_flag='N')
that currently has code_sub_group_id IS NULL, where the group has exactly one parent header.
"""
import asyncio
import asyncpg

DB = 'postgresql://los_platform_db:los_platform_db@10.200.10.36:5432/los_platform_db'


async def main():
    conn = await asyncpg.connect(DB)

    # Find all header records (the parent per group)
    headers = await conn.fetch(
        """
        SELECT code_mst_id, code_group_id, code_desc
        FROM code_master
        WHERE parent_flag = 'Y' AND identify_code = 0 AND code_group_id IS NOT NULL
        ORDER BY code_group_id
        """
    )

    if not headers:
        print('No group headers found in code_master.')
        await conn.close()
        return

    total_updated = 0

    for h in headers:
        gid   = h['code_group_id']
        pid   = h['code_mst_id']
        gname = h['code_desc']

        # Count orphan children in this group
        count = await conn.fetchval(
            """
            SELECT COUNT(*) FROM code_master
            WHERE code_group_id = $1
              AND parent_flag = 'N'
              AND code_sub_group_id IS NULL
            """,
            gid
        )

        if count == 0:
            print(f'  Group {gid} ({gname}): no orphans — skip')
            continue

        # Show what we'll update
        orphans = await conn.fetch(
            """
            SELECT code_mst_id, code_desc FROM code_master
            WHERE code_group_id = $1
              AND parent_flag = 'N'
              AND code_sub_group_id IS NULL
            ORDER BY code_mst_id
            """,
            gid
        )
        print(f'  Group {gid} ({gname}) — parent id={pid}, fixing {count} orphan(s):')
        for o in orphans:
            print(f'    id={o["code_mst_id"]}  {o["code_desc"]}  -> code_sub_group_id = {pid}')

        await conn.execute(
            """
            UPDATE code_master
            SET code_sub_group_id = $1
            WHERE code_group_id = $2
              AND parent_flag = 'N'
              AND code_sub_group_id IS NULL
            """,
            pid, gid
        )
        total_updated += count

    print(f'\nDone. Updated {total_updated} record(s).')
    await conn.close()


asyncio.run(main())
