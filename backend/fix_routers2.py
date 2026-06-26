import asyncio
from app.generator.engine import generate_table

FORMS = [
    'budget_allocation','budget_control_rule','budget_distribution',
    'budget_estimate','budget_freeze','budget_reappropriation',
    'budget_supplementary','budget_surrender','form_sanction_request',
    'purchase_order','purchase_order_lines',
]

async def main():
    from app.core.database import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        for fc in FORMS:
            r = await generate_table(fc, db)
            ok = not r.get('errors')
            print(fc, 'OK' if ok else str(r.get('errors')))

asyncio.run(main())
