"""Insert missing Object Head records into master_object_heads (local DB via .env).
Matches existing rows by name (case-insensitive, trimmed); inserts only the rest,
assigning sequential OBJnn codes after the current maximum."""
import asyncio
from sqlalchemy import text
from app.core.database import AsyncSessionLocal

NAMES = [
    "Salaries", "Dearness Allowance", "House Rent Allowance", "Medical Reimbursement",
    "Travel Expenses", "Office Expenses", "Stationery", "Printing", "Computer Equipment",
    "Furniture", "Electricity Charges", "Water Charges", "Telephone", "Internet",
    "Vehicle Maintenance", "Fuel", "Machinery", "Repairs & Maintenance", "Medicines",
    "Laboratory Chemicals", "Veterinary Medicines", "Vaccines", "Animal Feed",
    "Livestock Purchase", "Scholarships", "Grants-in-Aid", "Subsidies", "Pension",
    "Interest", "Capital Works", "Building Construction", "Road Construction",
    "Bridge Construction", "Irrigation Works", "IT Infrastructure", "Software",
    "Cloud Services", "Consultancy", "Professional Services", "Outsourcing",
    "Security Services", "Cleaning Services", "Public Awareness", "Research", "Training",
    "Books & Journals", "Sports Equipment", "Disaster Relief", "Plantation", "Miscellaneous",
]


async def main():
    async with AsyncSessionLocal() as db:
        existing = (await db.execute(text("SELECT code, name FROM master_object_heads"))).mappings().all()
        existing_names = {r["name"].strip().lower() for r in existing}
        # next code number from OBJnn
        max_n = 0
        for r in existing:
            c = (r["code"] or "").upper()
            if c.startswith("OBJ") and c[3:].isdigit():
                max_n = max(max_n, int(c[3:]))

        inserted, skipped, n = [], [], max_n
        for name in NAMES:
            if name.strip().lower() in existing_names:
                skipped.append(name)
                continue
            n += 1
            code = f"OBJ{n:02d}"
            await db.execute(text(
                "INSERT INTO master_object_heads (code, name, is_active) "
                "VALUES (:c, :n, TRUE) ON CONFLICT DO NOTHING"
            ), {"c": code, "n": name})
            inserted.append((code, name))
            existing_names.add(name.strip().lower())
        await db.commit()

        print(f"=== SKIPPED (already present): {len(skipped)} ===")
        for s in skipped:
            print("  -", s)
        print(f"=== INSERTED: {len(inserted)} ===")
        for c, nm in inserted:
            print(f"  {c}  {nm}")
        total = (await db.execute(text("SELECT COUNT(*) FROM master_object_heads"))).scalar()
        print(f"=== master_object_heads total rows now: {total} ===")


asyncio.run(main())
