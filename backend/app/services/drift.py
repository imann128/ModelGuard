"""
FR7: drift detection. A threshold check that runs after every metric is
stored: if a DriftThreshold row exists for (model_id, metric_type) and the
new value crosses it in the "bad" direction, create a Notification for the
model's owner and assigned validator (the two people who need to act on it)
and log to audit_log. No row configured for that metric = no check
performed (see app/models/drift_threshold.py for why we don't fabricate
defaults beyond PSI).

Direction matters and is metric-specific, not a single ">" for everything:
  - PSI, BACKTEST (Brier: lower is better, an error metric): alert when the
    value rises to or above the threshold (population drift / calibration
    error got worse).
  - AUC, GINI, KS (higher is better: more discriminatory power): alert when
    the value falls to or below the threshold (model's discrimination
    degraded).
Getting this backwards (e.g. alerting when AUC goes up) would be a silent,
plausible-looking bug of exactly the kind Section 9 warns about, so it's
made explicit here as a lookup table, not inferred ad hoc per call site.
"""
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.drift_threshold import DriftThreshold
from app.models.enums import MetricType, NotificationType
from app.models.metric import Metric
from app.models.model import ModelRecord
from app.models.notification import Notification
from app.services.audit import write_audit_log
from app.services.system_settings import get_default_psi_threshold

# True = "alert when value >= threshold" (higher is worse)
# False = "alert when value <= threshold" (lower is worse)
_HIGHER_IS_WORSE = {
    MetricType.PSI: True,
    MetricType.BACKTEST: True,
    MetricType.AUC: False,
    MetricType.GINI: False,
    MetricType.KS: False,
}


def _resolve_from_override(
    override: DriftThreshold | None, metric_type: MetricType, db: Session
) -> tuple[float | None, str]:
    if override is not None:
        return override.threshold, "model_specific"
    if metric_type == MetricType.PSI:
        return get_default_psi_threshold(db), "system_default"
    return None, "none"


def resolve_effective_threshold(
    db: Session, model_id: uuid.UUID, metric_type: MetricType
) -> tuple[float | None, str]:
    """The single source of truth for "what threshold applies right now",
    used by check_and_alert (to decide whether to fire a notification) for
    a single just-computed metric. For resolving all metric types at once
    (the /drift-thresholds/effective list endpoint), use
    resolve_effective_thresholds_bulk instead: calling this in a per-type
    loop was the load test's own first finding, since 5 separate
    DriftThreshold queries were needed where one suffices (see
    docs/scope-cuts.md's NFR section for the measured before/after).

    Returns (threshold_value, source) where source is one of:
      "model_specific": a DriftThreshold row exists for this model+metric
      "system_default": PSI only, no per-model row, falls back to the
                         admin-configured (or built-in) default
      "none": no threshold applies; caller should not alert or draw a line
    """
    threshold_row = db.scalar(
        select(DriftThreshold).where(
            DriftThreshold.model_id == model_id,
            DriftThreshold.metric_type == metric_type,
        )
    )
    return _resolve_from_override(threshold_row, metric_type, db)


def resolve_effective_thresholds_bulk(
    db: Session, model_id: uuid.UUID
) -> dict[MetricType, tuple[float | None, str]]:
    """Same resolution rule as resolve_effective_threshold, for every
    MetricType at once, in one DriftThreshold query instead of one per
    type; this is what the /drift-thresholds/effective endpoint should
    call. Kept as a clearly-separate function (rather than an optional
    "preload" parameter bolted onto resolve_effective_threshold) so the
    single-metric call path check_and_alert depends on stays simple and
    obviously correct."""
    overrides = {
        row.metric_type: row
        for row in db.scalars(select(DriftThreshold).where(DriftThreshold.model_id == model_id))
    }
    return {
        metric_type: _resolve_from_override(overrides.get(metric_type), metric_type, db)
        for metric_type in MetricType
    }


def check_and_alert(db: Session, metric: Metric) -> list[Notification]:
    """Call after a Metric row has been added (flushed, so metric.id exists)
    within the same transaction. Returns the notifications created, if any
    (empty list if no threshold applies or nothing was breached).

    Threshold resolution: see resolve_effective_threshold. A per-model
    DriftThreshold row always wins if one exists; failing that, PSI alone
    falls back to settings.default_drift_psi_threshold (Section 7's explicit
    instruction: "pick a defensible default... make it configurable per
    model rather than hardcoding it"). No other metric type gets an invented
    default, since the SRS gives no basis for one, so AUC/GINI/KS/BACKTEST
    alert only once a human sets a threshold via PUT /drift-thresholds.
    """
    threshold_value, source = resolve_effective_threshold(db, metric.model_id, metric.metric_type)
    if threshold_value is None:
        return []

    higher_is_worse = _HIGHER_IS_WORSE[metric.metric_type]
    breached = (
        metric.value >= threshold_value if higher_is_worse else metric.value <= threshold_value
    )
    if not breached:
        return []

    model = db.get(ModelRecord, metric.model_id)
    recipients = {model.owner_id}
    if model.assigned_validator_id:
        recipients.add(model.assigned_validator_id)

    payload = {
        "model_id": str(metric.model_id),
        "model_name": model.name,
        "metric_type": metric.metric_type.value,
        "value": metric.value,
        "threshold": threshold_value,
        "threshold_source": source,
        "direction": "higher_is_worse" if higher_is_worse else "lower_is_worse",
    }

    notifications = []
    for user_id in recipients:
        notification = Notification(
            user_id=user_id, type=NotificationType.DRIFT_ALERT, payload=payload
        )
        db.add(notification)
        notifications.append(notification)

    write_audit_log(
        db,
        actor_id=None,  # system-generated, not a user action
        action="drift_alert",
        target_type="model",
        target_id=metric.model_id,
        payload=payload,
    )
    return notifications
