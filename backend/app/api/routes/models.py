import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.pagination import Pagination, pagination_params
from app.db.session import get_db
from app.models.enums import RoleName
from app.models.model import ModelRecord
from app.models.user import User
from app.schemas.model import ModelCreate, ModelOut, TierUpdate
from app.services.audit import write_audit_log

router = APIRouter(prefix="/api/models", tags=["models"])


@router.post("", response_model=ModelOut, status_code=status.HTTP_201_CREATED)
def register_model(
    payload: ModelCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(RoleName.MODEL_OWNER)),
):
    """FR2: registration. Only a Model Owner registers a model, and it is
    always owned by the actor: you cannot register a model on someone
    else's behalf through this endpoint."""
    model = ModelRecord(
        name=payload.name,
        owner_id=current_user.id,
        purpose=payload.purpose,
        methodology=payload.methodology,
        data_lineage=payload.data_lineage,
    )
    db.add(model)
    db.flush()
    write_audit_log(
        db,
        actor_id=current_user.id,
        action="register_model",
        target_type="model",
        target_id=model.id,
    )
    db.commit()
    db.refresh(model)
    return model


@router.get("", response_model=list[ModelOut])
def list_models(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    page: Pagination = Depends(pagination_params),
):
    """
    Read access per Section 2: MRM Committee/Auditor see everything.
    Model Owners and Validators currently see everything too (read access
    isn't restricted by the SRS beyond write permissions); narrow this if
    the team decides Owners should only see their own models.

    Ordered by created_at so pagination is stable across pages (an
    unordered SELECT has no guaranteed row order: two consecutive pages
    could overlap or skip rows without an explicit ORDER BY).
    """
    stmt = select(ModelRecord).order_by(ModelRecord.created_at).limit(page.limit).offset(page.offset)
    return list(db.scalars(stmt))


@router.get("/{model_id}", response_model=ModelOut)
def get_model(
    model_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    return model


@router.patch("/{model_id}/tier", response_model=ModelOut)
def update_tier(
    model_id: uuid.UUID,
    payload: TierUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(RoleName.MRM_COMMITTEE)),
):
    """FR3: tier is a manual MRM Committee judgment call, revisable with a
    mandatory logged reason: never silent, never auto-computed."""
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    if not payload.rationale.strip():
        raise HTTPException(status_code=422, detail="Tier changes require a logged rationale")

    old_tier = model.tier
    model.tier = payload.tier
    model.tier_rationale = payload.rationale
    write_audit_log(
        db,
        actor_id=current_user.id,
        action="update_tier",
        target_type="model",
        target_id=model.id,
        payload={"from": old_tier.value, "to": payload.tier.value, "rationale": payload.rationale},
    )
    db.commit()
    db.refresh(model)
    return model
