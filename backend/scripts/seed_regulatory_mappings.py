"""
FR11 seed data. Per Section 6's explicit discipline: map each control to the
general, well-known theme of SR 11-7 / OCC 2011-12 / SS1/23 guidance, not
a specific clause number or paragraph, since no one on this team has read
and confirmed the actual source text against these mappings. `clause_reference`
below holds a theme label, not a fabricated section number, and every row
carries is_illustrative=True.

Run once per fresh database: `python -m scripts.seed_regulatory_mappings`.
Safe to re-run: it upserts by (feature_or_control, source_standard).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.regulatory import RegulatoryMapping

# Each row: a control ModelGuard actually implements (not an aspirational
# one), the SRS-named standard it's most commonly associated with, a THEME
# (not a clause number), and a one-line description of the theme.
MAPPINGS = [
    (
        "Independent Validator role, barred from validating models they own",
        "SR 11-7",
        "Effective challenge / independence of validation",
        "SR 11-7's central organizing principle is that model validation must "
        "be performed by staff independent of model development, with the "
        "authority and incentive to identify problems.",
    ),
    (
        "Server-side RBAC enforced on every endpoint, least-privilege by role",
        "OCC 2011-12",
        "Governance and organizational structure",
        "Regulatory guidance on model risk management expects clearly defined "
        "roles, responsibilities, and access controls as part of the "
        "governance framework, not merely front-end restrictions.",
    ),
    (
        "Explicit validation workflow (submit -> review -> challenge -> sign-off)",
        "SR 11-7",
        "Documented, repeatable validation process",
        "Validation is expected to follow a defined, repeatable process "
        "rather than ad hoc review, with a clear record of what was done.",
    ),
    (
        "Append-only audit log covering every write across the system",
        "SS1/23",
        "Documentation and record-keeping for supervisory review",
        "Supervisory guidance emphasizes that firms must be able to "
        "reconstruct what was reviewed, when, and by whom: the exact gap "
        "this project's problem statement (Section 1) names.",
    ),
    (
        "Model inventory with mandatory tiering and logged tier rationale",
        "OCC 2011-12",
        "Risk-based tiering / proportionality of validation rigor",
        "Guidance generally expects validation intensity to scale with a "
        "model's materiality and complexity, tracked in a firm-wide "
        "inventory.",
    ),
    (
        "Ongoing performance monitoring (PSI, KS, AUC, Gini, backtesting)",
        "SR 11-7",
        "Ongoing monitoring of model performance",
        "Validation is not a one-time event; guidance expects continued "
        "monitoring for degradation in discriminatory power and calibration "
        "after deployment.",
    ),
    (
        "Configurable drift-threshold alerting on monitored metrics",
        "SS1/23",
        "Outcomes analysis and early warning",
        "Firms are generally expected to have a mechanism to detect when a "
        "model's real-world performance has drifted from expectations, not "
        "just to compute the metrics.",
    ),
    (
        "Findings/issue tracker with assignment, status, and due dates",
        "OCC 2011-12",
        "Issue tracking and remediation follow-up",
        "Validation findings are expected to be tracked to resolution, with "
        "clear ownership, rather than recorded and forgotten.",
    ),
    (
        "Append-only document changelog for model documentation",
        "SR 11-7",
        "Documentation standards for model development and validation",
        "Guidance expects model documentation to be maintained and its "
        "history traceable, supporting reconstruction of what changed and "
        "when.",
    ),
    (
        "Read-only Auditor role with access to evidence and validation history",
        "SS1/23",
        "Independent assurance / third-line access",
        "Supervisory frameworks generally expect an independent assurance "
        "function (internal audit or equivalent) to have access to model "
        "risk evidence without the ability to alter it.",
    ),
]


if __name__ == "__main__":
    db = SessionLocal()
    created = 0
    for feature, standard, theme, description in MAPPINGS:
        existing = db.scalar(
            select(RegulatoryMapping).where(
                RegulatoryMapping.feature_or_control == feature,
                RegulatoryMapping.source_standard == standard,
            )
        )
        if existing:
            continue
        db.add(
            RegulatoryMapping(
                feature_or_control=feature,
                source_standard=standard,
                clause_reference=theme,
                theme_description=description,
                is_illustrative=True,
            )
        )
        created += 1
    db.commit()
    db.close()
    print(f"Seeded {created} regulatory mapping row(s) (skipped duplicates).")
