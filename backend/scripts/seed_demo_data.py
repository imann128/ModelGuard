"""Seed realistic demo data so the app has something to look at beyond an
empty list, for a live demo or just to see the real (populated) UI rather
than the empty state. Run once against a fresh database, after seed_admin:
`python -m scripts.seed_demo_data`.

Idempotent: safe to re-run, it skips anything that already exists by name
rather than creating duplicates.
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.enums import FindingStatus, MetricType, ModelTier, RoleName, WorkflowState
from app.models.finding import Finding
from app.models.metric import Metric
from app.models.model import ModelRecord
from app.models.user import Role, User, UserRole

ADMIN_EMAIL = "admin@modelguard.example"
DEMO_MODEL_NAME = "Credit Risk Scorecard v3"


def get_or_create_role(db, name: RoleName) -> Role:
    role = db.scalar(select(Role).where(Role.name == name))
    if role is None:
        role = Role(name=name)
        db.add(role)
        db.flush()
    return role


def grant_role(db, user: User, role: Role) -> None:
    existing = db.scalar(
        select(UserRole).where(UserRole.user_id == user.id, UserRole.role_id == role.id)
    )
    if existing is None:
        db.add(UserRole(user_id=user.id, role_id=role.id))


if __name__ == "__main__":
    db = SessionLocal()

    admin = db.scalar(select(User).where(User.email == ADMIN_EMAIL))
    if admin is None:
        print(f"No admin user found ({ADMIN_EMAIL}). Run scripts/seed_admin first.")
        sys.exit(1)

    # Grant the demo account every role so one login can drive the whole
    # workflow (register, review, sign off) without juggling multiple
    # users just to see the app work end to end.
    for role_name in (RoleName.MODEL_OWNER, RoleName.VALIDATOR, RoleName.MRM_COMMITTEE):
        grant_role(db, admin, get_or_create_role(db, role_name))
    db.commit()
    print(f"Granted model_owner/validator/mrm_committee to {ADMIN_EMAIL}")

    model = db.scalar(select(ModelRecord).where(ModelRecord.name == DEMO_MODEL_NAME))
    if model is not None:
        print(f"Demo model already exists: {DEMO_MODEL_NAME}")
    else:
        model = ModelRecord(
            name=DEMO_MODEL_NAME,
            owner_id=admin.id,
            assigned_validator_id=admin.id,
            purpose="PD estimation for retail lending",
            methodology="Logistic regression, WOE-binned features",
            data_lineage="Core banking system -> data warehouse -> feature store",
            tier=ModelTier.TIER_3,
            tier_rationale="High materiality: directly drives credit decisions for retail loans.",
            status=WorkflowState.SIGN_OFF,
        )
        db.add(model)
        db.flush()

        # Ten days of metrics per type, trending toward a breach on PSI/AUC
        # near the end so the monitoring dashboard has something worth
        # looking at (a flat line is a worse demo than a real drift story).
        now = datetime.now(timezone.utc)
        series = {
            MetricType.PSI: [0.04, 0.05, 0.06, 0.08, 0.09, 0.11, 0.14, 0.19, 0.27, 0.348],
            MetricType.KS: [0.55, 0.52, 0.50, 0.47, 0.44, 0.41, 0.38, 0.35, 0.32, 0.300],
            MetricType.AUC: [0.81, 0.80, 0.79, 0.78, 0.775, 0.77, 0.76, 0.755, 0.65, 0.649],
            MetricType.GINI: [0.62, 0.60, 0.58, 0.56, 0.54, 0.52, 0.48, 0.42, 0.32, 0.298],
            MetricType.BACKTEST: [0.18, 0.19, 0.185, 0.20, 0.21, 0.205, 0.215, 0.22, 0.218, 0.225],
        }
        for metric_type, values in series.items():
            for i, value in enumerate(values):
                db.add(
                    Metric(
                        model_id=model.id,
                        metric_type=metric_type,
                        value=value,
                        computed_at=now - timedelta(days=(len(values) - 1 - i)),
                    )
                )

        db.add(
            Finding(
                model_id=model.id,
                description="PSI computation uses stale reference window",
                assigned_to=admin.id,
                created_by=admin.id,
                status=FindingStatus.IN_REMEDIATION,
            )
        )

        db.commit()
        print(f"Created demo model: {DEMO_MODEL_NAME} (with 10 days of metrics and 1 finding)")

    db.close()
