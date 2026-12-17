import uuid

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.pagination import Pagination, pagination_params
from app.db.session import get_db
from app.models.enums import ModelTier, RoleName, WorkflowState
from app.models.model import ModelRecord
from app.models.user import User
from app.models.enums import FindingStatus, MetricType
from app.models.finding import Finding
from app.models.drift_threshold import DriftThreshold
from app.models.metric import Metric
from app.services.system_settings import get_default_psi_threshold
from app.schemas.model import ModelCreate, ModelOut, ModelSummaryOut, ModelUpdate, TierUpdate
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


_SORT_COLUMNS = {
    "created": ModelRecord.created_at,
    "updated": ModelRecord.updated_at,
    "name": ModelRecord.name,
    "tier": ModelRecord.tier,
    "status": ModelRecord.status,
}


@router.get("", response_model=list[ModelOut])
def list_models(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    page: Pagination = Depends(pagination_params),
    q: str | None = Query(default=None, max_length=100, description="Case-insensitive search on model name, purpose or owner name."),
    status_filter: WorkflowState | None = Query(default=None, alias="status"),
    tier: ModelTier | None = Query(default=None),
    sort: Literal["created", "updated", "name", "tier", "status"] = Query(default="created"),
    order: Literal["asc", "desc"] = Query(default="asc"),
):
    """
    Read access per Section 2: MRM Committee/Auditor see everything.
    Model Owners and Validators currently see everything too (read access
    isn't restricted by the SRS beyond write permissions).

    Search, filtering and sorting run in the database query (WHERE / ILIKE /
    ORDER BY), not in the browser, so they keep working once the inventory
    is larger than one page. Query values are bound parameters, never
    string-formatted into SQL. A unique secondary sort on id keeps
    pagination stable when the primary sort key has ties.
    """
    stmt = select(ModelRecord)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.join(User, User.id == ModelRecord.owner_id).where(
            or_(
                ModelRecord.name.ilike(pattern),
                ModelRecord.purpose.ilike(pattern),
                User.name.ilike(pattern),
            )
        )
    if status_filter is not None:
        stmt = stmt.where(ModelRecord.status == status_filter)
    if tier is not None:
        stmt = stmt.where(ModelRecord.tier == tier)

    column = _SORT_COLUMNS[sort]
    stmt = stmt.order_by(column.desc() if order == "desc" else column.asc(), ModelRecord.id)
    stmt = stmt.limit(page.limit).offset(page.offset)
    return list(db.scalars(stmt))


@router.get("/summary", response_model=list[ModelSummaryOut])
def model_summaries(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Latest PSI and open-finding count for every model, in two grouped
    queries instead of one request per table row."""
    latest_at = (
        select(Metric.model_id, func.max(Metric.computed_at).label("at"))
        .where(Metric.metric_type == MetricType.PSI)
        .group_by(Metric.model_id)
        .subquery()
    )
    latest_psi = dict(
        db.execute(
            select(Metric.model_id, Metric.value).join(
                latest_at, (Metric.model_id == latest_at.c.model_id) & (Metric.computed_at == latest_at.c.at)
            ).where(Metric.metric_type == MetricType.PSI)
        ).all()
    )
    open_counts = dict(
        db.execute(
            select(Finding.model_id, func.count())
            .where(Finding.status != FindingStatus.RESOLVED)
            .group_by(Finding.model_id)
        ).all()
    )
    # The same threshold rule the drift alerts use (a model-specific PSI
    # threshold if set, otherwise the admin default), so the inventory's red
    # highlight always agrees with the model page and the alerts.
    psi_overrides = dict(
        db.execute(
            select(DriftThreshold.model_id, DriftThreshold.threshold).where(DriftThreshold.metric_type == MetricType.PSI)
        ).all()
    )
    default_psi = get_default_psi_threshold(db)
    ids = db.scalars(select(ModelRecord.id)).all()
    out = []
    for i in ids:
        value = latest_psi.get(i)
        threshold = psi_overrides.get(i, default_psi)
        out.append(
            ModelSummaryOut(
                model_id=i,
                latest_psi=value,
                psi_threshold=threshold,
                psi_breached=value is not None and threshold is not None and value >= threshold,
                open_findings=open_counts.get(i, 0),
            )
        )
    return out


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


# FR2 edit window: the owner may change a model's description while it is
# waiting for review or answering a challenge. During an active review, or
# after sign-off, an edit would silently change what was actually validated.
_EDITABLE_STATES = {WorkflowState.SUBMITTED, WorkflowState.CHALLENGE}
_EDITABLE_FIELDS = ("name", "purpose", "methodology", "data_lineage")


@router.patch("/{model_id}", response_model=ModelOut)
def update_model(
    model_id: uuid.UUID,
    payload: ModelUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(RoleName.MODEL_OWNER)),
):
    """FR2: edit a model record's metadata. Owner only, only in Submitted or
    Challenge, and every changed field is written to the audit log with its
    old and new value."""
    model = db.get(ModelRecord, model_id, with_for_update=True)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    if model.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the model's owner can edit it")
    if model.status not in _EDITABLE_STATES:
        raise HTTPException(
            status_code=409,
            detail=f"A model can only be edited while Submitted or in Challenge (it is {model.status.value})",
        )

    changes = {}
    for field in _EDITABLE_FIELDS:
        new_value = getattr(payload, field)
        if new_value is not None and new_value != getattr(model, field):
            changes[field] = {"from": getattr(model, field), "to": new_value}
            setattr(model, field, new_value)
    if not changes:
        return model

    write_audit_log(
        db,
        actor_id=current_user.id,
        action="update_model",
        target_type="model",
        target_id=model.id,
        payload={"changes": changes},
    )
    db.commit()
    db.refresh(model)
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
    model = db.get(ModelRecord, model_id, with_for_update=True)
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
