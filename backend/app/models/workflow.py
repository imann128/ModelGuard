import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import WorkflowState


class WorkflowTransition(Base):
    """
    Append-only history of the FR4 state machine (see
    docs/workflow-state-machine.md). Kept as its own table, separate from the
    generic `audit_log`, because it is domain-specific and structured
    (from_state/to_state validated against the transition table) rather than
    a generic (actor, action, target) record (Section 5's flagged tradeoff).

    No UPDATE/DELETE application-role grant on this table (see
    app/db/append_only.sql), the same append-only enforcement principle as
    audit_log.
    """

    __tablename__ = "workflow_transitions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("models.id"), nullable=False, index=True)
    actor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)

    from_state: Mapped[WorkflowState] = mapped_column(nullable=False)
    to_state: Mapped[WorkflowState] = mapped_column(nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
