"""
FR1 RBAC + FR4 workflow state machine. This is the formal version of
scripts/smoke_test.py: same assertions, but isolated per test and run
automatically (`pytest`) instead of manually against a live dev server.
"""


def register_model(client, owner):
    r = client.post(
        "/api/models",
        json={
            "name": "Credit Risk Scorecard",
            "purpose": "PD estimation",
            "methodology": "Logistic regression",
            "data_lineage": "warehouse -> feature store",
        },
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_non_owner_cannot_register_model(client, make_user):
    validator = make_user(["validator"])
    r = client.post(
        "/api/models",
        json={"name": "x", "purpose": "x", "methodology": "x"},
        headers=validator["headers"],
    )
    assert r.status_code == 403


def test_owner_cannot_validate_own_model(client, make_user):
    owner_validator = make_user(["model_owner", "validator"])
    model = register_model(client, owner_validator)

    r = client.post(
        f"/api/models/{model['id']}/workflow/submit-to-review",
        json={"note": ""},
        headers=owner_validator["headers"],
    )
    assert r.status_code == 409
    assert "conflict" in r.json()["detail"].lower()


def test_full_legal_workflow_path(client, make_user):
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    committee = make_user(["mrm_committee"])

    model = register_model(client, owner)
    assert model["status"] == "submitted"

    r = client.post(
        f"/api/models/{model['id']}/workflow/submit-to-review",
        json={"note": "starting"}, headers=validator["headers"],
    )
    assert r.status_code == 200 and r.json()["status"] == "under_review"

    r = client.post(
        f"/api/models/{model['id']}/workflow/challenge",
        json={"reason": "PSI window looks stale"}, headers=validator["headers"],
    )
    assert r.status_code == 200 and r.json()["status"] == "challenge"

    r = client.post(
        f"/api/models/{model['id']}/workflow/respond",
        json={"note": "fixed"}, headers=owner["headers"],
    )
    assert r.status_code == 200 and r.json()["status"] == "under_review"

    r = client.post(
        f"/api/models/{model['id']}/workflow/sign-off",
        json={"note": "approved"}, headers=committee["headers"],
    )
    assert r.status_code == 200 and r.json()["status"] == "sign_off"


def test_signoff_from_challenge_is_illegal(client, make_user):
    """Section 9 risk #3: a challenged model must loop back through review
    before it can be signed off, never directly."""
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    committee = make_user(["mrm_committee"])

    model = register_model(client, owner)
    client.post(f"/api/models/{model['id']}/workflow/submit-to-review", json={"note": ""}, headers=validator["headers"])
    client.post(f"/api/models/{model['id']}/workflow/challenge", json={"reason": "x"}, headers=validator["headers"])

    r = client.post(
        f"/api/models/{model['id']}/workflow/sign-off",
        json={"note": ""}, headers=committee["headers"],
    )
    assert r.status_code == 409


def test_only_assigned_validator_can_challenge(client, make_user):
    """Not just 'a' validator: the one assigned to this model."""
    owner = make_user(["model_owner"])
    validator_a = make_user(["validator"])
    validator_b = make_user(["validator"])

    model = register_model(client, owner)
    client.post(f"/api/models/{model['id']}/workflow/submit-to-review", json={"note": ""}, headers=validator_a["headers"])

    r = client.post(
        f"/api/models/{model['id']}/workflow/challenge",
        json={"reason": "x"}, headers=validator_b["headers"],
    )
    assert r.status_code == 409


def test_only_mrm_committee_can_sign_off(client, make_user):
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])

    model = register_model(client, owner)
    client.post(f"/api/models/{model['id']}/workflow/submit-to-review", json={"note": ""}, headers=validator["headers"])

    r = client.post(
        f"/api/models/{model['id']}/workflow/sign-off",
        json={"note": ""}, headers=validator["headers"],
    )
    assert r.status_code == 409


def test_tier_change_requires_rationale(client, make_user):
    owner = make_user(["model_owner"])
    committee = make_user(["mrm_committee"])
    model = register_model(client, owner)

    r = client.patch(
        f"/api/models/{model['id']}/tier",
        json={"tier": "tier_1", "rationale": ""},
        headers=committee["headers"],
    )
    assert r.status_code == 422

    r = client.patch(
        f"/api/models/{model['id']}/tier",
        json={"tier": "tier_1", "rationale": "High materiality: retail lending decisioning"},
        headers=committee["headers"],
    )
    assert r.status_code == 200
    assert r.json()["tier"] == "tier_1"
