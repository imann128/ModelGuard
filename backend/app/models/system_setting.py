from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SystemSetting(Base):
    """
    FR13: "basic system settings (e.g., default drift thresholds)" per
    Section 3's explicit, deliberately minimal scope for the admin panel.
    A plain key/value table, Admin-editable. Values are stored as text and
    parsed by whatever reads them (see app/services/drift.py); this is
    intentionally not a generic settings framework, just enough to make the
    PSI default configurable without a code deploy.
    """

    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(500), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
