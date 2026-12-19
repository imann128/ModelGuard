import uuid
from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import MetricType



# NFR hardening: every metric-ingestion array gets an upper bound, not just
# a lower one. Without a max_length, a single request could carry an
# arbitrarily large JSON array: cheap for a client to construct, expensive
# for the server to parse/validate/hold in memory, and easy to fire
# repeatedly (this endpoint isn't rate-limited the way /auth/login is,
# since it requires a valid JWT). 1,000,000 rows is far beyond any
# realistic single scoring batch for this build's scale, so it costs
# nothing for legitimate use while closing off unbounded-payload abuse.
_MAX_METRIC_ARRAY_LENGTH = 1_000_000


class _FiniteModel(BaseModel):
    """Rejects NaN and Infinity, which JSON parsers accept and metrics cannot use."""

    model_config = {"allow_inf_nan": False}


class ClassifierMetricRequest(_FiniteModel):
    """AUC / Gini / KS all derive from the same (y_true, y_score) inputs."""

    y_true: list[int] = Field(..., min_length=2, max_length=_MAX_METRIC_ARRAY_LENGTH)
    y_score: list[float] = Field(..., min_length=2, max_length=_MAX_METRIC_ARRAY_LENGTH)
    metric_types: list[MetricType] = Field(
        default=[MetricType.AUC, MetricType.GINI, MetricType.KS],
        description="Which of AUC/GINI/KS to compute from this data. Defaults to all three.",
    )

    @model_validator(mode="after")
    def _lengths_match(self):
        if len(self.y_true) != len(self.y_score):
            raise ValueError("y_true and y_score must be the same length")
        if not set(self.y_true).issubset({0, 1}):
            raise ValueError("y_true must contain only 0/1 labels")
        for mt in self.metric_types:
            if mt not in (MetricType.AUC, MetricType.GINI, MetricType.KS):
                raise ValueError(f"{mt} is not a classifier metric; use the appropriate endpoint")
        return self


class BacktestMetricRequest(_FiniteModel):
    y_true: list[int] = Field(..., min_length=1, max_length=_MAX_METRIC_ARRAY_LENGTH)
    y_pred_proba: list[float] = Field(..., min_length=1, max_length=_MAX_METRIC_ARRAY_LENGTH)

    @model_validator(mode="after")
    def _lengths_match(self):
        if len(self.y_true) != len(self.y_pred_proba):
            raise ValueError("y_true and y_pred_proba must be the same length")
        return self


class PsiMetricRequest(_FiniteModel):
    expected: list[float] = Field(..., min_length=10, max_length=_MAX_METRIC_ARRAY_LENGTH)
    actual: list[float] = Field(..., min_length=1, max_length=_MAX_METRIC_ARRAY_LENGTH)
    bins: int = Field(default=10, ge=2, le=50)


class MetricOut(BaseModel):
    id: uuid.UUID
    model_id: uuid.UUID
    metric_type: MetricType
    value: float
    details: dict | None
    computed_at: datetime

    model_config = {"from_attributes": True, "protected_namespaces": ()}


class DriftThresholdSet(BaseModel):
    metric_type: MetricType
    threshold: float = Field(..., ge=0, le=10)
    rationale: str = Field(..., min_length=1, max_length=2000, description="Required: no silent/undocumented thresholds")

    @field_validator("rationale")
    @classmethod
    def _rationale_has_text(cls, v: str) -> str:
        """min_length=1 alone lets a single space through, which satisfies
        the letter of "rationale required" but not its point (an audited,
        human-readable reason for the threshold)."""
        v = v.strip()
        if not v:
            raise ValueError("A rationale is required when setting a drift threshold")
        return v


class DriftThresholdOut(BaseModel):
    id: uuid.UUID
    model_id: uuid.UUID
    metric_type: MetricType
    threshold: float
    rationale: str
    updated_at: datetime

    model_config = {"from_attributes": True, "protected_namespaces": ()}


class EffectiveThresholdOut(BaseModel):
    """What a monitoring chart should draw as the threshold line for one
    metric type: the same value app/services/drift.py would alert against,
    never a second, independently-derived number. `source` is "none" when
    no threshold applies (draw no line); admin.py's own read of the raw
    system-default setting stays admin-only: this only ever exposes the
    resolved value actually in effect for a given model+metric, not the
    global setting itself."""

    metric_type: MetricType
    threshold: float | None
    source: str  # "model_specific" | "system_default" | "none"
