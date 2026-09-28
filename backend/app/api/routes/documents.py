"""
FR5, simplified per the spec's explicit scope cut (Section 3/10): an
append-only changelog, not real version-diffing/rollback. Every "edit" is a
new Document row sharing document_group_id with prior versions; no row is
ever updated. DB-level append-only enforcement (app/db/append_only.sql)
backs this up for real, the same way it does for audit_log.
"""
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.storage import save_upload
from app.db.session import get_db
from app.models.document import Document
from app.models.model import ModelRecord
from app.models.user import User
from app.schemas.document import DocumentOut
from app.services.audit import write_audit_log

router = APIRouter(tags=["documents"])


@router.post("/api/models/{model_id}/documents", response_model=DocumentOut, status_code=201)
async def upload_document(
    model_id: uuid.UUID,
    file: UploadFile = File(...),
    version_note: str = Form(""),
    document_group_id: uuid.UUID | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")

    content = await file.read()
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
