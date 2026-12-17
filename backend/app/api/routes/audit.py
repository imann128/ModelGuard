"""
FR9 read side: the Audit log page and each model's Audit trail tab.
Read-only by construction: this router has no write routes, and the table
itself rejects UPDATE/DELETE/TRUNCATE at the database layer
(app/db/append_only.sql).
"""
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.pagination import Pagination, pagination_params
from app.db.session import get_db
from app.models.audit import AuditLog
from app.models.finding import Finding
from app.models.user import User
from app.schemas.audit import AuditEntryOut

router = APIRouter(prefix="/api/audit-log", tags=["audit"])

# The Audit log page's "action type" filter, mapped to the action names
# write_audit_log is called with across the codebase.
_CATEGORY_ACTIONS = {
    "workflow": ["workflow_transition:%"],
    "model": ["register_model", "update_model", "update_tier"],
    "finding": ["create_finding", "update_finding_status"],
    "document": ["upload_document"],
    "metric": ["ingest_metrics", "set_drift_threshold", "drift_alert"],
    "report": ["export_%"],
    "user": ["login", "create_user", "set_user_roles", "mfa_%"],
    "settings": ["set_default_psi_threshold", "update_contact_request"],
}


@router.get("", response_model=list[AuditEntryOut])
def list_audit_log(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    page: Pagination = Depends(pagination_params),
    category: str | None = Query(default=None, description="workflow, model, finding, document, report, user, settings, metric"),
    model_id: uuid.UUID | None = Query(default=None, description="Entries about this model, including its findings."),
    q: str | None = Query(default=None, max_length=100, description="Search actor name or action."),
):
    stmt = select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id)
    if category:
        patterns = _CATEGORY_ACTIONS.get(category)
        if patterns is None:
            # An unknown category returns nothing rather than everything.
            return []
        stmt = stmt.where(or_(*[AuditLog.action.like(p) for p in patterns]))
    if model_id is not None:
        finding_ids = select(Finding.id).where(Finding.model_id == model_id)
        stmt = stmt.where(
            or_(
                AuditLog.target_id == model_id,
                AuditLog.target_id.in_(finding_ids),
                cast(AuditLog.payload, String).contains(str(model_id)),
            )
        )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(pattern), AuditLog.action.ilike(pattern)))
    stmt = stmt.order_by(AuditLog.created_at.desc(), AuditLog.seq.desc().nulls_last())
    stmt = stmt.limit(page.limit).offset(page.offset)

    return [
        AuditEntryOut(
            id=entry.id,
            seq=entry.seq,
            actor_id=entry.actor_id,
            actor_name=actor_name,
            action=entry.action,
            target_type=entry.target_type,
            target_id=entry.target_id,
            payload=entry.payload,
            created_at=entry.created_at,
        )
        for entry, actor_name in db.execute(stmt)
    ]
