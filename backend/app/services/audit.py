"""
FR9: the single write path for audit_log entries. Every mutating endpoint
calls `write_audit_log(...)` inside the same DB transaction as its actual
write, so the two either both commit or both roll back. This module is
decided in Week 1-2 deliberately (Section 8/9) precisely because retrofitting
it onto a half-built system means touching every module a second time.

Baseline immutability (Section 9): the DB-level append-only enforcement lives
in app/db/append_only.sql (REVOKE UPDATE/DELETE from the app's runtime role).
This module never issues an UPDATE or DELETE against audit_log, which is the
python-side half of the same guarantee.
"""
import uuid

from sqlalchemy.orm import Session

from app.models.audit import AuditLog


def write_audit_log(
    db: Session,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | None,
    payload: dict | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        payload=payload,
    )
    db.add(entry)
    db.flush()  # get entry.id without committing; caller controls the transaction boundary
    return entry
