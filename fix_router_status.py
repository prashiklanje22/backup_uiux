"""
Fix all 11 generated routers:
1. create_record: auto-set status = DRAFT (workflow) or SUBMITTED (no workflow)
2. update_record: allow editing SUBMITTED records for non-workflow forms
"""
import os, re, sys

ROUTERS_DIR = r'D:\claude\gfp\backend\app\generated\routers'

# Match the table_code string from the existing available_actions endpoint
TC_RE = re.compile(r'CfgGenTable\.table_code == "([^"]+)"')

CREATE_OLD = (
    '    data["created_by"] = user.id\n'
    '    data["updated_by"] = user.id\n'
    '    record = M(**data)'
)

def make_create_new(tc):
    return (
        '    data["created_by"] = user.id\n'
        '    data["updated_by"] = user.id\n'
        '    # Set initial status based on workflow assignment\n'
        '    if "status" not in data:\n'
        '        from app.models.config_models import CfgGenTable as _CGT\n'
        f'        _tbl = (await db.execute(select(_CGT).where(_CGT.table_code == "{tc}"))).scalar_one_or_none()\n'
        '        data["status"] = "DRAFT" if (_tbl and _tbl.workflow_code) else "SUBMITTED"\n'
        '    record = M(**data)'
    )

UPDATE_OLD = (
    '    if record.status not in ("DRAFT", "RETURNED"):\n'
    '        raise HTTPException(status_code=400, detail="Cannot edit record in current status")'
)

def make_update_new(tc):
    return (
        '    from app.models.config_models import CfgGenTable as _CGT\n'
        f'    _tbl = (await db.execute(select(_CGT).where(_CGT.table_code == "{tc}"))).scalar_one_or_none()\n'
        '    _wf = _tbl.workflow_code if _tbl else None\n'
        '    _READONLY = {"APPROVED", "REJECTED", "CANCELLED", "VERIFIED"}\n'
        '    if _wf:\n'
        '        if record.status not in ("DRAFT", "RETURNED"):\n'
        '            raise HTTPException(status_code=400, detail="Cannot edit record in current status")\n'
        '    elif record.status in _READONLY:\n'
        '        raise HTTPException(status_code=400, detail="Cannot edit record in current status")'
    )

errors = 0
for fname in sorted(os.listdir(ROUTERS_DIR)):
    if not fname.endswith('_router.py'):
        continue
    path = os.path.join(ROUTERS_DIR, fname)
    content = open(path, 'r', encoding='utf-8').read()

    # Extract table_code from existing available_actions
    matches = TC_RE.findall(content)
    if not matches:
        sys.stderr.write(f'SKIP {fname}: table_code not found\n')
        errors += 1
        continue
    tc = matches[0]

    applied = []

    # Fix 1: create_record status
    if CREATE_OLD in content:
        content = content.replace(CREATE_OLD, make_create_new(tc), 1)
        applied.append('create status')
    else:
        sys.stderr.write(f'WARN {fname}: create pattern not found\n')

    # Fix 2: update_record status check
    if UPDATE_OLD in content:
        content = content.replace(UPDATE_OLD, make_update_new(tc), 1)
        applied.append('update status check')
    else:
        sys.stderr.write(f'WARN {fname}: update pattern not found\n')

    open(path, 'w', encoding='utf-8').write(content)
    sys.stderr.write(f'OK   {fname} [{tc}]: {", ".join(applied)}\n')

sys.exit(errors)
