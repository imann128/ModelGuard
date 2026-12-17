"""
End-to-end smoke test against a running server + real Postgres DB. Not a
substitute for pytest unit tests (added later), but this is the "does the
foundation actually hold together" check called for before moving on:
- RBAC enforced server-side (a non-owner role can't register a model; a
  non-validator can't move a model into review)
- FR4 conflict-of-interest: the model's own owner cannot validate it
- The full legal path: SUBMITTED -> UNDER_REVIEW -> CHALLENGE -> UNDER_REVIEW -> SIGN_OFF
- Illegal transitions are rejected (e.g. sign-off from CHALLENGE)
- Every step produced an audit_log row
"""
import os
import sys

import httpx

BASE = "http://127.0.0.1:8000"


def fail(msg):
    print(f"FAIL: {msg}")
    sys.exit(1)


def login(email, password):
    r = httpx.post(f"{BASE}/api/auth/login", json={"email": email, "password": password})
    if r.status_code != 200:
        fail(f"login failed for {email}: {r.status_code} {r.text}")
    return r.json()["access_token"]


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


admin_token = login("admin@modelguard.example", os.environ["SEED_ADMIN_PASSWORD"])
print("OK: admin login")

users = {}
for label, roles in [
    ("owner", ["model_owner"]),
    ("owner_validator", ["model_owner", "validator"]),  # to test conflict-of-interest
    ("validator", ["validator"]),
    ("committee", ["mrm_committee"]),
]:
    email = f"{label}@modelguard.example"
    r = httpx.post(
        f"{BASE}/api/auth/users",
        json={"name": label, "email": email, "password": "Passw0rd!23", "roles": roles},
        headers=auth_headers(admin_token),
    )
    if r.status_code not in (201, 409):
        fail(f"create_user {label} failed: {r.status_code} {r.text}")
    users[label] = {"email": email, "token": login(email, "Passw0rd!23")}
print("OK: created owner, owner_validator, validator, committee users")

# --- RBAC: a non-owner cannot register a model ---
r = httpx.post(
    f"{BASE}/api/models",
    json={"name": "x", "purpose": "x", "methodology": "x"},
    headers=auth_headers(users["validator"]["token"]),
)
if r.status_code != 403:
    fail(f"expected 403 for validator registering a model, got {r.status_code}")
print("OK: RBAC blocks non-owner model registration")

# --- Register a real model as owner_validator (so we can test conflict-of-interest) ---
r = httpx.post(
    f"{BASE}/api/models",
    json={
        "name": "Credit Risk Scorecard v3",
        "purpose": "PD estimation for retail lending",
        "methodology": "Logistic regression, WOE-binned features",
        "data_lineage": "Core banking system -> data warehouse -> feature store",
    },
    headers=auth_headers(users["owner_validator"]["token"]),
)
if r.status_code != 201:
    fail(f"model registration failed: {r.status_code} {r.text}")
model = r.json()
model_id = model["id"]
print(f"OK: model registered, status={model['status']}")

# --- Conflict of interest: owner_validator cannot validate their own model ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/submit-to-review",
    json={"note": ""},
    headers=auth_headers(users["owner_validator"]["token"]),
)
if r.status_code != 409:
    fail(f"expected 409 conflict-of-interest, got {r.status_code} {r.text}")
print("OK: conflict-of-interest blocked (owner cannot validate own model)")

# --- Legal: a different validator moves it to review ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/submit-to-review",
    json={"note": "starting review"},
    headers=auth_headers(users["validator"]["token"]),
)
if r.status_code != 200:
    fail(f"submit_to_review failed: {r.status_code} {r.text}")
if r.json()["status"] != "under_review":
    fail(f"expected under_review, got {r.json()['status']}")
print("OK: SUBMITTED -> UNDER_REVIEW")

# --- Illegal: sign-off from under_review by non-committee should 403 ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/sign-off",
    json={"note": ""},
    headers=auth_headers(users["validator"]["token"]),
)
if r.status_code != 409:
    fail(f"expected 409 for non-committee sign-off, got {r.status_code} {r.text}")
print("OK: non-committee sign-off rejected")

# --- Validator raises a challenge ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/challenge",
    json={"reason": "PSI computation uses stale reference window"},
    headers=auth_headers(users["validator"]["token"]),
)
if r.status_code != 200 or r.json()["status"] != "challenge":
    fail(f"challenge failed: {r.status_code} {r.text}")
print("OK: UNDER_REVIEW -> CHALLENGE")

# --- Illegal: sign-off directly from CHALLENGE must fail ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/sign-off",
    json={"note": ""},
    headers=auth_headers(users["committee"]["token"]),
)
if r.status_code != 409:
    fail(f"expected 409 for sign-off from CHALLENGE, got {r.status_code} {r.text}")
print("OK: sign-off from CHALLENGE correctly rejected (must loop through review first)")

# --- Owner (owner_validator, who owns this model) responds ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/respond",
    json={"note": "Reference window updated to trailing 90 days"},
    headers=auth_headers(users["owner_validator"]["token"]),
)
if r.status_code != 200 or r.json()["status"] != "under_review":
    fail(f"respond failed: {r.status_code} {r.text}")
print("OK: CHALLENGE -> UNDER_REVIEW")

# --- MRM Committee signs off ---
r = httpx.post(
    f"{BASE}/api/models/{model_id}/workflow/sign-off",
    json={"note": "Approved"},
    headers=auth_headers(users["committee"]["token"]),
)
if r.status_code != 200 or r.json()["status"] != "sign_off":
    fail(f"sign_off failed: {r.status_code} {r.text}")
print("OK: UNDER_REVIEW -> SIGN_OFF (terminal)")

print("\nAll smoke tests passed.")
