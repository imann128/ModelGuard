import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Document(Base):
    """
    FR5, simplified per the spec's explicit scope cut: an append-only
    changelog (every edit is a new row referencing the same document_group_id)
    rather than true version control with diffing/rollback. This satisfies
    the audit-trail spirit of the requirement without the engineering cost
    of a real version-control system (Section 3/10).
    """

    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Groups successive versions of "the same" document together; each new
    # version is a new row, never an UPDATE of a prior one.
    document_group_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)

    model_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("models.id"), nullable=False, index=True)
    file_ref: Mapped[str] = mapped_column(String(1024), nullable=False)
    version_note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    uploaded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
