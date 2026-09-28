"""
FR8: findings tracker. Two entry points for a finding:
1. Automatic: app/services/workflow.py creates one when a Validator raises a
   CHALLENGE (that finding is tied to the workflow transition).
2. Manual: this router's POST, for a finding logged outside a formal
   challenge (e.g. an ad-hoc observation during ongoing monitoring), still
   scoped to a model, per Section 3's "lightweight issue tracker" framing.
"""
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.enums import FindingStatus, RoleName
from app.models.finding import Finding
from app.models.model import ModelRecord
from app.models.user import User
from app.schemas.finding import FindingCreate, FindingOut, FindingStatusUpdate
from app.services.audit import write_audit_log

router = APIRouter(tags=["findings"])


@router.post(
    "/api/models/{model_id}/findings", response_model=FindingOut, status_code=201
)
def create_finding(
    model_id: uuid.UUID,
    payload: FindingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(RoleName.VALIDATOR, RoleName.MRM_COMMITTEE)),
):
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    if not payload.description.strip():
        raise HTTPException(status_code=422, detail="Finding requires a non-empty description")

    finding = Finding(
        model_id=model_id,
        description=payload.description,
        assigned_to=payload.assigned_to,
        created_by=current_user.id,
        due_date=payload.due_date,
        status=FindingStatus.OPEN,
    )
    db.add(finding)
    db.flush()
    write_audit_log(
        db, actor_id=current_user.id, action="create_finding",
        target_type="finding", target_id=finding.id,
        payload={"model_id": str(model_id)},
    )
    db.commit()
    db.refresh(finding)
    return finding


@router.get("/api/models/{model_id}/findings", response_model=list[FindingOut])
def list_findings(
    model_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return list(db.scalars(select(Finding).where(Finding.model_id == model_id)))


@router.patch("/api/findings/{finding_id}/status", response_model=FindingOut)
def update_finding_status(
    finding_id: uuid.UUID,
    payload: FindingStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Permission rule (not in the SRS verbatim, made explicit here rather than
    left ambiguous): the assignee (usually the Model Owner responding) or the
    finding's creator (usually the Validator, closing it out) may change its
    status. Anyone else gets 403: this is a judgment call, flagged rather
    than silently assumed.
    """
    finding = db.get(Finding, finding_id)
    if finding is None:
        raise HTTPException(status_code=404, detail="Finding not found")
    if current_user.id not in (finding.assigned_to, finding.created_by):
        raise HTTPException(
            status_code=403,
            detail="Only the finding's assignee or creator can change its status",
        )

    old_status = finding.status
    finding.status = payload.status
    if payload.status == FindingStatus.RESOLVED:
        finding.resolved_at = datetime.now(timezone.utc)

    write_audit_log(
        db, actor_id=current_user.id, action="update_finding_status",
        target_type="finding", target_id=finding.id,
        payload={"from": old_status.value, "to": payload.status.value},
    )
    db.commit()
    db.refresh(finding)
    return finding
