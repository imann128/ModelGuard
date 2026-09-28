import enum


class RoleName(str, enum.Enum):
    """
    Section 2: five roles exactly. A user may hold more than one (Section 2's
    design tradeoff: multiple roles per user allowed, conflict-of-interest
    enforced at the permission-check layer, not by exclusivity in the schema).
    """

    MODEL_OWNER = "model_owner"
    VALIDATOR = "validator"
    MRM_COMMITTEE = "mrm_committee"
    AUDITOR = "auditor"
    ADMIN = "admin"


class ModelTier(str, enum.Enum):
    TIER_1 = "tier_1"
    TIER_2 = "tier_2"
    TIER_3 = "tier_3"


class WorkflowState(str, enum.Enum):
    """See docs/workflow-state-machine.md: this is the authoritative source
    for what states/transitions exist. Do not add a state here without
    updating that doc first."""

    SUBMITTED = "submitted"
    UNDER_REVIEW = "under_review"
    CHALLENGE = "challenge"
    SIGN_OFF = "sign_off"


class MetricType(str, enum.Enum):
    PSI = "psi"
    KS = "ks"
    AUC = "auc"
    GINI = "gini"
    BACKTEST = "backtest"


class FindingStatus(str, enum.Enum):
    OPEN = "open"
    IN_REMEDIATION = "in_remediation"
    RESOLVED = "resolved"


class NotificationType(str, enum.Enum):
    WORKFLOW_STATE_CHANGE = "workflow_state_change"
    DRIFT_ALERT = "drift_alert"
    FINDING_DUE = "finding_due"
