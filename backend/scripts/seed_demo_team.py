"""Seed a small demo organisation for the live demo: one account per role
and a portfolio of models spread across every workflow state, created
through the real service layer so the audit log, workflow history,
findings and notifications are all genuine.

    python -m scripts.seed_demo_team

Accounts (all share one password, read from SEED_DEMO_PASSWORD in
backend/.env; never committed):
    owner@modelguard.example       Model Owner
    validator@modelguard.example   Validator
    committee@modelguard.example   MRM Committee
    auditor@modelguard.example     Auditor
    admin@modelguard.example       Admin (created by scripts/seed_admin.py)

Idempotent: re-running skips users and models that already exist.
"""
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.enums import FindingStatus, MetricType, ModelTier, RoleName, WorkflowState
from app.models.finding import Finding
from app.models.metric import Metric
from app.models.model import ModelRecord
from app.models.user import Role, User, UserRole
from app.services import workflow
from app.services.audit import write_audit_log
from app.services.drift import check_and_alert

TEAM = [
    ("owner@modelguard.example", "Sara Khan", RoleName.MODEL_OWNER),
    ("validator@modelguard.example", "Bilal Ahmed", RoleName.VALIDATOR),
    ("committee@modelguard.example", "Hina Raza", RoleName.MRM_COMMITTEE),
    ("auditor@modelguard.example", "Omar Farooq", RoleName.AUDITOR),
]

# name, purpose, methodology, lineage, tier, rationale, target state
PORTFOLIO = [
    ("Retail PD Scorecard", "Probability of default for retail personal loans",
     "Logistic regression, WOE-binned features", "Core banking -> warehouse, 2019-2025",
     ModelTier.TIER_1, "Drives credit decisions on the largest retail book.", WorkflowState.SIGN_OFF),
    ("Card Fraud Detector", "Real-time card transaction fraud scoring",
     "Gradient boosted trees", "Card switch events, rolling 18 months",
     ModelTier.TIER_1, "Customer-facing, real-time, high loss exposure.", WorkflowState.CHALLENGE),
    ("SME Credit Scorecard", "Credit limit setting for SME borrowers",
     "Logistic regression scorecard", "SME loan system, 2020-2025",
     ModelTier.TIER_2, "Material but smaller book than retail.", WorkflowState.UNDER_REVIEW),
    ("IFRS 9 LGD Model", "Loss given default for provisioning",
     "Beta regression on workout recoveries", "Recoveries ledger, 2015-2025",
     ModelTier.TIER_2, "Feeds quarterly provisioning.", WorkflowState.SIGN_OFF),
    ("Collections Prioritiser", "Ranks delinquent accounts for outreach",
     "Random forest", "Collections CRM, 2023-2025",
     ModelTier.TIER_3, "Operational, human in the loop.", WorkflowState.SUBMITTED),
]

PSI_SERIES = {
    "Retail PD Scorecard": [0.04, 0.05, 0.06, 0.07, 0.09, 0.11, 0.14, 0.19, 0.23],
    "Card Fraud Detector": [0.06, 0.08, 0.10, 0.12, 0.15, 0.18, 0.22, 0.27, 0.31],
    "SME Credit Scorecard": [0.03, 0.03, 0.04, 0.05, 0.05, 0.06, 0.07, 0.07, 0.08],
    "IFRS 9 LGD Model": [0.02, 0.03, 0.03, 0.04, 0.04, 0.05, 0.05, 0.06, 0.06],
}
AUC_SERIES = [0.81, 0.80, 0.80, 0.79, 0.78, 0.78, 0.77, 0.76, 0.75]


def get_or_create_user(db, email, name, role_name, password):
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(name=name, email=email, password_hash=hash_password(password))
        db.add(user)
        db.flush()
    role = db.scalar(select(Role).where(Role.name == role_name))
    if role is None:
        role = Role(name=role_name)
        db.add(role)
        db.flush()
    if not db.scalar(select(UserRole).where(UserRole.user_id == user.id, UserRole.role_id == role.id)):
        db.add(UserRole(user_id=user.id, role_id=role.id))
    db.commit()
    db.refresh(user)
    return user


def main():
    password = os.environ.get("SEED_DEMO_PASSWORD")
    if not password or len(password) < 8:
        print("Set SEED_DEMO_PASSWORD (8+ characters) in backend/.env or the environment first.")
        sys.exit(1)

    db = SessionLocal()
    users = {role: get_or_create_user(db, email, name, role, password) for email, name, role in TEAM}
    owner, validator = users[RoleName.MODEL_OWNER], users[RoleName.VALIDATOR]
    committee = users[RoleName.MRM_COMMITTEE]

    now = datetime.now(timezone.utc)
    for name, purpose, method, lineage, tier, rationale, target in PORTFOLIO:
        if db.scalar(select(ModelRecord).where(ModelRecord.name == name)):
            print(f"exists: {name}")
            continue
        model = ModelRecord(name=name, owner_id=owner.id, purpose=purpose, methodology=method,
                            data_lineage=lineage, tier=tier, tier_rationale=rationale)
        db.add(model)
        db.flush()
        write_audit_log(db, actor_id=owner.id, action="register_model", target_type="model", target_id=model.id)
        db.commit()

        if target != WorkflowState.SUBMITTED:
            workflow.submit_to_review(db, model, validator, "Starting independent validation")
        if name == "Retail PD Scorecard":
            workflow.raise_challenge(db, model, validator, "Out-of-time sample missing from validation pack")
            workflow.respond_to_challenge(db, model, owner, "Added 2024 out-of-time sample, AUC 0.78")
            workflow.sign_off(db, model, committee, "Approved for use until next annual review")
        elif target == WorkflowState.CHALLENGE:
            workflow.raise_challenge(db, model, validator, "PSI above 0.25 on merchant category feature")
        elif target == WorkflowState.SIGN_OFF:
            workflow.sign_off(db, model, committee, "Approved")

        for i, value in enumerate(PSI_SERIES.get(name, [])):
            metric = Metric(model_id=model.id, metric_type=MetricType.PSI, value=value,
                            computed_at=now - timedelta(days=30 * (8 - i)))
            db.add(metric)
            db.flush()
            if i == 8:
                check_and_alert(db, metric)
        if name in PSI_SERIES:
            for i, value in enumerate(AUC_SERIES):
                db.add(Metric(model_id=model.id, metric_type=MetricType.AUC, value=value,
                              computed_at=now - timedelta(days=30 * (8 - i))))
            write_audit_log(db, actor_id=validator.id, action="ingest_metrics", target_type="model",
                            target_id=model.id, payload={"metric_types": ["psi", "auc"]})
        db.commit()
        print(f"created: {name} ({model.status.value})")

    sme = db.scalar(select(ModelRecord).where(ModelRecord.name == "SME Credit Scorecard"))
    if sme and not db.scalar(select(Finding).where(Finding.model_id == sme.id)):
        finding = Finding(model_id=sme.id, description="Reject inference approach is undocumented",
                          assigned_to=owner.id, created_by=validator.id, status=FindingStatus.OPEN,
                          due_date=date.today() + timedelta(days=5))
        db.add(finding)
        db.flush()
        write_audit_log(db, actor_id=validator.id, action="create_finding", target_type="finding",
                        target_id=finding.id, payload={"model_id": str(sme.id)})
        db.commit()
    db.close()
    print("Demo team ready. Accounts: " + ", ".join(email for email, _, _ in TEAM))


if __name__ == "__main__":
    main()
