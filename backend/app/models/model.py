import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import ModelTier, WorkflowState


class ModelRecord(Base):
    """
    FR2/FR3: the anchor entity, almost everything else foreign-keys to this.

    Design note: `data_lineage` is free text, not a structured reference to
    upstream data sources (Section 3/FR2 tradeoff: free text is sufficient
    for a prototype; encoding a structured lineage graph would be
    over-engineering for what this build needs).

    `status` mirrors the current WorkflowState and is denormalized for fast
    reads (dashboards filter/group by it constantly); `workflow_transitions`
    is the source of truth / history. The state machine service functions
    (see app/services/workflow.py) are the only code path allowed to write
    to this column.
    """

    __tablename__ = "models"
    __table_args__ = (
        Index("ix_models_status", "status"),
        Index("ix_models_tier", "tier"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    assigned_validator_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id"), nullable=True, index=True
    )

    purpose: Mapped[str] = mapped_column(Text, nullable=False)
    methodology: Mapped[str] = mapped_column(Text, nullable=False)
    data_lineage: Mapped[str] = mapped_column(Text, nullable=False, default="")

    tier: Mapped[ModelTier] = mapped_column(nullable=False, default=ModelTier.TIER_3)
    # Section 3/FR3: tier is a manual MRM Committee judgment call, revisable
    # with a logged reason (via audit_log), not an auto-computed formula.
    tier_rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")

    status: Mapped[WorkflowState] = mapped_column(nullable=False, default=WorkflowState.SUBMITTED)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    owner: Mapped["object"] = relationship("User", foreign_keys=[owner_id])
    assigned_validator: Mapped["object | None"] = relationship(
        "User", foreign_keys=[assigned_validator_id]
    )
