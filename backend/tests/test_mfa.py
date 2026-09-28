"""
TOTP-based MFA (punch-list item 2). Exercises the real enroll -> confirm ->
login-with-code -> disable lifecycle against the actual endpoints, plus the
two things most implementations get subtly wrong: a pending-MFA token must
not work as a real bearer token anywhere else, and MFA attempts must be
rate-limited tightly (a 6-digit code is a far smaller space than a
password).
"""
import pyotp

from app.core.mfa import generate_totp_secret


def _enroll_and_confirm(client, user):
    """Full enroll -> confirm flow, returns (secret, recovery_codes)."""
    r = client.post("/api/auth/mfa/enroll", headers=user["headers"])
    assert r.status_code == 200, r.text
    body = r.json()
    secret = body["secret"]
    recovery_codes = body["recovery_codes"]
    assert len(recovery_codes) == 8
    assert body["otpauth_uri"].startswith("otpauth://totp/")
    assert body["qr_code_png_base64"]  # non-empty base64 PNG

    code = pyotp.TOTP(secret).now()
    r = client.post("/api/auth/mfa/confirm", json={"code": code}, headers=user["headers"])
    assert r.status_code == 200, r.text
    assert r.json()["mfa_enabled"] is True

    return secret, recovery_codes


def test_login_unaffected_when_mfa_not_enabled(client, make_user):
    user = make_user(["model_owner"])
    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mfa_required"] is False
    assert body["access_token"]


def test_enroll_does_not_enable_mfa_until_confirmed(client, make_user):
    user = make_user(["model_owner"])
    r = client.post("/api/auth/mfa/enroll", headers=user["headers"])
    assert r.status_code == 200, r.text

    # Login still succeeds with just a password: enrollment alone must
    # never lock an account out before setup is actually finished.
    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert r.status_code == 200, r.text
    assert r.json()["mfa_required"] is False


def test_full_login_requires_totp_code_after_confirm(client, make_user):
    user = make_user(["model_owner"])
    secret, _ = _enroll_and_confirm(client, user)

    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mfa_required"] is True
    assert body["access_token"] is None
    mfa_token = body["mfa_token"]
    assert mfa_token

    code = pyotp.TOTP(secret).now()
    r = client.post("/api/auth/mfa/verify", json={"mfa_token": mfa_token, "code": code})
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]


def test_wrong_totp_code_is_rejected(client, make_user):
    user = make_user(["model_owner"])
    secret, _ = _enroll_and_confirm(client, user)

    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    mfa_token = r.json()["mfa_token"]

    # Deliberately wrong: a different, independently-generated secret's
    # code, so it doesn't coincidentally match the real one's clock window.
    wrong_code = pyotp.TOTP(generate_totp_secret()).now()
    r = client.post("/api/auth/mfa/verify", json={"mfa_token": mfa_token, "code": wrong_code})
    assert r.status_code == 401


def test_pending_mfa_token_cannot_be_used_as_a_bearer_token(client, make_user):
    """The exact bug a naive implementation ships: the pending token is a
    validly-signed JWT, so without an explicit check it would pass
    get_current_user and grant full API access without ever supplying the
    second factor."""
    user = make_user(["model_owner"])
    _enroll_and_confirm(client, user)

    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    mfa_token = r.json()["mfa_token"]

    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {mfa_token}"})
    assert r.status_code == 401


def test_recovery_code_works_once(client, make_user):
    user = make_user(["model_owner"])
    _, recovery_codes = _enroll_and_confirm(client, user)

    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    mfa_token = r.json()["mfa_token"]
    code = recovery_codes[0]

    r = client.post("/api/auth/mfa/verify", json={"mfa_token": mfa_token, "code": code})
    assert r.status_code == 200, r.text

    # Same code, fresh login attempt: must not work a second time.
    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    mfa_token = r.json()["mfa_token"]
    r = client.post("/api/auth/mfa/verify", json={"mfa_token": mfa_token, "code": code})
    assert r.status_code == 401


def test_mfa_verify_is_rate_limited(client, make_user):
    user = make_user(["model_owner"])
    secret, _ = _enroll_and_confirm(client, user)

    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    mfa_token = r.json()["mfa_token"]

    wrong_code = pyotp.TOTP(generate_totp_secret()).now()
    statuses = []
    for _ in range(7):
        r = client.post("/api/auth/mfa/verify", json={"mfa_token": mfa_token, "code": wrong_code})
        statuses.append(r.status_code)

    assert 429 in statuses, statuses


def test_disable_requires_password_and_code(client, make_user):
    user = make_user(["model_owner"])
    secret, _ = _enroll_and_confirm(client, user)

    # Wrong password, correct code: rejected.
    code = pyotp.TOTP(secret).now()
    r = client.post(
        "/api/auth/mfa/disable",
        json={"password": "not-the-password", "code": code},
        headers=user["headers"],
    )
    assert r.status_code == 401

    r = client.post(
        "/api/auth/mfa/disable",
        json={"password": user["password"], "code": code},
        headers=user["headers"],
    )
    assert r.status_code == 200, r.text
    assert r.json()["mfa_enabled"] is False

    # Disabled: plain password login works again with no second step.
    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert r.status_code == 200, r.text
    assert r.json()["mfa_required"] is False


def test_mfa_confirm_rejects_wrong_code(client, make_user):
    user = make_user(["model_owner"])
    r = client.post("/api/auth/mfa/enroll", headers=user["headers"])
    assert r.status_code == 200, r.text

    wrong_code = pyotp.TOTP(generate_totp_secret()).now()
    r = client.post("/api/auth/mfa/confirm", json={"code": wrong_code}, headers=user["headers"])
    assert r.status_code == 401

    # Still not enabled -- login unaffected.
    r = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert r.status_code == 200, r.text
    assert r.json()["mfa_required"] is False
