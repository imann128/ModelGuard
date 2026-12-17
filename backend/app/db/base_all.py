"""
Import every model here so Base.metadata is fully populated for Alembic
autogenerate and for anything else that needs the complete schema. Import
this module (not app.db.base directly) when you need all models registered.
Keep this list in sync with app/models/.
"""
from app.db.base import Base  # noqa: F401
from app.models.user import User, Role, UserRole  # noqa: F401
from app.models.model import ModelRecord  # noqa: F401
from app.models.workflow import WorkflowTransition  # noqa: F401
from app.models.document import Document  # noqa: F401
from app.models.metric import Metric  # noqa: F401
from app.models.finding import Finding  # noqa: F401
from app.models.audit import AuditLog  # noqa: F401
from app.models.notification import Notification  # noqa: F401
from app.models.regulatory import RegulatoryMapping  # noqa: F401
from app.models.drift_threshold import DriftThreshold  # noqa: F401
from app.models.system_setting import SystemSetting  # noqa: F401
from app.models.contact_request import ContactRequest  # noqa: F401
from app.models.rate_limit import RateLimitHit  # noqa: F401
