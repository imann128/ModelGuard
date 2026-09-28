"""FR13: thin read/write helpers over the system_settings key/value table."""
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.system_setting import SystemSetting

DEFAULT_DRIFT_PSI_THRESHOLD_KEY = "default_drift_psi_threshold"


def get_default_psi_threshold(db: Session) -> float:
    """DB-configured value wins if set; otherwise the hardcoded placeholder
    in Settings (see app/core/config.py), the same fallback chain as any
    other settings override."""
    row = db.get(SystemSetting, DEFAULT_DRIFT_PSI_THRESHOLD_KEY)
    if row is not None:
        return float(row.value)
    return settings.default_drift_psi_threshold


def set_default_psi_threshold(db: Session, value: float) -> SystemSetting:
    row = db.get(SystemSetting, DEFAULT_DRIFT_PSI_THRESHOLD_KEY)
    if row is None:
        row = SystemSetting(key=DEFAULT_DRIFT_PSI_THRESHOLD_KEY, value=str(value))
        db.add(row)
    else:
        row.value = str(value)
    return row
