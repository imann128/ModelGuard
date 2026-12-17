"""
FR5, simplified per the spec's explicit scope cut (Section 3/10): an
append-only changelog, not real version-diffing/rollback. Every "edit" is a
new Document row sharing document_group_id with prior versions; no row is
ever updated. DB-level append-only enforcement (app/db/append_only.sql)
backs this up for real, the same way it does for audit_log.
"""
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import ensure_can_write_model, get_current_user, require_roles
from app.core.storage import STORAGE_ROOT, save_upload
from app.db.session import get_db
from app.models.document import Document
from app.models.enums import RoleName
from app.models.model import ModelRecord
from app.models.user import User
from app.schemas.document import DocumentOut
from app.services.audit import write_audit_log

ALLOWED_EXTENSIONS = {"pdf", "md", "txt", "docx", "xlsx", "csv", "png", "jpg", "jpeg"}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024

router = APIRouter(tags=["documents"])


@router.post("/api/models/{model_id}/documents", response_model=DocumentOut, status_code=201)
async def upload_document(
    model_id: uuid.UUID,
    file: UploadFile = File(...),
    version_note: str = Form(""),
    document_group_id: uuid.UUID | None = Form(None),
    db: Session = Depends(get_db),
    # Auditor and Admin are excluded, so "read-only" holds for them.
    current_user: User = Depends(
        require_roles(RoleName.MODEL_OWNER, RoleName.VALIDATOR, RoleName.MRM_COMMITTEE)
    ),
):
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    ensure_can_write_model(model, current_user)
    # A new version must belong to a document of this model, not another model's.
    if document_group_id is not None and not db.scalar(
        select(Document.id).where(
            Document.document_group_id == document_group_id, Document.model_id == model_id
        ).limit(1)
    ):
        raise HTTPException(status_code=404, detail="Document to version was not found on this model")

    # Server-side upload checks: an allow-list of document types and a size
    # cap, read in a bounded way so an oversized upload is rejected without
    # buffering all of it.
    extension = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ""
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=f"File type not allowed. Use one of: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than the 10 MB limit")
    if not content:
        raise HTTPException(status_code=422, detail="The file is empty")
    if len(version_note) > 500:
        raise HTTPException(status_code=422, detail="Version note must be 500 characters or fewer")
    file_ref = save_upload(model_id, file.filename or "upload.bin", content)

    doc = Document(
        document_group_id=document_group_id or uuid.uuid4(),
        model_id=model_id,
        file_ref=file_ref,
        version_note=version_note,
        uploaded_by=current_user.id,
    )
    db.add(doc)
    db.flush()
    write_audit_log(
        db, actor_id=current_user.id, action="upload_document",
        target_type="document", target_id=doc.id,
        payload={"model_id": str(model_id), "file_ref": file_ref},
    )
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/api/models/{model_id}/documents/{document_id}/download")
def download_document(
    model_id: uuid.UUID,
    document_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),  # noqa: ARG001 -- auth required, not otherwise used
):
    """Was missing entirely: upload and list existed, but nothing ever
    served the uploaded bytes back, which made the changelog list a
    dead end -- you could see that a document existed but never open it.
    file_ref is stored relative to STORAGE_ROOT's parent (see
    core/storage.py's save_upload); resolve() + a containment check
    guards against a crafted file_ref ever escaping STORAGE_ROOT."""
    doc = db.get(Document, document_id)
    if doc is None or doc.model_id != model_id:
        raise HTTPException(status_code=404, detail="Document not found")

    path = (STORAGE_ROOT.parent / doc.file_ref).resolve()
    if STORAGE_ROOT.resolve() not in path.parents or not path.is_file():
        raise HTTPException(status_code=404, detail="Document file not found")

    original_filename = path.name.split("_", 1)[-1]
    return FileResponse(path, filename=original_filename)


@router.get("/api/models/{model_id}/documents", response_model=list[DocumentOut])
def list_documents(
    model_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns every version of every document group for this model, newest
    first: the append-only changelog in its raw form. A frontend can group
    by document_group_id to show "current + history" per logical document."""
    return list(
        db.scalars(
            select(Document)
            .where(Document.model_id == model_id)
            .order_by(Document.created_at.desc())
        )
    )
