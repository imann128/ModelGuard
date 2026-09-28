"""
FR9 hash-chaining (punch-list item: "prev_hash/entry_hash columns still
reserved-but-unused"). Proves three things the columns existing doesn't by
itself prove: (1) write_audit_log actually links each new entry to the
previous one, (2) verify_audit_chain accepts a real, untouched chain, and
(3) it actually catches tampering -- not just "doesn't crash on a healthy
chain", which a verifier that always returns True would also pass.

Tampering is simulated by disabling app/db/append_only.sql's own trigger
before the UPDATE and re-enabling it after: the trigger is what normally
makes this impossible even for the app's own DB role (see
test_audit_log_immutability.py), so this test is deliberately reaching past
that protection to prove the *second*, independent layer -- the hash chain
-- still catches what the first layer, hypothetically, didn't.
"""
import uuid

from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from app.services.audit import GENESIS_HASH, verify_audit_chain, write_audit_log


def _session(test_engine):
    return sessionmaker(bind=test_engine)()


def test_write_audit_log_chains_consecutive_entries(test_engine):
    db = _session(test_engine)
    try:
        # actor_id is nullable but FK-constrained to users(id) when set (see
        # app/models/audit.py); None avoids needing a real seeded user just
        # to prove the chain links together.
        e1 = write_audit_log(db, actor_id=None, action="chain_test_1", target_type="test", target_id=None)
        e2 = write_audit_log(db, actor_id=None, action="chain_test_2", target_type="test", target_id=None)
        db.commit()

        assert e2.seq == e1.seq + 1
        assert e2.prev_hash == e1.entry_hash
        assert e1.entry_hash != e2.entry_hash
        # Every real entry's own hash must actually depend on its content,
        # not just be a constant/placeholder -- two different actions at
        # consecutive seqs must not collide.
        assert e1.entry_hash is not None and e2.entry_hash is not None
    finally:
        db.close()


def test_first_ever_entry_chains_from_genesis(test_engine):
    # Uses a fresh key space (a brand-new DB session is fine; what matters
    # is asserting the *shape* of the very first row's prev_hash, which by
    # construction is always GENESIS_HASH regardless of how many chained
    # rows already exist from other tests -- so read back the very first
    # chained row instead of assuming this table is empty.
    db = _session(test_engine)
    try:
        first = db.execute(
            text("SELECT prev_hash FROM audit_log WHERE entry_hash IS NOT NULL ORDER BY seq ASC LIMIT 1")
        ).first()
        assert first is not None
        assert first.prev_hash == GENESIS_HASH
    finally:
        db.close()


def test_verify_audit_chain_passes_on_untampered_chain(test_engine):
    db = _session(test_engine)
    try:
        write_audit_log(db, actor_id=None, action="chain_test_verify_ok", target_type="test", target_id=None)
        db.commit()

        result = verify_audit_chain(db)
        assert result.ok is True
        assert result.first_broken_seq is None
        assert result.entries_checked > 0
    finally:
        db.close()


def test_verify_audit_chain_ignores_legacy_rows_with_no_hash(test_engine):
    """Rows inserted before hash-chaining existed (or via raw SQL, like
    test_audit_log_immutability.py's own fixture) have entry_hash IS NULL.
    They must not make verification fail -- they were never part of the
    chain to begin with."""
    db = _session(test_engine)
    try:
        db.execute(
            text(
                "INSERT INTO audit_log (id, action, target_type, target_id, created_at) "
                "VALUES (:id, 'legacy_unhashed_action', 'test', :id, now())"
            ),
            {"id": str(uuid.uuid4())},
        )
        db.commit()

        result = verify_audit_chain(db)
        assert result.ok is True
    finally:
        db.close()


def test_verify_audit_chain_detects_a_tampered_row(test_engine):
    db = _session(test_engine)
    try:
        target = write_audit_log(
            db, actor_id=None, action="chain_test_will_be_tampered", target_type="test", target_id=None
        )
        db.commit()
        tampered_seq = target.seq
    finally:
        db.close()

    # Reach past the append-only trigger the same way a determined attacker
    # with direct DB access would have to: disable it, make the write the
    # trigger exists to prevent, then re-enable it. If this ever needs a
    # DB role without ALTER TABLE privileges, that's a sign the *trigger*
    # protection has gotten stronger, not a reason to remove this test --
    # it would just mean simulating "the first layer was defeated" gets
    # harder to write, which is a good problem to have.
    #
    # test_engine is session-scoped (shared across every test module), so
    # this tamper is put back afterwards in a finally block -- leaving it
    # in place would permanently break the chain for the rest of the test
    # session and fail any later, unrelated test that also calls
    # verify_audit_chain.
    def _set_payload(payload_json: str | None) -> None:
        with test_engine.connect() as conn:
            conn.execute(text("ALTER TABLE audit_log DISABLE TRIGGER audit_log_append_only_row"))
            conn.execute(
                text("UPDATE audit_log SET payload = CAST(:payload AS json) WHERE seq = :seq"),
                {"payload": payload_json, "seq": tampered_seq},
            )
            conn.execute(text("ALTER TABLE audit_log ENABLE TRIGGER audit_log_append_only_row"))
            conn.commit()

    try:
        _set_payload('{"tampered": true}')

        db = _session(test_engine)
        try:
            result = verify_audit_chain(db)
            assert result.ok is False
            assert result.first_broken_seq == tampered_seq
            assert "entry_hash" in result.reason
        finally:
            db.close()
    finally:
        _set_payload(None)
        db = _session(test_engine)
        try:
            healed = verify_audit_chain(db)
            assert healed.ok is True, "failed to restore the chain to a healthy state after the tamper test"
        finally:
            db.close()
