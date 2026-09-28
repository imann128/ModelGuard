"""
Test fixtures. Uses a real, throwaway Postgres database (created fresh per
test session, migrated with the actual Alembic migrations, and dropped at
teardown) rather than mocks or SQLite. The whole point of this project's
FR9 test is that append-only enforcement is a real DB grant, which SQLite
can't model, and the whole point of the schema tests is that the migration
actually runs.
"""
import uuid

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.db.session import get_db
from app.main import app

BACKEND_ROOT = __import__("pathlib").Path(__file__).resolve().parents[1]
TEST_DB_NAME = "modelguard_test"

# Base admin URL (connects to the default `postgres` maintenance DB) reusing
# the same credentials as the app's normal DATABASE_URL.
_base_url = settings.database_url.rsplit("/", 1)[0]
ADMIN_DB_URL = f"{_base_url}/postgres"
TEST_DB_URL = f"{_base_url}/{TEST_DB_NAME}"


@pytest.fixture(autouse=True)
def _reset_rate_limits(test_engine):
    """Every test's client shares the same TestClient host ("testclient"),
    so without a reset, login/MFA-heavy tests would accumulate attempts
    across the whole test session against the same rate-limit key and
    eventually start failing with 429s that have nothing to do with what
    that test is actually checking. Rate limiting moved from an in-memory
    dict to a Postgres table (app/core/rate_limit.py's RateLimitHit,
    specifically so it holds across multiple worker processes) -- which
    means state now lives in the same test database everything else does,
    so it needs the same per-test wipe the DB itself already gets via
    other fixtures/transactions."""
    with test_engine.connect() as conn:
        conn.execute(text("DELETE FROM rate_limit_hits"))
        conn.commit()
    yield


@pytest.fixture(scope="session")
def test_engine():
    admin_engine = create_engine(ADMIN_DB_URL, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS {TEST_DB_NAME} WITH (FORCE)"))
        conn.execute(text(f"CREATE DATABASE {TEST_DB_NAME}"))
    admin_engine.dispose()

    alembic_cfg = Config(str(BACKEND_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", TEST_DB_URL)
    command.upgrade(alembic_cfg, "head")

    # FR9 baseline: apply the *actual* append_only.sql, not a hand-copied
    # re-implementation of it. An earlier version of this fixture duplicated
    # the enforcement logic inline (its own REVOKE statements) instead of
    # running the real file -- which meant a change to append_only.sql
    # silently stopped being exercised by the test suite at all: the tests
    # kept passing, but against a copy of the old logic, not the real one.
    # Running the file itself is the only way "tests pass" implies "the
    # actual production script works."
    engine = create_engine(TEST_DB_URL)
    append_only_sql = (BACKEND_ROOT / "app" / "db" / "append_only.sql").read_text()
    with engine.connect() as conn:
        conn.execute(text(append_only_sql))
        conn.commit()

    yield engine

    engine.dispose()
    admin_engine = create_engine(ADMIN_DB_URL, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS {TEST_DB_NAME} WITH (FORCE)"))
    admin_engine.dispose()


@pytest.fixture(scope="session")
def client(test_engine):
    TestSessionLocal = sessionmaker(bind=test_engine)

    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture(scope="session")
def admin_token(test_engine):
    """Bootstrap the first Admin directly via the DB, same as scripts/seed_admin.py
    (the API itself requires an existing Admin to create users)."""
    from app.core.security import hash_password
    from app.models.enums import RoleName
    from app.models.user import Role, User, UserRole

    TestSessionLocal = sessionmaker(bind=test_engine)
    db = TestSessionLocal()
    email = f"admin-{uuid.uuid4().hex[:8]}@modelguard.example"
    password = "AdminPass123!"
    user = User(name="Test Admin", email=email, password_hash=hash_password(password))
    db.add(user)
    db.flush()
    role = Role(name=RoleName.ADMIN)
    db.add(role)
    db.flush()
    db.add(UserRole(user_id=user.id, role_id=role.id))
    db.commit()
    db.close()
    return {"email": email, "password": password}


@pytest.fixture
def make_user(client, admin_token):
    """Factory fixture: make_user(["model_owner", "validator"]) -> (email, password, token)."""

    def _make(roles: list[str]):
        r = client.post(
            "/api/auth/login",
            json={"email": admin_token["email"], "password": admin_token["password"]},
        )
        assert r.status_code == 200, r.text
        admin_bearer = r.json()["access_token"]

        email = f"user-{uuid.uuid4().hex[:10]}@modelguard.example"
        password = "Passw0rd!23"
        r = client.post(
            "/api/auth/users",
            json={"name": "Test User", "email": email, "password": password, "roles": roles},
            headers={"Authorization": f"Bearer {admin_bearer}"},
        )
        assert r.status_code == 201, r.text

        r = client.post("/api/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        token = r.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200, me.text

        return {
            "email": email,
            "password": password,
            "token": token,
            "headers": headers,
            "id": me.json()["id"],
        }

    return _make
