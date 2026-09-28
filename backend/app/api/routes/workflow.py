import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.model import ModelRecord
from app.models.user import User
from app.schemas.model import ModelOut
from app.services import workflow as workflow_service

router = APIRouter(prefix="/api/models/{model_id}/workflow", tags=["workflow"])


class NoteBody(BaseModel):
    note: str = ""


class ReasonBody(BaseModel):
    reason: str


def _get_model_or_404(db: Session, model_id: uuid.UUID) -> ModelRecord:
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    return model


@router.post("/submit-to-review", response_model=ModelOut)
def submit_to_review(
    model_id: uuid.UUID, body: NoteBody,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    model = _get_model_or_404(db, model_id)
    return workflow_service.submit_to_review(db, model, current_user, body.note)


@router.post("/challenge", response_model=ModelOut)
def raise_challenge(
    model_id: uuid.UUID, body: ReasonBody,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    model = _get_model_or_404(db, model_id)
    return workflow_service.raise_challenge(db, model, current_user, body.reason)


@router.post("/respond", response_model=ModelOut)
def respond_to_challenge(
    model_id: uuid.UUID, body: NoteBody,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    model = _get_model_or_404(db, model_id)
    return workflow_service.respond_to_challenge(db, model, current_user, body.note)


@router.post("/sign-off", response_model=ModelOut)
def sign_off(
    model_id: uuid.UUID, body: NoteBody,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    model = _get_model_or_404(db, model_id)
    return workflow_service.sign_off(db, model, current_user, body.note)
