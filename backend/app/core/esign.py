"""
E-signing engine.

Level resolution: per-form config overrides the GLOBAL default.
  L1 — single signer, SHA-256 record hash, no PKI
  L2 — multiple signers + verify (recompute hash, tamper check)
  L3 — external provider via a pluggable adapter (stub until a provider is wired)
"""
from __future__ import annotations
import hashlib
import json
from typing import Optional
from sqlalchemy import text, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.esign_models import CfgEsignConfig, RecordSignature, GLOBAL_SCOPE

# Fields excluded from the tamper hash (they change without altering business data)
_HASH_EXCLUDE = {
    "updated_at", "updated_by", "created_at", "created_by",
    "version_number", "attachment_count", "current_owner_role",
    "source_ip_device", "source_channel", "geo_tag",
}


# ── Config resolution ─────────────────────────────────────────────────────────

async def resolve_config(db: AsyncSession, table_code: str) -> dict:
    """Effective e-sign config for a form: per-form override if enabled, else global."""
    rows = (await db.execute(
        select(CfgEsignConfig).where(CfgEsignConfig.scope_code.in_([GLOBAL_SCOPE, table_code]))
    )).scalars().all()
    per_form = next((r for r in rows if r.scope_code == table_code), None)
    global_c = next((r for r in rows if r.scope_code == GLOBAL_SCOPE), None)
    eff = per_form if (per_form and per_form.enabled) else global_c
    if not eff or not eff.enabled:
        return {"enabled": False, "level": None, "provider": None, "scope": None}
    return {
        "enabled": True,
        "level": eff.level or "L1",
        "provider": eff.provider,
        "provider_config": eff.provider_config or {},
        "require_on_status": eff.require_on_status,
        "scope": eff.scope_code,
    }


# ── Physical table + record hashing ─────────────────────────────────────────

async def _physical_table(db: AsyncSession, table_code: str) -> Optional[str]:
    row = (await db.execute(text(
        "SELECT source_type, source_tables, base_table_code FROM cfg_gen_tables WHERE table_code = :t"
    ), {"t": table_code})).fetchone()
    if not row:
        return f"form_{table_code}"
    source_type, source_tables, base = row[0], row[1], row[2]
    if source_type == "TABLE" and source_tables:
        return source_tables[0] if isinstance(source_tables, list) else None
    return f"form_{base or table_code}"


async def compute_record_hash(db: AsyncSession, table_code: str, record_id: int) -> Optional[str]:
    tbl = await _physical_table(db, table_code)
    if not tbl:
        return None
    try:
        row = (await db.execute(text(f'SELECT * FROM "{tbl}" WHERE id = :id'), {"id": record_id})).fetchone()
    except Exception:
        return None
    if not row:
        return None
    data = {k: v for k, v in dict(row._mapping).items() if k not in _HASH_EXCLUDE}
    canon = json.dumps(data, sort_keys=True, default=str)
    return hashlib.sha256(canon.encode()).hexdigest()


# ── L3 provider adapters (pluggable; stub for now) ──────────────────────────

class BaseESignProvider:
    key = "base"
    async def initiate(self, *, db, table_code, record_id, user, config, record_hash) -> dict:
        raise NotImplementedError
    async def handle_callback(self, *, db, payload) -> dict:
        raise NotImplementedError


_PROVIDERS: dict[str, BaseESignProvider] = {}

def register_provider(p: BaseESignProvider):
    _PROVIDERS[p.key] = p

def get_provider(key: str) -> Optional[BaseESignProvider]:
    return _PROVIDERS.get(key)


# ── Sign / verify ───────────────────────────────────────────────────────────

async def sign_record(
    db: AsyncSession, table_code: str, record_id: int, *, user, request=None, remarks: str = None,
) -> dict:
    cfg = await resolve_config(db, table_code)
    if not cfg["enabled"]:
        return {"ok": False, "error": "E-signing is not enabled for this form."}

    level = cfg["level"]
    rec_hash = await compute_record_hash(db, table_code, record_id)
    if rec_hash is None:
        return {"ok": False, "error": "Record not found or has no physical table."}

    # L1: single signature per record — replace any prior one
    if level == "L1":
        await db.execute(text(
            "DELETE FROM record_signatures WHERE table_code = :t AND record_id = :r"
        ), {"t": table_code, "r": record_id})

    if level == "L3":
        provider = get_provider(cfg.get("provider") or "")
        if not provider:
            return {"ok": False, "error": f"L3 provider '{cfg.get('provider')}' not configured/registered.",
                    "pending": True}
        res = await provider.initiate(db=db, table_code=table_code, record_id=record_id,
                                      user=user, config=cfg.get("provider_config") or {}, record_hash=rec_hash)
        return {"ok": True, "level": "L3", "pending": True, **res}

    # L1 / L2 — record the signature immediately
    ip = None
    try:
        ip = request.client.host if request and request.client else None
    except Exception:
        ip = None
    sig = RecordSignature(
        table_code=table_code, record_id=record_id,
        signer_id=getattr(user, "id", None),
        signer_name=getattr(user, "full_name", None),
        signer_role=",".join(sorted(getattr(user, "role_codes", []) or [])) or None,
        level=level, status="SIGNED", record_hash=rec_hash, remarks=remarks, ip_address=ip,
    )
    db.add(sig)
    await db.commit()
    await db.refresh(sig)
    return {"ok": True, "level": level, "signature_id": sig.id, "record_hash": rec_hash}


async def verify_record(db: AsyncSession, table_code: str, record_id: int) -> dict:
    sigs = (await db.execute(
        select(RecordSignature)
        .where(RecordSignature.table_code == table_code, RecordSignature.record_id == record_id)
        .order_by(RecordSignature.signed_at.desc())
    )).scalars().all()
    if not sigs:
        return {"signed": False, "valid": None, "signatures": []}
    current = await compute_record_hash(db, table_code, record_id)
    out = []
    for s in sigs:
        out.append({
            "id": s.id, "signer_name": s.signer_name, "signer_role": s.signer_role,
            "level": s.level, "status": s.status, "signed_at": s.signed_at.isoformat() if s.signed_at else None,
            "valid": (s.record_hash == current) if s.record_hash else None,
        })
    any_valid = any(o["valid"] for o in out)
    return {"signed": True, "valid": any_valid, "current_hash": current, "signatures": out}
