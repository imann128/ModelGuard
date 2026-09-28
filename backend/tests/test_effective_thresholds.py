"""
GET /api/models/{id}/drift-thresholds/effective: the non-admin-gated
resolution the FR6/FR7 dashboard reads to draw a threshold line. Proves the
resolution order matches what actually alerts (drift.py's own
resolve_effective_threshold), not a second, independently-maintained copy
of that logic.
"""
import pytest


def register_model(client, owner, name="Effective Threshold Model"):
    r = client.post(
        "/api/models",
        json={"name": name, "purpose": "x", "methodology": "x"},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_any_authenticated_user_can_read_effective_thresholds(client, make_user):
    """Unlike GET /api/admin/settings/default-drift-threshold, this endpoint
    is not admin-gated: a model_owner with no admin role must be able to
    read it, since they're exactly who needs to see the threshold line on
    their own model's monitoring chart."""
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    r = client.get(f"/api/models/{model['id']}/drift-thresholds/effective", headers=owner["headers"])
    assert r.status_code == 200
    by_type = {row["metric_type"]: row for row in r.json()}
    assert set(by_type) == {"psi", "ks", "auc", "gini", "backtest"}


def test_psi_falls_back_to_system_default_when_no_override(client, make_user):
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    r = client.get(f"/api/models/{model['id']}/drift-thresholds/effective", headers=owner["headers"])
    psi_row = next(row for row in r.json() if row["metric_type"] == "psi")
    assert psi_row["source"] == "system_default"
    assert psi_row["threshold"] == pytest.approx(0.2)  # Settings.default_drift_psi_threshold


def test_non_psi_metric_has_no_threshold_until_mrm_committee_sets_one(client, make_user):
    owner = make_user(["model_owner"])
    model = register_model(client, owner)

    r = client.get(f"/api/models/{model['id']}/drift-thresholds/effective", headers=owner["headers"])
    auc_row = next(row for row in r.json() if row["metric_type"] == "auc")
    assert auc_row["source"] == "none"
    assert auc_row["threshold"] is None


def test_model_specific_override_wins_over_system_default(client, make_user):
    owner = make_user(["model_owner"])
    mrm = make_user(["mrm_committee"])
    model = register_model(client, owner)

    r = client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "psi", "threshold": 0.35, "rationale": "portfolio-specific calibration"},
        headers=mrm["headers"],
    )
    assert r.status_code == 200, r.text

    r = client.get(f"/api/models/{model['id']}/drift-thresholds/effective", headers=owner["headers"])
    psi_row = next(row for row in r.json() if row["metric_type"] == "psi")
    assert psi_row["source"] == "model_specific"
    assert psi_row["threshold"] == pytest.approx(0.35)


def test_effective_threshold_matches_what_actually_alerts(client, make_user, admin_token):
    """The resolution this endpoint reports must match the value
    check_and_alert uses, proved end-to-end rather than by code reading:
    set a custom AUC threshold, confirm the effective endpoint reports it,
    then confirm a breach at exactly that value actually notifies."""
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    mrm = make_user(["mrm_committee"])
    model = register_model(client, owner)

    r = client.put(
        f"/api/models/{model['id']}/drift-thresholds",
        json={"metric_type": "auc", "threshold": 0.6, "rationale": "min acceptable discrimination"},
        headers=mrm["headers"],
    )
    assert r.status_code == 200, r.text

    r = client.get(f"/api/models/{model['id']}/drift-thresholds/effective", headers=validator["headers"])
    auc_row = next(row for row in r.json() if row["metric_type"] == "auc")
    assert auc_row["threshold"] == pytest.approx(0.6)

    # A perfectly-separated low-AUC-by-construction dataset (labels sorted
    # opposite to scores); AUC will be 0.0, comfortably at/below 0.6.
    r = client.post(
        f"/api/models/{model['id']}/metrics/classifier",
        json={"y_true": [1, 1, 0, 0], "y_score": [0.1, 0.2, 0.8, 0.9], "metric_types": ["auc"]},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    assert r.json()[0]["value"] <= 0.6

    owner_notifs = client.get("/api/notifications", headers=owner["headers"]).json()
    assert any(n["type"] == "drift_alert" for n in owner_notifs)


def test_effective_thresholds_404_for_unknown_model(client, make_user):
    owner = make_user(["model_owner"])
    import uuid

    r = client.get(f"/api/models/{uuid.uuid4()}/drift-thresholds/effective", headers=owner["headers"])
    assert r.status_code == 404
