import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Index, JSON, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import MetricType


class Metric(Base):
    """
    FR6: time-series, one row per observation (not one row per model), per
    Section 5's explicit shape. `details` carries whatever inputs produced
    the value (e.g. bin edges for PSI, sample sizes) so a metric can be
    spot-checked/audited later, not just trusted at face value.
    """

    __tablename__ = "metrics"
    __table_args__ = (
        Index("ix_metrics_model_type_time", "model_id", "metric_type", "computed_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("models.id"), nullable=False, index=True)
    metric_type: Mapped[MetricType] = mapped_column(nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
