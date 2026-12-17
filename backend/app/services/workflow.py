"""
FR4: implements exactly the state machine in docs/workflow-state-machine.md.
Four transition functions, each with its own permission check, each atomic
with its workflow_transitions row and its audit_log entry. This module is
the only code path allowed to write to ModelRecord.status: do not add a
generic set_status() anywhere, and do not change models.status outside this
file. That constraint is what keeps FR4 an actual state machine instead of
"a status string with scattered if-statements" (Section 3's explicit
warning).
"""
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.enums import FindingStatus, RoleName, WorkflowState
from app.models.finding import Finding
from app.models.model import ModelRecord
from app.models.user import User
from app.models.workflow import WorkflowTransition
from app.services.audit import write_audit_log
from app.services.notifications import notify_workflow_transition


class IllegalTransitionError(HTTPException):
    def __init__(self, detail: str):
        super().__init__(status_code=status.HTTP_409_CONFLICT, detail=detail)


def _record_transition(
    db: Session, model: ModelRecord, actor: User, from_state: WorkflowState,
    to_state: WorkflowState, note: str,
) -> None:
    model.status = to_state
    db.add(
        WorkflowTransition(
            model_id=model.id, actor_id=actor.id,
            from_state=from_state, to_state=to_state, note=note,
        )
    )
    write_audit_log(
        db, actor_id=actor.id, action=f"workflow_transition:{from_state.value}->{to_state.value}",
        target_type="model", target_id=model.id, payload={"note": note},
    )
    # FR12: notify whoever needs to act next (never the actor themselves;
    # see app/services/notifications.py for the recipient table).
    notify_workflow_transition(db, model, from_state, to_state, actor.id, note)


def submit_to_review(db: Session, model: ModelRecord, actor: User, note: str = "") -> ModelRecord:
    """Transition #1: SUBMITTED -> UNDER_REVIEW. Validator only, and never
    the model's own owner (conflict-of-interest, Section 2)."""
    if model.status != WorkflowState.SUBMITTED:
        raise IllegalTransitionError(f"Model is in {model.status.value}, not submitted")
    if not actor.has_role(RoleName.VALIDATOR):
        raise IllegalTransitionError("Only a Validator can move a model into review")
    if actor.id == model.owner_id:
        raise IllegalTransitionError(
            "Conflict of interest: a model's owner cannot also validate it"
        )

    model.assigned_validator_id = actor.id
    _record_transition(db, model, actor, WorkflowState.SUBMITTED, WorkflowState.UNDER_REVIEW, note)
    db.commit()
    db.refresh(model)
    return model


def raise_challenge(
    db: Session, model: ModelRecord, actor: User, reason: str
) -> ModelRecord:
    """Transition #2: UNDER_REVIEW -> CHALLENGE. Only the Validator assigned
    to this model (not any validator) may challenge it, and a reason is
    mandatory: it becomes a linked finding assigned back to the owner."""
    if model.status != WorkflowState.UNDER_REVIEW:
        raise IllegalTransitionError(f"Model is in {model.status.value}, not under review")
    if actor.id != model.assigned_validator_id:
        raise IllegalTransitionError("Only the validator assigned to this model can challenge it")
    if not actor.has_role(RoleName.VALIDATOR):
        raise IllegalTransitionError("You no longer hold the Validator role")
    if not reason.strip():
        raise IllegalTransitionError("A challenge requires a non-empty reason")

    db.add(
        Finding(
            model_id=model.id, description=reason, assigned_to=model.owner_id,
            created_by=actor.id, status=FindingStatus.OPEN,
        )
    )
    _record_transition(db, model, actor, WorkflowState.UNDER_REVIEW, WorkflowState.CHALLENGE, reason)
    db.commit()
    db.refresh(model)
    return model


def respond_to_challenge(
    db: Session, model: ModelRecord, actor: User, response: str
) -> ModelRecord:
    """Transition #3: CHALLENGE -> UNDER_REVIEW. Only the model's owner
    responds (Section 2: owners "respond to validator findings"); this does
    not resolve the finding, it marks it in_remediation for the validator to
    close on next review."""
    if model.status != WorkflowState.CHALLENGE:
        raise IllegalTransitionError(f"Model is in {model.status.value}, not challenged")
    if actor.id != model.owner_id:
        raise IllegalTransitionError("Only the model's owner can respond to a challenge")
    if not response.strip():
        raise IllegalTransitionError("A response requires non-empty text")

    open_finding = (
        db.query(Finding)
        .filter(Finding.model_id == model.id, Finding.status == FindingStatus.OPEN)
        .order_by(Finding.created_at.desc())
        .first()
    )
    if open_finding is not None:
        open_finding.status = FindingStatus.IN_REMEDIATION

    _record_transition(db, model, actor, WorkflowState.CHALLENGE, WorkflowState.UNDER_REVIEW, response)
    db.commit()
    db.refresh(model)
    return model


def sign_off(db: Session, model: ModelRecord, actor: User, note: str = "") -> ModelRecord:
    """Transition #4: UNDER_REVIEW -> SIGN_OFF. MRM Committee only, terminal.
    Deliberately unreachable directly from CHALLENGE (see design doc): a
    challenged model must loop back through review first."""
    if model.status != WorkflowState.UNDER_REVIEW:
        raise IllegalTransitionError(
            f"Model is in {model.status.value}; sign-off is only legal from under_review"
        )
    if not actor.has_role(RoleName.MRM_COMMITTEE):
        raise IllegalTransitionError("Only MRM Committee can execute sign-off")
    if actor.id == model.owner_id:
        raise IllegalTransitionError("Conflict of interest: a model's owner cannot sign it off")

    _record_transition(db, model, actor, WorkflowState.UNDER_REVIEW, WorkflowState.SIGN_OFF, note)
    db.commit()
    db.refresh(model)
    return model
