"""
FR12: in-app notifications (table + list/read API). Section 3/10 is
explicit: build in-app first, email only if time allows (it wasn't, this
weekend; see docs/scope-cuts.md-equivalent note in the README). This module
is the single place that decides who gets notified for a workflow
transition, so that logic isn't duplicated or drifted across call sites.
"""
import uuid

from sqlalchemy.orm import Session

from app.models.enums import NotificationType, WorkflowState
from app.models.model import ModelRecord
from app.models.notification import Notification

# Who to notify for each transition, by role relative to the model. The
# actor who just performed the transition is deliberately excluded: you
# don't need a notification about your own action.
_RECIPIENTS_FOR_TRANSITION = {
    (WorkflowState.SUBMITTED, WorkflowState.UNDER_REVIEW): ["owner"],
    (WorkflowState.UNDER_REVIEW, WorkflowState.CHALLENGE): ["owner"],
    (WorkflowState.CHALLENGE, WorkflowState.UNDER_REVIEW): ["assigned_validator"],
    (WorkflowState.UNDER_REVIEW, WorkflowState.SIGN_OFF): ["owner", "assigned_validator"],
}


def notify_workflow_transition(
    db: Session,
    model: ModelRecord,
    from_state: WorkflowState,
    to_state: WorkflowState,
    actor_id: uuid.UUID,
    note: str,
) -> list[Notification]:
    roles_to_notify = _RECIPIENTS_FOR_TRANSITION.get((from_state, to_state), [])
    recipient_ids: set[uuid.UUID] = set()
    for role in roles_to_notify:
        recipient_id = getattr(model, f"{role}_id" if role != "owner" else "owner_id")
        if recipient_id and recipient_id != actor_id:
            recipient_ids.add(recipient_id)

    payload = {
        "model_id": str(model.id),
        "model_name": model.name,
        "from_state": from_state.value,
        "to_state": to_state.value,
        "note": note,
    }
    notifications = []
    for user_id in recipient_ids:
        n = Notification(user_id=user_id, type=NotificationType.WORKFLOW_STATE_CHANGE, payload=payload)
        db.add(n)
        notifications.append(n)
    return notifications
