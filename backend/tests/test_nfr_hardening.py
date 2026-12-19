"""
Weeks 11-12 NFR hardening: pagination, login rate limiting, and the
security-header/CORS middleware. Each test proves the mechanism actually
changes behavior (a capped response, an actual 429, an actual header on
the wire) rather than just that the code runs without raising.
"""
import time
import uuid

import pytest
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.rate_limit import check_rate_limit


def register_model(client, owner, name):
    r = client.post(
        "/api/models",
        json={"name": name, "purpose": "x", "methodology": "x"},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    return r.json()


# ---------------------------------------------------------------------------
# Pagination
# ---------------------------------------------------------------------------

def test_list_models_respects_limit_and_offset(client, make_user):
    owner = make_user(["model_owner"])
    for i in range(5):
        register_model(client, owner, f"Pagination Model {i}")

    r = client.get("/api/models?limit=2&offset=0", headers=owner["headers"])
    assert r.status_code == 200
    page1 = r.json()
    assert len(page1) == 2

    r = client.get("/api/models?limit=2&offset=2", headers=owner["headers"])
    page2 = r.json()
    assert len(page2) == 2

    # No overlap between consecutive pages: proves ORDER BY is stable, not
    # an accident of insertion order that happened to work once.
    assert {m["id"] for m in page1}.isdisjoint({m["id"] for m in page2})


def test_list_models_limit_is_capped_at_500(client, make_user):
    owner = make_user(["model_owner"])
    r = client.get("/api/models?limit=10000", headers=owner["headers"])
    assert r.status_code == 422  # Query(le=500) rejects it outright


def test_metrics_pagination_returns_most_recent_window_in_chronological_order(client, make_user):
    """The metrics endpoint's pagination is intentionally not a plain
    oldest-first scan (see the route's own docstring): the first page must
    be the most recent `limit` points, still returned oldest-to-newest so a
    chart can plot them directly."""
    owner = make_user(["model_owner"])
    model = register_model(client, owner, "Metrics Pagination Model")

    # 15 PSI points with increasing shift (and therefore increasing value).
    for shift in range(15):
        expected = list(range(1, 101))
        actual = list(range(1 + shift, 101 + shift))
        r = client.post(
            f"/api/models/{model['id']}/metrics/psi",
            json={"expected": expected, "actual": actual, "bins": 5},
            headers=owner["headers"],
        )
        assert r.status_code == 201, r.text

    r = client.get(f"/api/models/{model['id']}/metrics?limit=5", headers=owner["headers"])
    assert r.status_code == 200
    page = r.json()
    assert len(page) == 5

    # Still chronological (ascending computed_at) within the page...
    timestamps = [row["computed_at"] for row in page]
    assert timestamps == sorted(timestamps)

    # ...but it's the last 5 ingested (highest shift -> highest PSI value),
    # not the first 5, proving this isn't a plain offset-0 oldest-first scan.
    r_all = client.get(f"/api/models/{model['id']}/metrics?limit=100", headers=owner["headers"])
    all_rows = r_all.json()
    assert [row["id"] for row in page] == [row["id"] for row in all_rows[-5:]]


def test_admin_users_list_is_paginated(client, make_user, admin_token):
    for _ in range(3):
        make_user(["model_owner"])

    r = client.post(
        "/api/auth/login", json={"email": admin_token["email"], "password": admin_token["password"]}
    )
    admin_headers = {"Authorization": f"Bearer {r.json()['access_token']}"}

    r = client.get("/api/admin/users?limit=1", headers=admin_headers)
    assert r.status_code == 200
    assert len(r.json()) == 1


def test_notifications_list_is_paginated(client, make_user):
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    model = register_model(client, owner, "Notif Pagination Model")

    # Two transitions -> two notifications for the owner.
    client.post(
        f"/api/models/{model['id']}/workflow/submit-to-review",
        json={"note": "a"}, headers=validator["headers"],
    )
    client.post(
        f"/api/models/{model['id']}/workflow/challenge",
        json={"reason": "b"}, headers=validator["headers"],
    )

    r = client.get("/api/notifications?limit=1", headers=owner["headers"])
    assert r.status_code == 200
    assert len(r.json()) == 1


# ---------------------------------------------------------------------------
# Login rate limiting
# ---------------------------------------------------------------------------

def test_rate_limiter_unit_allows_up_to_max_then_blocks(test_engine):
    """Isolated unit test of the limiter itself, independent of the app's
    configured default: proves the mechanism, not just the wiring."""
    db = sessionmaker(bind=test_engine)()
    key = f"unit-{uuid.uuid4().hex[:8]}"
    try:
        for _ in range(3):
            assert check_rate_limit(db, key, max_attempts=3, window_seconds=60) is True
        assert check_rate_limit(db, key, max_attempts=3, window_seconds=60) is False
        # A different key is tracked independently.
        assert check_rate_limit(db, f"{key}-other", max_attempts=3, window_seconds=60) is True
    finally:
        db.close()


def test_rate_limiter_unit_recovers_after_window_expires(test_engine):
    db = sessionmaker(bind=test_engine)()
    key = f"unit-{uuid.uuid4().hex[:8]}"
    try:
        assert check_rate_limit(db, key, max_attempts=1, window_seconds=0.2) is True
        assert check_rate_limit(db, key, max_attempts=1, window_seconds=0.2) is False
        time.sleep(0.3)
        assert check_rate_limit(db, key, max_attempts=1, window_seconds=0.2) is True
    finally:
        db.close()


def test_rate_limit_shared_across_separate_connections(test_engine):
    """The actual bug being fixed (punch-list item 3): two independent DB
    sessions/connections -- standing in for two separate uvicorn worker
    processes, which each open their own connections but talk to the same
    Postgres instance -- must see the SAME attempt count for a key. The
    old in-memory dict failed this: each Python process kept its own dict,
    so worker A and worker B would each independently allow up to
    max_attempts, silently multiplying the effective budget by the worker
    count with no error anywhere. This is the test that would have caught
    it: it fails against the old implementation and passes against this
    one specifically because the state now lives in Postgres, not in a
    process-local dict."""
    worker_a = sessionmaker(bind=test_engine)()
    worker_b = sessionmaker(bind=test_engine)()
    key = f"multiworker-{uuid.uuid4().hex[:8]}"
    try:
        assert check_rate_limit(worker_a, key, max_attempts=2, window_seconds=60) is True
        assert check_rate_limit(worker_b, key, max_attempts=2, window_seconds=60) is True
        # Budget of 2 is now spent, regardless of which "worker" spent it --
        # neither connection gets its own fresh budget.
        assert check_rate_limit(worker_a, key, max_attempts=2, window_seconds=60) is False
        assert check_rate_limit(worker_b, key, max_attempts=2, window_seconds=60) is False
    finally:
        worker_a.close()
        worker_b.close()


def test_rate_limit_concurrent_hits_never_exceed_max_attempts(test_engine):
    """Guards the TOCTOU race check_rate_limit's advisory lock exists for:
    fire many concurrent requests for the same key from real separate
    connections/threads (not sequential calls, which could never exercise
    a race) and confirm the number ultimately allowed never exceeds
    max_attempts, however the requests interleave. Without
    pg_advisory_xact_lock serializing per-key, two threads can both read
    "count is under the limit" before either inserts its row, and both
    proceed, over-admitting."""
    import threading

    key = f"race-{uuid.uuid4().hex[:8]}"
    max_attempts = 5
    results = []
    results_lock = threading.Lock()

    def attempt():
        db = sessionmaker(bind=test_engine)()
        try:
            allowed = check_rate_limit(db, key, max_attempts=max_attempts, window_seconds=60)
            with results_lock:
                results.append(allowed)
        finally:
            db.close()

    threads = [threading.Thread(target=attempt) for _ in range(20)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert results.count(True) == max_attempts
    assert results.count(False) == len(threads) - max_attempts


def test_login_endpoint_returns_429_after_too_many_attempts(client, monkeypatch):
    """End-to-end: hammer the real /api/auth/login route (not the unit
    limiter) and confirm it actually starts refusing requests with 429,
    proving the dependency is wired into the route, not just implemented
    and unused."""
    monkeypatch.setattr(settings, "login_rate_limit_max_attempts", 3)
    for _ in range(3):
        r = client.post(
            "/api/auth/login", json={"email": "nobody@modelguard.example", "password": "wrong"}
        )
        assert r.status_code == 401  # wrong credentials, but not yet rate-limited

    r = client.post(
        "/api/auth/login", json={"email": "nobody@modelguard.example", "password": "wrong"}
    )
    assert r.status_code == 429
    assert "too many" in r.json()["detail"].lower()


def test_rate_limit_is_keyed_by_ip_not_email(test_engine):
    """A correct login for one account must not be blocked by failed
    attempts against a different account from the same client: the limiter
    is a per-source-IP throttle, not a per-account lockout (which would be
    its own denial-of-service vector: anyone could lock a victim's account
    by deliberately failing their login repeatedly). Not testable
    end-to-end through TestClient (it always presents the same host,
    "testclient", as every request's source), so this documents the intent
    directly against check_rate_limit: two different keys (standing in for
    two different source IPs) are tracked independently."""
    db = sessionmaker(bind=test_engine)()
    try:
        for _ in range(5):
            check_rate_limit(db, "attacker-ip-test", max_attempts=5, window_seconds=60)
        # A completely different IP attempting a legitimate login is unaffected.
        assert check_rate_limit(db, "victim-ip-test", max_attempts=5, window_seconds=60) is True
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Security headers / CORS
# ---------------------------------------------------------------------------

def test_security_headers_present_on_every_response(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer"


def test_hsts_absent_over_plain_http(client):
    """The important negative case (punch-list item 4): TestClient talks to
    the app over plain http (its default base_url is http://testserver),
    the same shape this app actually runs in today with no TLS anywhere in
    front of it -- so the header must NOT appear. Sending it here would be
    the exact "cargo-culted header with no real effect" the code
    deliberately avoids."""
    r = client.get("/api/health")
    assert "strict-transport-security" not in {k.lower() for k in r.headers.keys()}


def test_hsts_present_when_forwarded_proto_is_https(client):
    """Simulates the realistic deployment shape: a reverse proxy terminates
    TLS and forwards X-Forwarded-Proto: https to this app, which itself
    only ever sees plain HTTP from the proxy. Proves the header activates
    the moment that's true, with the configured max-age, without needing
    request.url.scheme to be "https" (which it never will be for an app
    sitting behind a TLS-terminating proxy)."""
    r = client.get("/api/health", headers={"X-Forwarded-Proto": "https"})
    assert r.headers["strict-transport-security"] == f"max-age={settings.hsts_max_age_seconds}; includeSubDomains"


def test_cors_rejects_a_non_allowlisted_origin(client):
    """A preflight from an origin that isn't in the allowlist must not get
    an Access-Control-Allow-Origin echoing it back: that's what "explicit
    allowlist instead of *" actually buys you, so it's worth proving rather
    than just trusting the middleware config."""
    r = client.options(
        "/api/models",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in {k.lower() for k in r.headers.keys()}


def test_cors_allows_the_configured_dev_origin(client):
    r = client.options(
        "/api/models",
        headers={
            "Origin": "http://127.0.0.1:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert r.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"


# ---------------------------------------------------------------------------
# Unbounded payload protection on metric ingestion
# ---------------------------------------------------------------------------

def test_metric_request_schemas_reject_oversized_arrays():
    """Direct schema-level test (no need to actually construct and send a
    multi-million-element JSON payload over the wire to prove the cap
    exists): every metric-ingestion array field has a max_length, and
    Pydantic enforces it before any of that data would reach the compute
    functions or the database."""
    import pytest
    from pydantic import ValidationError

    from app.schemas.metric import (
        BacktestMetricRequest,
        ClassifierMetricRequest,
        PsiMetricRequest,
        _MAX_METRIC_ARRAY_LENGTH,
    )

    oversized = [0.0] * (_MAX_METRIC_ARRAY_LENGTH + 1)

    with pytest.raises(ValidationError):
        ClassifierMetricRequest(y_true=[0, 1] * ((_MAX_METRIC_ARRAY_LENGTH + 1) // 2 + 1), y_score=oversized)

    with pytest.raises(ValidationError):
        BacktestMetricRequest(y_true=[0] * len(oversized), y_pred_proba=oversized)

    with pytest.raises(ValidationError):
        PsiMetricRequest(expected=oversized, actual=[1.0, 2.0])

    # And a normal-sized request is untouched by the cap.
    PsiMetricRequest(expected=list(range(10)), actual=list(range(10)))


def test_psi_ingestion_still_works_normally_within_the_cap(client, make_user):
    owner = make_user(["model_owner"])
    r = client.post(
        "/api/models",
        json={"name": "Payload Cap Model", "purpose": "x", "methodology": "x"},
        headers=owner["headers"],
    )
    model_id = r.json()["id"]
    r = client.post(
        f"/api/models/{model_id}/metrics/psi",
        json={"expected": list(range(10)), "actual": list(range(10)), "bins": 2},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
