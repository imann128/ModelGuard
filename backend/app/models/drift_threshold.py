import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import MetricType


class DriftThreshold(Base):
    """
    FR7: configurable per model, per metric (Section 3's explicit
    instruction: never hardcode the drift threshold). One row per
    (model_id, metric_type); absence of a row means no alerting is
    configured for that metric on that model, since we do not silently apply
    an invented default for metrics the spec gives no basis for (KS/AUC/Gini/
    backtest). Only PSI gets a seeded default (0.2, from
    Settings.default_drift_psi_threshold), and only because Section 3/7
    explicitly names that as "a commonly cited industry rule of thumb...
    a placeholder pending real domain calibration". Everything else is
    left unset until a human sets it.
    """

    __tablename__ = "drift_thresholds"
    __table_args__ = (UniqueConstraint("model_id", "metric_type", name="uq_model_metric_threshold"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("models.id"), nullable=False, index=True)
    metric_type: Mapped[MetricType] = mapped_column(nullable=False)
    threshold: Mapped[float] = mapped_column(Float, nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
