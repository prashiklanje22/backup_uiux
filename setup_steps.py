import asyncio
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text

engine = create_async_engine('postgresql+asyncpg://gfp_user:gfp_pass@localhost:5432/gfp_platform_db')

# column_code -> new section_name
UPDATES = {
    # Step "DPO Info", Section "Basic Info"
    'department':    'DPO Info || Basic Info',
    'joining_date':  'DPO Info || Basic Info',
    'designation':   'DPO Info || Basic Info',
    'emp_type':      'DPO Info || Basic Info',
    'gross_salary':  'DPO Info || Basic Info',
    # Step "DPO Info", Section "Employee Details"
    'emp_name':      'DPO Info || Employee Details',
    'emp_email':     'DPO Info || Employee Details',
    'emp_phone':     'DPO Info || Employee Details',
    'emp_gender':    'DPO Info || Employee Details',
    'date_of_birth': 'DPO Info || Employee Details',
    # Step "PPO Detail" (standalone, no sub-section)
    'bank_name':      'PPO Detail',
    'account_number': 'PPO Detail',
    'ifsc_code':      'PPO Detail',
    'pan_number':     'PPO Detail',
}

async def main():
    async with engine.begin() as conn:
        for col_code, section_name in UPDATES.items():
            await conn.execute(text(
                "UPDATE cfg_gen_columns SET section_name=:sn "
                "WHERE column_code=:cc AND table_code='demo_emp_onboarding'"
            ), {'sn': section_name, 'cc': col_code})
            print("  Updated %s -> %r" % (col_code, section_name))
        print("\nAll done.")

    # Verify
    async with engine.connect() as conn:
        r = await conn.execute(text(
            "SELECT column_code, section_name FROM cfg_gen_columns "
            "WHERE table_code='demo_emp_onboarding' ORDER BY order_index"
        ))
        print("\nVerify:")
        for row in r.fetchall():
            d = dict(row._mapping)
            print("  %-25s -> %r" % (d['column_code'], d['section_name']))

asyncio.run(main())
