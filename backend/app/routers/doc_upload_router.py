"""
Document Upload — user-facing upload, download, verify, and checklist check endpoints.
"""
from __future__ import annotations
import hashlib
import uuid
import io
import logging
from pathlib import Path
from typing import Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from fastapi.responses import FileResponse, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_
from pydantic import BaseModel
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.encryption import encrypt_bytes, decrypt_bytes
from app.models.doc_models import CfgDocChecklist, DocUpload
from app.models.config_models import CfgDocType

logger = logging.getLogger(__name__)

# ─── Compression helpers ──────────────────────────────────────────────────────

_PILLOW_AVAILABLE = False
_PIKEPDF_AVAILABLE = False

try:
    from PIL import Image
    _PILLOW_AVAILABLE = True
except ImportError:
    pass

try:
    import pikepdf
    _PIKEPDF_AVAILABLE = True
except ImportError:
    pass

_COMPRESSION_QUALITY = {
    "LIGHT":      80,
    "MEDIUM":     60,
    "AGGRESSIVE": 40,
}

def _compress_image(content: bytes, ext: str, level: str) -> bytes:
    """Compress an image using Pillow. Returns original bytes if Pillow unavailable."""
    if not _PILLOW_AVAILABLE:
        return content
    try:
        img = Image.open(io.BytesIO(content))
        # Convert RGBA/P to RGB for JPEG
        if ext in ('jpg', 'jpeg') and img.mode not in ('RGB', 'L'):
            img = img.convert('RGB')
        quality = _COMPRESSION_QUALITY.get(level, 70)
        buf = io.BytesIO()
        save_format = 'JPEG' if ext in ('jpg', 'jpeg') else 'PNG'
        if save_format == 'JPEG':
            img.save(buf, format=save_format, quality=quality, optimize=True)
        else:
            compress_level = {
                'LIGHT': 3, 'MEDIUM': 6, 'AGGRESSIVE': 9,
            }.get(level, 6)
            img.save(buf, format=save_format, optimize=True, compress_level=compress_level)
        return buf.getvalue()
    except Exception as e:
        logger.warning("Image compression failed: %s", e)
        return content


def _compress_pdf(content: bytes, level: str) -> bytes:
    """Compress a PDF using pikepdf. Returns original bytes if pikepdf unavailable."""
    if not _PIKEPDF_AVAILABLE:
        return content
    try:
        compress_streams = level in ('MEDIUM', 'AGGRESSIVE')
        recompress_streams = level == 'AGGRESSIVE'
        with pikepdf.open(io.BytesIO(content)) as pdf:
            buf = io.BytesIO()
            pdf.save(
                buf,
                compress_streams=compress_streams,
                recompress_streams=recompress_streams,
                object_stream_mode=pikepdf.ObjectStreamMode.generate,
            )
            return buf.getvalue()
    except Exception as e:
        logger.warning("PDF compression failed: %s", e)
        return content


async def _apply_doc_type_compression(
    content: bytes, ext: str, doc_type_code: Optional[str], db: AsyncSession
) -> tuple[bytes, bool]:
    """
    Look up CfgDocType by doc_type_code. If compress_on_upload=True, apply compression.
    Returns (compressed_content, was_compressed).
    """
    if not doc_type_code:
        return content, False
    result = await db.execute(
        select(CfgDocType).where(CfgDocType.doc_type_code == doc_type_code, CfgDocType.is_active == True)  # noqa: E712
    )
    dt = result.scalar_one_or_none()
    if not dt or not dt.compress_on_upload:
        return content, False

    level = (dt.compression_level or 'MEDIUM').upper()
    original_len = len(content)

    if ext in ('jpg', 'jpeg', 'png'):
        compressed = _compress_image(content, ext, level)
    elif ext == 'pdf':
        compressed = _compress_pdf(content, level)
    else:
        return content, False

    # Only use compressed version if it's actually smaller and we don't need original
    if len(compressed) < original_len:
        return compressed, True
    return content, False


async def _doc_type_encrypts(doc_type_code: Optional[str], db: AsyncSession) -> bool:
    """True if the given doc type is configured to encrypt files at rest."""
    if not doc_type_code:
        return False
    dt = (await db.execute(
        select(CfgDocType).where(
            CfgDocType.doc_type_code == doc_type_code, CfgDocType.is_active == True  # noqa: E712
        )
    )).scalar_one_or_none()
    return bool(dt and getattr(dt, "encrypt_on_upload", False))

router = APIRouter(prefix="/doc-checklist", tags=["Document Checklist"])

# Upload storage root — created on module load if absent
UPLOAD_BASE = Path(__file__).parent.parent.parent / "uploads"
UPLOAD_BASE.mkdir(parents=True, exist_ok=True)

DEFAULT_ALLOWED_TYPES = ["pdf", "jpg", "png", "docx", "xlsx"]


# ─── Pydantic schemas ─────────────────────────────────────────────────────────

class VerifyBody(BaseModel):
    status: str   # "ACCEPTED" | "REJECTED"
    remarks: Optional[str] = None


# ─── Serializer ───────────────────────────────────────────────────────────────

def _upload_dict(u: DocUpload) -> dict:
    return {
        "id":                   u.id,
        "table_code":           u.table_code,
        "record_id":            u.record_id,
        "checklist_id":         u.checklist_id,
        "file_name":            u.file_name,
        "original_name":        u.original_name,
        "file_size":            u.file_size,
        "file_type":            u.file_type,
        "uploaded_by":          u.uploaded_by,
        "uploaded_at":          u.uploaded_at.isoformat() if u.uploaded_at else None,
        "verification_status":  u.verification_status,
        "verified_by":          u.verified_by,
        "verified_at":          u.verified_at.isoformat() if u.verified_at else None,
        "verification_remarks": u.verification_remarks,
        "application_id":       getattr(u, 'application_id', None),
        "stage_code":           getattr(u, 'stage_code', None),
        "doc_type_code":        getattr(u, 'doc_type_code', None),
        "original_size_bytes":  getattr(u, 'original_size_bytes', None),
        "stored_size_bytes":    getattr(u, 'stored_size_bytes', None),
        "compression_applied":  getattr(u, 'compression_applied', False),
    }


def _stage_filter(q, stage: Optional[str]):
    """Apply applicable_stage filter to an active-rules query.

    stage=None  → no workflow; only return rules with no stage restriction (NULL/'ALL')
    stage='ALL' → admin/override view; return every rule regardless of stage
    stage='SUBMITTED' etc. → return rules for this stage plus NULL/'ALL' rules
    """
    if stage == "ALL":
        pass  # return everything, no filter
    elif stage:
        q = q.where(
            or_(
                CfgDocChecklist.applicable_stage == None,  # noqa: E711
                CfgDocChecklist.applicable_stage == stage,
                CfgDocChecklist.applicable_stage == "ALL",
            )
        )
    else:
        # No stage passed — form has no workflow; show only stage-agnostic rules
        q = q.where(
            or_(
                CfgDocChecklist.applicable_stage == None,  # noqa: E711
                CfgDocChecklist.applicable_stage == "ALL",
            )
        )
    return q


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.get("/rules/{table_code}")
async def get_checklist_rules(
    table_code: str,
    stage: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Get active checklist rules for a form, optionally filtered by stage."""
    q = select(CfgDocChecklist).where(
        CfgDocChecklist.table_code == table_code,
        CfgDocChecklist.is_active == True,  # noqa: E712
    )
    q = _stage_filter(q, stage)
    q = q.order_by(CfgDocChecklist.sort_order, CfgDocChecklist.id)
    result = await db.execute(q)
    items = result.scalars().all()
    return [
        {
            "id":               item.id,
            "checklist_code":   item.checklist_code,
            "document_name":    item.document_name,
            "description":      item.description,
            "applicable_stage": item.applicable_stage,
            "is_mandatory":     item.is_mandatory,
            "allowed_types":    item.allowed_types if item.allowed_types is not None else DEFAULT_ALLOWED_TYPES,
            "max_size_mb":      item.max_size_mb,
            "sort_order":       item.sort_order,
        }
        for item in items
    ]


@router.get("/check/{table_code}/{record_id}")
async def check_missing_docs(
    table_code: str,
    record_id: int,
    stage: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Check which mandatory documents are missing for a record at a given stage."""
    # Fetch mandatory rules for this form/stage
    q = select(CfgDocChecklist).where(
        CfgDocChecklist.table_code == table_code,
        CfgDocChecklist.is_active == True,  # noqa: E712
        CfgDocChecklist.is_mandatory == True,  # noqa: E712
    )
    q = _stage_filter(q, stage)
    rules_result = await db.execute(q)
    mandatory_rules = rules_result.scalars().all()

    if not mandatory_rules:
        return {"ok": True, "missing": [], "count": 0}

    # Fetch uploaded checklist IDs for this record — exclude REJECTED uploads
    uploads_result = await db.execute(
        select(DocUpload.checklist_id).where(
            DocUpload.table_code == table_code,
            DocUpload.record_id == record_id,
            DocUpload.checklist_id != None,  # noqa: E711
            DocUpload.verification_status != "REJECTED",
        )
    )
    uploaded_ids = {row[0] for row in uploads_result.all()}

    missing = [
        {
            "id":               rule.id,
            "checklist_code":   rule.checklist_code,
            "document_name":    rule.document_name,
            "applicable_stage": rule.applicable_stage,
        }
        for rule in mandatory_rules
        if rule.id not in uploaded_ids
    ]

    return {"ok": len(missing) == 0, "missing": missing, "count": len(missing)}


@router.get("/uploads/{upload_id}/download")
async def download_upload(
    upload_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Download an uploaded file."""
    upload = await db.get(DocUpload, upload_id)
    if not upload:
        raise HTTPException(404, "Upload not found")
    path = Path(upload.file_path)
    if not path.exists():
        raise HTTPException(404, "File not found on disk")
    # Encrypted files are decrypted in-memory before serving
    if getattr(upload, "is_encrypted", False):
        plain = decrypt_bytes(path.read_bytes())
        return Response(
            content=plain,
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{upload.original_name}"'},
        )
    return FileResponse(
        path=str(path),
        filename=upload.original_name,
        media_type="application/octet-stream",
    )


@router.get("/uploads/{table_code}/{record_id}")
async def list_uploads(
    table_code: str,
    record_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all uploads for a record, ordered by checklist_id then uploaded_at."""
    result = await db.execute(
        select(DocUpload)
        .where(DocUpload.table_code == table_code, DocUpload.record_id == record_id)
        .order_by(DocUpload.checklist_id, DocUpload.uploaded_at)
    )
    return [_upload_dict(u) for u in result.scalars().all()]


@router.post("/uploads/{table_code}/{record_id}/{checklist_id}", status_code=201)
async def upload_file(
    table_code: str,
    record_id: int,
    checklist_id: int,
    file: UploadFile = File(...),
    doc_type_code: Optional[str] = Query(None, description="Doc type code for compression config"),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Upload a file for a checklist item. Optionally pass doc_type_code for compression."""
    # Fetch checklist rule for validation
    rule = await db.get(CfgDocChecklist, checklist_id)
    if not rule:
        raise HTTPException(404, "Checklist rule not found")

    # Read file content
    content = await file.read()
    original_size = len(content)

    # Validate size (against original size)
    max_bytes = rule.max_size_mb * 1024 * 1024
    if original_size > max_bytes:
        raise HTTPException(
            400,
            f"File size {original_size / (1024*1024):.2f} MB exceeds limit of {rule.max_size_mb} MB",
        )

    # Validate extension
    original_name = file.filename or "upload"
    ext = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""
    allowed = rule.allowed_types if rule.allowed_types else DEFAULT_ALLOWED_TYPES
    if ext not in allowed:
        raise HTTPException(
            400,
            f"File type '.{ext}' not allowed. Allowed: {', '.join(allowed)}",
        )

    # Apply compression if doc_type_code is configured for it
    stored_content, was_compressed = await _apply_doc_type_compression(content, ext, doc_type_code, db)
    stored_size = len(stored_content)

    # Compute SHA256 hash of the document (pre-encryption, post-compression)
    file_hash = hashlib.sha256(stored_content).hexdigest()

    # Encrypt at rest if the doc type is configured for it
    encrypt = await _doc_type_encrypts(doc_type_code, db)
    disk_bytes = encrypt_bytes(stored_content) if encrypt else stored_content

    # Build storage path: UPLOAD_BASE/{table_code}/{record_id}/{checklist_id}_{uuid8}_{original_name}
    uid8 = uuid.uuid4().hex[:8]
    safe_original = original_name.replace(" ", "_")
    file_name = f"{checklist_id}_{uid8}_{safe_original}"
    dest_dir = UPLOAD_BASE / table_code / str(record_id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = dest_dir / file_name

    # Write to disk (encrypted bytes if configured)
    dest_path.write_bytes(disk_bytes)

    # Persist upload record
    upload = DocUpload(
        table_code=table_code,
        record_id=record_id,
        checklist_id=checklist_id,
        file_name=file_name,
        original_name=original_name,
        file_path=str(dest_path),
        file_size=stored_size,
        file_type=ext,
        file_hash=file_hash,
        uploaded_by=user.id,
        verification_status="PENDING",
        doc_type_code=doc_type_code,
        original_size_bytes=original_size,
        stored_size_bytes=stored_size,
        compression_applied=was_compressed,
        is_encrypted=encrypt,
    )
    db.add(upload)
    await db.commit()
    await db.refresh(upload)
    if upload.table_code and upload.record_id:
        from app.services.audit_service import log_audit as _la
        await _la(db, upload.table_code, upload.record_id, "DOC_UPLOAD", user,
                  remarks=f"Uploaded: {original_name}")
    return _upload_dict(upload)


@router.get("/app-uploads/{app_id}")
async def list_app_uploads(
    app_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """List all stage-level uploads for an application (not tied to a form record)."""
    result = await db.execute(
        select(DocUpload)
        .where(DocUpload.application_id == app_id, DocUpload.checklist_id == None)  # noqa: E711
        .order_by(DocUpload.stage_code, DocUpload.uploaded_at)
    )
    return [_upload_dict(u) for u in result.scalars().all()]


@router.post("/app-uploads/{app_id}/{stage_code}/{doc_type_code}", status_code=201)
async def upload_stage_doc(
    app_id: int,
    stage_code: str,
    doc_type_code: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Upload a document for a workflow stage (application-level, not tied to a form record)."""
    dt_result = await db.execute(
        select(CfgDocType).where(CfgDocType.doc_type_code == doc_type_code.upper(), CfgDocType.is_active == True)  # noqa: E712
    )
    dt = dt_result.scalar_one_or_none()

    content = await file.read()
    original_size = len(content)
    original_name = file.filename or "upload"
    ext = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""

    # Validate extension against doc type allowed formats
    allowed = (dt.allowed_formats if dt and dt.allowed_formats else None) or DEFAULT_ALLOWED_TYPES
    if ext not in allowed:
        raise HTTPException(400, f"File type '.{ext}' not allowed. Allowed: {', '.join(allowed)}")

    # Validate size
    max_mb = dt.max_size_mb if dt else 10.0
    max_bytes = int(max_mb * 1024 * 1024)
    if original_size > max_bytes:
        raise HTTPException(400, f"File size {original_size / (1024*1024):.2f} MB exceeds limit of {max_mb} MB")

    # Apply compression
    stored_content, was_compressed = await _apply_doc_type_compression(content, ext, doc_type_code, db)
    stored_size = len(stored_content)
    file_hash = hashlib.sha256(stored_content).hexdigest()

    # Encrypt at rest if the doc type is configured for it
    encrypt = bool(dt and getattr(dt, "encrypt_on_upload", False))
    disk_bytes = encrypt_bytes(stored_content) if encrypt else stored_content

    uid8 = uuid.uuid4().hex[:8]
    safe_original = original_name.replace(" ", "_")
    file_name = f"{stage_code}_{uid8}_{safe_original}"
    dest_dir = UPLOAD_BASE / "APP_STAGE_DOC" / str(app_id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = dest_dir / file_name
    dest_path.write_bytes(disk_bytes)

    upload = DocUpload(
        table_code="APP_STAGE_DOC",
        record_id=app_id,
        checklist_id=None,
        application_id=app_id,
        stage_code=stage_code.upper(),
        doc_type_code=doc_type_code.upper(),
        file_name=file_name,
        original_name=original_name,
        file_path=str(dest_path),
        file_size=stored_size,
        file_type=ext,
        file_hash=file_hash,
        uploaded_by=user.id,
        verification_status="PENDING",
        original_size_bytes=original_size,
        stored_size_bytes=stored_size,
        compression_applied=was_compressed,
        is_encrypted=encrypt,
    )
    db.add(upload)
    await db.commit()
    await db.refresh(upload)
    return _upload_dict(upload)


@router.delete("/uploads/{upload_id}", status_code=204)
async def delete_upload(
    upload_id: int,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Delete an upload. Own uploads only unless superuser."""
    upload = await db.get(DocUpload, upload_id)
    if not upload:
        raise HTTPException(404, "Upload not found")
    if not user.is_superuser and upload.uploaded_by != user.id:
        raise HTTPException(403, "You can only delete your own uploads")
    # Remove from disk
    path = Path(upload.file_path)
    if path.exists():
        path.unlink()
    await db.delete(upload)
    await db.commit()


@router.post("/uploads/{upload_id}/verify")
async def verify_upload(
    upload_id: int,
    body: VerifyBody,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Verify (accept or reject) an uploaded document."""
    if body.status not in ("ACCEPTED", "REJECTED"):
        raise HTTPException(400, "status must be 'ACCEPTED' or 'REJECTED'")
    upload = await db.get(DocUpload, upload_id)
    if not upload:
        raise HTTPException(404, "Upload not found")
    upload.verification_status = body.status
    upload.verified_by = user.id
    upload.verified_at = datetime.now(timezone.utc)
    upload.verification_remarks = body.remarks
    await db.commit()
    await db.refresh(upload)
    if upload.table_code and upload.record_id:
        from app.services.audit_service import log_audit as _la
        await _la(db, upload.table_code, upload.record_id, "DOC_VERIFY", user,
                  remarks=f"{body.status}: {upload.original_name}")
    return _upload_dict(upload)
