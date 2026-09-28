import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, JSON, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AuditLog(Base):
    """
    FR9: the highest architectural-risk item per Section 9. Baseline
    implementation chosen deliberately (see docs/workflow-state-machine.md
    and Section 9/10): "immutable" (DB-level append-only, no UPDATE/DELETE
    grants to the application role; see app/db/append_only.sql) rather than
    "tamper-evident" (hash-chained). Hash-chaining is a stretch goal only
    once FR2-FR8 are solid, so prev_hash/entry_hash columns exist now,
    nullable and unused, so that upgrade doesn't require a schema migration
    later.
    """

    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(255), nullable=False)
    target_type: Mapped[str] = mapped_column(String(100), nullable=False)
    target_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Stretch goal only (Section 9); left nullable/unused until hash-chaining
    # is actually built, so no migration is needed to add it later.
    prev_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    entry_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
