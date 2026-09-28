import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RegulatoryMapping(Base):
    """
    FR11: static reference table, seeded once, rendered as reference pages
    (Section 3/6). Not a dynamically editable "library management system".

    Content discipline (Section 6, explicit): map to the general, well-known
    theme of SR 11-7 / OCC 2011-12 / SS1/23 guidance (e.g. "independent
    review"), never a specific clause number or paragraph unless someone on
    the team has actually read and confirmed the source text. Every seed row
    must carry is_illustrative=True and this table's data must never be
    presented as verified compliance mapping.
    """

    __tablename__ = "regulatory_mappings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    feature_or_control: Mapped[str] = mapped_column(String(255), nullable=False)
    clause_reference: Mapped[str] = mapped_column(String(255), nullable=False)
    source_standard: Mapped[str] = mapped_column(String(100), nullable=False)
    theme_description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_illustrative: Mapped[bool] = mapped_column(default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
