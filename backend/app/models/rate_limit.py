import uuid
from datetime import datetime

from sqlalchemy import DateTime, Index, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RateLimitHit(Base):
    """
    One row per allowed attempt against a rate-limited key (an IP for login,
    a user id for MFA verification -- see app/core/rate_limit.py). Backed by
    Postgres instead of the earlier in-memory dict specifically so multiple
    uvicorn worker processes (or horizontally scaled instances) share one
    view of a key's attempt history: the previous version reset per-process
    and handed each worker its own full attempt budget independently,
    silently multiplying the effective limit by however many workers were
    running and defeating the whole point of the throttle under >1 worker.
    Rows past their window are pruned by check_rate_limit() itself on every
    call, so this table never accumulates unbounded history.
    """

    __tablename__ = "rate_limit_hits"
    __table_args__ = (Index("ix_rate_limit_hits_key_hit_at", "key", "hit_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    key: Mapped[str] = mapped_column(String(255), nullable=False)
    hit_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
