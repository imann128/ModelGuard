"""
FR6/FR7 API-level tests: ingestion actually stores what the tested
computation functions produce, thresholds are RBAC-gated, and a breach
actually creates a notification for the right people, in the right
direction, not just that the math is right in isolation (that's
tests/test_metrics.py's job).
"""
import pytest
from sqlalchemy import text


def register_model(client, owner):
    r = client.post(
        "/api/models",
        json={"name": "PD Model", "purpose": "x", "methodology": "logistic regression"},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    return r.json()


def notification_count_for(test_engine, user_id, notif_type="DRIFT_ALERT"):
    # SQLAlchemy's native Postgres Enum stores the Python enum member's
    # name (e.g. "DRIFT_ALERT"), not its .value ("drift_alert"); confirmed
    # via `SELECT enum_range(NULL::notificationtype)`. Raw SQL against this
    # column must use the name, even though the API's JSON always shows
    # the lowercase .value (Pydantic serializes the str-enum's value).
    with test_engine.connect() as conn:
        result = conn.execute(
            text("SELECT count(*) FROM notifications WHERE user_id = :uid AND type = :t"),
            {"uid": user_id, "t": notif_type},
        )
        return result.scalar()


def test_classifier_metrics_ingestion_matches_known_values(client, make_user):
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    # Same fixture as test_metrics.py's hand-computed AUC=0.5 case.
    r = client.post(
        f"/api/models/{model['id']}/metrics/classifier",
        json={"y_true": [1, 0, 0, 1], "y_score": [0.6, 0.7, 0.8, 0.9]},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    results = {m["metric_type"]: m["value"] for m in r.json()}
    assert results["auc"] == pytest.approx(0.5)
    assert results["gini"] == pytest.approx(0.0, abs=1e-9)


def test_classifier_metrics_rejects_single_class(client, make_user):
    owner = make_user(["model_owner"])
    model = register_model(client, owner)
    r = client.post(
        f"/api/models/{model['id']}/metrics/classifier",
        json={"y_true": [1, 1, 1], "y_score": [0.1, 0.2, 0.3]},
        headers=owner["headers"],
    )
    assert r.status_code == 422


def test_psi_ingestion_and_listing(client, make_user):
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    expected = list(range(1, 101))  # 1..100
    actual = list(range(1, 101))  # identical -> PSI ~ 0
    r = client.post(
        f"/api/models/{model['id']}/metrics/psi",
        json={"expected": expected, "actual": actual, "bins": 10},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    assert abs(r.json()["value"]) < 1e-6

    r = client.get(f"/api/models/{model['id']}/metrics?metric_type=psi", headers=owner["headers"])
    assert r.status_code == 200
    assert len(r.json()) == 1


def test_only_mrm_committee_can_set_drift_threshold(client, make_user):
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    model = register_model(client, owner)

    r = client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "psi", "threshold": 0.2, "rationale": "industry rule of thumb"},
        headers=validator["headers"],
    )
    assert r.status_code == 403


def test_drift_threshold_requires_rationale(client, make_user):
    owner = make_user(["model_owner"])
    committee = make_user(["mrm_committee"])
    model = register_model(client, owner)

    r = client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "psi", "threshold": 0.2, "rationale": ""},
        headers=committee["headers"],
    )
    assert r.status_code == 422


def test_psi_breach_creates_notification_for_owner(client, make_user, test_engine):
    owner = make_user(["model_owner"])
    committee = make_user(["mrm_committee"])
    model = register_model(client, owner)

    r = client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "psi", "threshold": 0.1, "rationale": "test threshold"},
        headers=committee["headers"],
    )
    assert r.status_code == 200

    before = notification_count_for(test_engine, owner["id"])

    # Two clearly different distributions -> PSI well above 0.1 (higher is worse).
    expected = list(range(1, 1001))
    actual = list(range(500, 1500))
    r = client.post(
        f"/api/models/{model['id']}/metrics/psi",
        json={"expected": expected, "actual": actual, "bins": 10},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    assert r.json()["value"] > 0.1

    after = notification_count_for(test_engine, owner["id"])
    assert after == before + 1


def test_psi_within_threshold_does_not_alert(client, make_user, test_engine):
    owner = make_user(["model_owner"])
    committee = make_user(["mrm_committee"])
    model = register_model(client, owner)

    client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "psi", "threshold": 0.5, "rationale": "generous threshold"},
        headers=committee["headers"],
    )

    before = notification_count_for(test_engine, owner["id"])

    # Identical distributions -> PSI ~ 0, well under 0.5 -> no alert.
    same = list(range(1, 501))
    r = client.post(
        f"/api/models/{model['id']}/metrics/psi",
        json={"expected": same, "actual": same, "bins": 10},
        headers=owner["headers"],
    )
    assert r.status_code == 201

    after = notification_count_for(test_engine, owner["id"])
    assert after == before  # no new notification


def test_psi_uses_system_default_threshold_when_none_configured(client, make_user, test_engine):
    """No DriftThreshold row set for this model/metric at all: PSI must
    still fall back to settings.default_drift_psi_threshold (0.2) rather
    than silently skipping monitoring until someone remembers to configure
    it (Section 7's 'pick a defensible default... so monitoring works out
    of the box')."""
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    before = notification_count_for(test_engine, owner["id"])

    # Two clearly different distributions -> PSI well above the 0.2 default.
    expected = list(range(1, 1001))
    actual = list(range(500, 1500))
    r = client.post(
        f"/api/models/{model['id']}/metrics/psi",
        json={"expected": expected, "actual": actual, "bins": 10},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    assert r.json()["value"] > 0.2

    after = notification_count_for(test_engine, owner["id"])
    assert after == before + 1


def test_auc_never_alerts_without_a_configured_threshold(client, make_user, test_engine):
    """No fabricated default for AUC/KS/GINI/BACKTEST: a very low AUC must
    not alert if MRM Committee never set a threshold for this model."""
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    before = notification_count_for(test_engine, owner["id"])
    r = client.post(
        f"/api/models/{model['id']}/metrics/classifier",
        json={"y_true": [1, 0, 0, 1], "y_score": [0.6, 0.7, 0.8, 0.9], "metric_types": ["auc"]},
        headers=owner["headers"],
    )
    assert r.status_code == 201
    assert r.json()[0]["value"] == pytest.approx(0.5)  # objectively bad discrimination
    after = notification_count_for(test_engine, owner["id"])
    assert after == before  # still no alert: no threshold was ever configured


def test_auc_degradation_below_threshold_alerts_but_high_auc_does_not(client, make_user, test_engine):
    """AUC/KS/GINI are 'higher is better': direction is the opposite of
    PSI. This is exactly the kind of backwards-direction bug Section 9
    warns is silent and plausible-looking, so it's verified both ways:
    a low AUC must alert, a high AUC on the same model must not."""
    owner = make_user(["model_owner"])
    committee = make_user(["mrm_committee"])
    model = register_model(client, owner)

    client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "auc", "threshold": 0.7, "rationale": "minimum acceptable discrimination"},
        headers=committee["headers"],
    )

    before = notification_count_for(test_engine, owner["id"])

    # AUC = 0.5 (hand-computed case from test_metrics.py), below 0.7 -> must alert.
    r = client.post(
        f"/api/models/{model['id']}/metrics/classifier",
        json={"y_true": [1, 0, 0, 1], "y_score": [0.6, 0.7, 0.8, 0.9], "metric_types": ["auc"]},
        headers=owner["headers"],
    )
    assert r.status_code == 201
    assert r.json()[0]["value"] == pytest.approx(0.5)
    after_low = notification_count_for(test_engine, owner["id"])
    assert after_low == before + 1

    # AUC = 1.0 (perfect separation), well above 0.7 -> must not alert.
    r = client.post(
        f"/api/models/{model['id']}/metrics/classifier",
        json={"y_true": [0, 0, 1, 1], "y_score": [0.1, 0.2, 0.8, 0.9], "metric_types": ["auc"]},
        headers=owner["headers"],
    )
    assert r.status_code == 201
    assert r.json()[0]["value"] == pytest.approx(1.0)
    after_high = notification_count_for(test_engine, owner["id"])
    assert after_high == after_low  # no additional notification
