"""
Master Data CRUD — Financial Years, Departments, Offices, Budget Heads
"""
from __future__ import annotations
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from datetime import date
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.org_models import FinancialYear, Department, Office, BudgetHead, Country, State, City, TCode

router = APIRouter(prefix="/master-crud", tags=["Master CRUD"])


# ══════════════════════════════════════════════════════════════════════════════
# FINANCIAL YEARS
# ══════════════════════════════════════════════════════════════════════════════

class FinancialYearIn(BaseModel):
    year_code:  str
    year_name:  str
    start_date: date
    end_date:   date
    is_current: bool = False
    status:     str  = "OPEN"


@router.get("/financial-years")
async def list_financial_years(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(select(FinancialYear).order_by(FinancialYear.year_code.desc()))
    return [_fy(r) for r in result.scalars().all()]


@router.post("/financial-years", status_code=201)
async def create_financial_year(payload: FinancialYearIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    if payload.is_current:
        await db.execute(update(FinancialYear).values(is_current=False))
    row = FinancialYear(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _fy(row)


@router.put("/financial-years/{id}")
async def update_financial_year(id: int, payload: FinancialYearIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(FinancialYear, id, db)
    if payload.is_current:
        await db.execute(update(FinancialYear).where(FinancialYear.id != id).values(is_current=False))
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _fy(row)


@router.delete("/financial-years/{id}", status_code=204)
async def delete_financial_year(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(FinancialYear, id, db)
    await db.delete(row)
    await db.commit()


def _fy(r):
    return {"id": r.id, "year_code": r.year_code, "year_name": r.year_name,
            "start_date": r.start_date.isoformat(), "end_date": r.end_date.isoformat(),
            "is_current": r.is_current, "status": r.status}


# ══════════════════════════════════════════════════════════════════════════════
# DEPARTMENTS
# ══════════════════════════════════════════════════════════════════════════════

class DepartmentIn(BaseModel):
    dept_code:              str
    dept_name:              str
    description:            Optional[str] = None
    parent_department_id:   Optional[int] = None
    head_office_id:         Optional[int] = None
    accounting_entity_flag: bool = False
    workflow_enabled:       bool = True
    is_active:              bool = True


@router.get("/departments")
async def list_departments(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(select(Department).order_by(Department.dept_name))
    return [_dept(r) for r in result.scalars().all()]


@router.post("/departments", status_code=201)
async def create_department(payload: DepartmentIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = Department(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _dept(row)


@router.put("/departments/{id}")
async def update_department(id: int, payload: DepartmentIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(Department, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _dept(row)


@router.delete("/departments/{id}", status_code=204)
async def delete_department(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(Department, id, db)
    await db.delete(row)
    await db.commit()


def _dept(r):
    return {"id": r.id, "dept_code": r.dept_code, "dept_name": r.dept_name,
            "description": r.description,
            "parent_department_id": r.parent_department_id,
            "head_office_id": r.head_office_id,
            "accounting_entity_flag": r.accounting_entity_flag,
            "workflow_enabled": r.workflow_enabled,
            "is_active": r.is_active}


# ══════════════════════════════════════════════════════════════════════════════
# BUDGET HEADS
# ══════════════════════════════════════════════════════════════════════════════

class BudgetHeadIn(BaseModel):
    head_code:      str
    head_name:      str
    head_type:      Optional[str] = "EXPENDITURE"
    parent_head_id: Optional[int] = None
    is_active:      bool = True


@router.get("/budget-heads")
async def list_budget_heads(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(select(BudgetHead).order_by(BudgetHead.head_code))
    return [_bh(r) for r in result.scalars().all()]


@router.post("/budget-heads", status_code=201)
async def create_budget_head(payload: BudgetHeadIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = BudgetHead(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _bh(row)


@router.put("/budget-heads/{id}")
async def update_budget_head(id: int, payload: BudgetHeadIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(BudgetHead, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _bh(row)


@router.delete("/budget-heads/{id}", status_code=204)
async def delete_budget_head(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(BudgetHead, id, db)
    await db.delete(row)
    await db.commit()


def _bh(r):
    return {"id": r.id, "head_code": r.head_code, "head_name": r.head_name,
            "head_type": r.head_type, "parent_head_id": r.parent_head_id, "is_active": r.is_active}


# ══════════════════════════════════════════════════════════════════════════════
# OFFICES
# ══════════════════════════════════════════════════════════════════════════════

class OfficeIn(BaseModel):
    office_code:     str
    office_name:     str
    office_type:     Optional[str] = None
    parent_office_id: Optional[int] = None
    department_id:   Optional[int] = None
    ddo_code:        Optional[str] = None
    treasury_unit:   Optional[str] = None
    address:         Optional[str] = None
    district:        Optional[str] = None
    pin_code:        Optional[str] = None
    is_active:       bool = True


@router.get("/offices")
async def list_offices(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(select(Office).order_by(Office.office_name))
    return [_office(r) for r in result.scalars().all()]


@router.post("/offices", status_code=201)
async def create_office(payload: OfficeIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = Office(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _office(row)


@router.put("/offices/{id}")
async def update_office(id: int, payload: OfficeIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(Office, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _office(row)


@router.delete("/offices/{id}", status_code=204)
async def delete_office(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(Office, id, db)
    await db.delete(row)
    await db.commit()


def _office(r):
    return {"id": r.id, "office_code": r.office_code, "office_name": r.office_name,
            "office_type": r.office_type, "parent_office_id": r.parent_office_id,
            "department_id": r.department_id,
            "ddo_code": r.ddo_code, "treasury_unit": r.treasury_unit,
            "address": r.address, "district": r.district, "pin_code": r.pin_code,
            "is_active": r.is_active}


# ══════════════════════════════════════════════════════════════════════════════
# COUNTRIES
# ══════════════════════════════════════════════════════════════════════════════

class CountryIn(BaseModel):
    country_code: str
    country_name: str
    is_active:    bool = True


@router.get("/countries")
async def list_countries(db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    result = await db.execute(select(Country).order_by(Country.country_name))
    return [_country(r) for r in result.scalars().all()]


@router.post("/countries", status_code=201)
async def create_country(payload: CountryIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = Country(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _country(row)


@router.put("/countries/{id}")
async def update_country(id: int, payload: CountryIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(Country, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _country(row)


@router.delete("/countries/{id}", status_code=204)
async def delete_country(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(Country, id, db)
    await db.delete(row)
    await db.commit()


def _country(r):
    return {"id": r.id, "country_code": r.country_code, "country_name": r.country_name, "is_active": r.is_active}


# ══════════════════════════════════════════════════════════════════════════════
# STATES
# ══════════════════════════════════════════════════════════════════════════════

class StateIn(BaseModel):
    state_code:  str
    state_name:  str
    country_id:  Optional[int] = None
    is_active:   bool = True


@router.get("/states")
async def list_states(
    country_id: Optional[int] = Query(None),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    q = select(State).order_by(State.state_name)
    if country_id:
        q = q.where(State.country_id == country_id)
    result = await db.execute(q)
    return [_state(r) for r in result.scalars().all()]


@router.post("/states", status_code=201)
async def create_state(payload: StateIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = State(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _state(row)


@router.put("/states/{id}")
async def update_state(id: int, payload: StateIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(State, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _state(row)


@router.delete("/states/{id}", status_code=204)
async def delete_state(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(State, id, db)
    await db.delete(row)
    await db.commit()


def _state(r):
    return {"id": r.id, "state_code": r.state_code, "state_name": r.state_name,
            "country_id": r.country_id, "is_active": r.is_active}


# ══════════════════════════════════════════════════════════════════════════════
# CITIES
# ══════════════════════════════════════════════════════════════════════════════

class CityIn(BaseModel):
    city_name:  str
    city_code:  Optional[str] = None
    state_id:   Optional[int] = None
    is_active:  bool = True


@router.get("/cities")
async def list_cities(
    state_id:   Optional[int] = Query(None),
    country_id: Optional[int] = Query(None),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    q = select(City).order_by(City.city_name)
    if state_id:
        q = q.where(City.state_id == state_id)
    elif country_id:
        # filter cities via their state's country
        q = q.where(City.state_id.in_(
            select(State.id).where(State.country_id == country_id)
        ))
    result = await db.execute(q)
    return [_city(r) for r in result.scalars().all()]


@router.post("/cities", status_code=201)
async def create_city(payload: CityIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = City(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _city(row)


@router.put("/cities/{id}")
async def update_city(id: int, payload: CityIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(City, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _city(row)


@router.delete("/cities/{id}", status_code=204)
async def delete_city(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(City, id, db)
    await db.delete(row)
    await db.commit()


def _city(r):
    return {"id": r.id, "city_name": r.city_name, "city_code": r.city_code,
            "state_id": r.state_id, "is_active": r.is_active}


# ══════════════════════════════════════════════════════════════════════════════
# TRANSACTION TYPE CODES (T-CODE)
# ══════════════════════════════════════════════════════════════════════════════

class TCodeIn(BaseModel):
    tenant_id:           Optional[int]  = None
    entity_id:           Optional[int]  = None
    trans_type_code:     str
    trans_type_name:     str
    trans_nature:        str
    module_name:         str
    inventory_effect:    str            = "NONE"
    accounting_effect:   bool           = False
    document_flow_stage: Optional[str]  = None
    source_party_type:   Optional[str]  = None
    requires_approval:   bool           = True
    requires_reference:  bool           = False
    is_active:           bool           = True


@router.get("/t-codes")
async def list_t_codes(
    module_name: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    q = select(TCode).order_by(TCode.module_name, TCode.trans_type_code)
    if module_name:
        q = q.where(TCode.module_name == module_name)
    result = await db.execute(q)
    return [_tcode(r) for r in result.scalars().all()]


@router.post("/t-codes", status_code=201)
async def create_t_code(payload: TCodeIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = TCode(**payload.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _tcode(row)


@router.put("/t-codes/{id}")
async def update_t_code(id: int, payload: TCodeIn, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(TCode, id, db)
    for k, v in payload.model_dump().items():
        setattr(row, k, v)
    await db.commit()
    await db.refresh(row)
    return _tcode(row)


@router.delete("/t-codes/{id}", status_code=204)
async def delete_t_code(id: int, db: AsyncSession = Depends(get_db), user=Depends(get_current_user)):
    row = await _get_or_404(TCode, id, db)
    await db.delete(row)
    await db.commit()


def _tcode(r):
    return {
        "id":                  r.id,
        "tenant_id":           r.tenant_id,
        "entity_id":           r.entity_id,
        "trans_type_code":     r.trans_type_code,
        "trans_type_name":     r.trans_type_name,
        "trans_nature":        r.trans_nature,
        "module_name":         r.module_name,
        "inventory_effect":    r.inventory_effect,
        "accounting_effect":   r.accounting_effect,
        "document_flow_stage": r.document_flow_stage,
        "source_party_type":   r.source_party_type,
        "requires_approval":   r.requires_approval,
        "requires_reference":  r.requires_reference,
        "is_active":           r.is_active,
    }


# ══════════════════════════════════════════════════════════════════════════════
# ACCOUNT HEADS / PROGRAM CATEGORIES
# ══════════════════════════════════════════════════════════════════════════════
# Moved to custom masters (master_account_heads, master_program_categories).
# Managed via /custom-masters and the Custom Masters block in Master Data.


# ─── Shared helper ────────────────────────────────────────────────────────────

async def _get_or_404(model, id: int, db: AsyncSession):
    result = await db.execute(select(model).where(model.id == id))
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(404, "Record not found")
    return row
