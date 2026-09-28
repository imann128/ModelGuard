"""
FR9 / Section 9 risk #1: don't just assume the append-only enforcement
works; prove it, the same way the manual verification during Weeks 1-2 did.
This test connects to the test DB as the app's own runtime role and
attempts a raw UPDATE/DELETE/TRUNCATE against the protected tables; each
must fail, not merely "we never call that code path".

Enforcement is a BEFORE UPDATE/DELETE/TRUNCATE trigger (see
app/db/append_only.sql), not a GRANT-level REVOKE. An earlier version used
`REVOKE UPDATE, DELETE`, which passed these same UPDATE/DELETE checks but
had two real gaps this test didn't catch at the time: it never touched the
separate TRUNCATE privilege (confirmed empirically: `TRUNCATE audit_log`
succeeded outright as the app's own role), and it made PostgreSQL's
internal FK-check row locks (`SELECT ... FOR KEY SHARE`, which require
UPDATE privilege) fail too, breaking deletion of any row referenced by
these tables. The trigger approach fixes both while remaining at least as
hard to defeat by accident (see that file's own comment for why it's
actually harder to defeat than the REVOKE approach was).

The UPDATE/DELETE triggers are FOR EACH ROW, so they only fire when a
statement actually matches a row -- an UPDATE/DELETE against an empty
table is a no-op regardless of enforcement and proves nothing. This test
runs first alphabetically (before any other test module has populated the
shared session-scoped database), so each protected table starts empty; the
fixture below seeds exactly one row per table so the write attempts have
something real to hit.
"""
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError


@pytest.fixture(scope="module")
def seeded_row_ids(test_engine):
    """One real row in users/models (for FKs) and one in each protected
    table, so UPDATE/DELETE below have an actual row to match."""
    user_id = str(uuid.uuid4())
    model_id = str(uuid.uuid4())
    audit_log_id = str(uuid.uuid4())
    workflow_transition_id = str(uuid.uuid4())
    document_id = str(uuid.uuid4())

    with test_engine.connect() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, name, email, password_hash, is_active, created_at) "
                "VALUES (:id, 'Immutability Test User', :email, 'x', true, now())"
            ),
            {"id": user_id, "email": f"immutability-test-{user_id}@modelguard.example"},
        )
        conn.execute(
            text(
                "INSERT INTO models (id, name, owner_id, purpose, methodology, data_lineage, "
                "tier, tier_rationale, status, created_at, updated_at) "
                "VALUES (:id, 'Immutability Test Model', :owner_id, '', '', '', "
                "'TIER_3', '', 'SUBMITTED', now(), now())"
            ),
            {"id": model_id, "owner_id": user_id},
        )
        conn.execute(
            text(
                "INSERT INTO audit_log (id, actor_id, action, target_type, target_id, created_at) "
                "VALUES (:id, :actor_id, 'test_action', 'test', :actor_id, now())"
            ),
            {"id": audit_log_id, "actor_id": user_id},
        )
        conn.execute(
            text(
                "INSERT INTO workflow_transitions (id, model_id, actor_id, from_state, to_state, note, created_at) "
                "VALUES (:id, :model_id, :actor_id, 'SUBMITTED', 'SUBMITTED', 'test', now())"
            ),
            {"id": workflow_transition_id, "model_id": model_id, "actor_id": user_id},
        )
        conn.execute(
            text(
                "INSERT INTO documents (id, document_group_id, model_id, file_ref, version_note, uploaded_by, created_at) "
                "VALUES (:id, :id, :model_id, 'test.pdf', 'v1', :uploaded_by, now())"
            ),
            {"id": document_id, "model_id": model_id, "uploaded_by": user_id},
        )
        conn.commit()

    return {
        "audit_log": audit_log_id,
        "workflow_transitions": workflow_transition_id,
        "documents": document_id,
    }


@pytest.mark.parametrize("table", ["audit_log", "workflow_transitions", "documents"])
def test_update_is_denied_at_db_level(test_engine, seeded_row_ids, table):
    with test_engine.connect() as conn:
        with pytest.raises(ProgrammingError, match="append-only"):
            conn.execute(text(f"UPDATE {table} SET id = id WHERE id = :id"), {"id": seeded_row_ids[table]})
            conn.commit()


@pytest.mark.parametrize("table", ["audit_log", "workflow_transitions", "documents"])
def test_delete_is_denied_at_db_level(test_engine, seeded_row_ids, table):
    with test_engine.connect() as conn:
        with pytest.raises(ProgrammingError, match="append-only"):
            conn.execute(text(f"DELETE FROM {table} WHERE id = :id"), {"id": seeded_row_ids[table]})
            conn.commit()


@pytest.mark.parametrize("table", ["audit_log", "workflow_transitions", "documents"])
def test_truncate_is_denied_at_db_level(test_engine, seeded_row_ids, table):
    """The gap the old REVOKE-based approach missed entirely: REVOKE
    UPDATE, DELETE never touched TRUNCATE, so the app's own runtime role
    could wipe the whole table in one statement. Confirmed against a real
    Postgres instance before this fix existed. TRUNCATE's trigger is
    statement-level, so unlike UPDATE/DELETE it doesn't need a matching
    row -- it fires regardless of whether the table is empty."""
    with test_engine.connect() as conn:
        with pytest.raises(ProgrammingError, match="append-only"):
            conn.execute(text(f"TRUNCATE {table}"))
            conn.commit()


def test_select_and_insert_still_work_on_audit_log(test_engine):
    """The point of append-only is INSERT/SELECT still work fine: this
    isn't a fully locked table, only UPDATE/DELETE/TRUNCATE are blocked."""
    with test_engine.connect() as conn:
        conn.execute(
            text(
                "INSERT INTO audit_log (id, action, target_type, target_id, created_at) "
                "VALUES (:id, 'test_action_2', 'test', :id, now())"
            ),
            {"id": str(uuid.uuid4())},
        )
        conn.commit()
        result = conn.execute(text("SELECT count(*) FROM audit_log WHERE action = 'test_action_2'"))
        assert result.scalar() == 1
