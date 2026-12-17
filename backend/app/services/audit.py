"""
FR9: the single write path for audit_log entries. Every mutating endpoint
calls `write_audit_log(...)` inside the same DB transaction as its actual
write, so the two either both commit or both roll back. This module is
decided in Week 1-2 deliberately (Section 8/9) precisely because retrofitting
it onto a half-built system means touching every module a second time.

Baseline immutability (Section 9): the DB-level append-only enforcement lives
in app/db/append_only.sql (a BEFORE UPDATE/DELETE/TRUNCATE trigger on
audit_log). This module never issues an UPDATE or DELETE against audit_log,
which is the python-side half of the same guarantee.

Hash-chaining (tamper-evidence, formerly a stretch goal, now implemented):
every row this module writes gets an `entry_hash` covering its own content
plus the previous chained row's `entry_hash` (`prev_hash`). Verifying the
chain (verify_audit_chain, below) re-derives every entry_hash from the
stored content and confirms each row's prev_hash matches the row before it.
A row edited or removed out from under the app -- e.g. by an attacker who
manages to disable the append-only trigger directly, which the DB-level
enforcement alone cannot stop -- breaks the chain from that point on, which
verify_audit_chain reports. This is strictly an addition on top of the
DB-level enforcement, not a replacement for it: the trigger is what makes
tampering hard in the first place, and the chain is what makes it provable
if that first line is ever defeated.
"""
import hashlib
import json
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import BigInteger, cast, func, select
from sqlalchemy.orm import Session

from app.models.audit import AuditLog

# The prev_hash recorded on the first entry of the chain. Not all-zeros
# for no reason: an all-zero (or empty-string) genesis value is the kind of
# thing that's easy to also produce by accident (e.g. a bug that leaves
# prev_hash unset), which would make a corrupted "first row" indistinguishable
# from a legitimate one. This exact 64-hex-char string is specific enough that
# a match is only ever the intentional genesis marker.
GENESIS_HASH = "b44dcf4d067869b16c83d49cfe944347c42d836e7a2d59f718fb623a9c865fea"  # sha256("modelguard-audit-log-genesis")


def _canonical_entry_json(
    *,
    prev_hash: str,
    seq: int,
    actor_id: uuid.UUID | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | None,
    payload: dict | None,
    created_at: datetime,
) -> str:
    """A single, fixed serialization of "everything about this entry that
    must not change" -- used both when writing (to compute entry_hash) and
    when verifying (to re-derive it). sort_keys + fixed separators so the
    same logical entry always serializes identically regardless of dict
    insertion order; without that, two runs of the same content could hash
    differently and every existing row would spuriously "fail" verification
    the moment this module was reloaded.
    """
    fields = {
        "prev_hash": prev_hash,
        "seq": seq,
        "actor_id": str(actor_id) if actor_id is not None else None,
        "action": action,
        "target_type": target_type,
        "target_id": str(target_id) if target_id is not None else None,
        "payload": payload,
        # isoformat on an aware UTC datetime is unambiguous and stable;
        # storing/re-deriving from the same in-memory value (rather than
        # round-tripping through Postgres, which truncates to microseconds
        # but is otherwise exact) means this never drifts between write and
        # verify time for a row that hasn't been tampered with.
        "created_at": created_at.astimezone(timezone.utc).isoformat(),
    }
    return json.dumps(fields, sort_keys=True, separators=(",", ":"), default=str)


def _compute_entry_hash(**fields) -> str:
    canonical = _canonical_entry_json(**fields)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def write_audit_log(
    db: Session,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | None,
    payload: dict | None = None,
) -> AuditLog:
    # Serializes every audit-log append across the whole app (all workers,
    # all requests) with a single global key: the chain has exactly one
    # tail at a time, so "read the current tail, then insert the next
    # entry pointing at it" is a classic TOCTOU race if two writers do it
    # concurrently without this. Same pg_advisory_xact_lock pattern as
    # app/core/rate_limit.py's check_rate_limit -- transaction-scoped,
    # released automatically on this transaction's commit/rollback, so a
    # crashed worker can't leave it held. Deliberately one lock for the
    # whole table rather than a per-key lock (rate_limit.py's key is a
    # per-IP/per-user bucket that can safely run in parallel across keys;
    # here there is only one chain, so there is only one thing to
    # serialize).
    db.execute(select(func.pg_advisory_xact_lock(cast(func.hashtext("modelguard:audit_log_chain"), BigInteger))))

    tail = db.execute(
        select(AuditLog.seq, AuditLog.entry_hash)
        .where(AuditLog.entry_hash.is_not(None))
        .order_by(AuditLog.seq.desc())
        .limit(1)
    ).first()
    if tail is None:
        prev_hash = GENESIS_HASH
        seq = 1
    else:
        prev_hash = tail.entry_hash
        seq = tail.seq + 1

    # Computed in Python, not left to the DB's server_default, specifically
    # so the exact value being stored is known here and can be included in
    # entry_hash -- a hash computed before the row's real created_at is
    # known wouldn't actually cover what got stored.
    created_at = datetime.now(timezone.utc)

    entry_hash = _compute_entry_hash(
        prev_hash=prev_hash,
        seq=seq,
        actor_id=actor_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        payload=payload,
        created_at=created_at,
    )

    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        payload=payload,
        seq=seq,
        prev_hash=prev_hash,
        entry_hash=entry_hash,
        created_at=created_at,
    )
    db.add(entry)
    db.flush()  # get entry.id without committing; caller controls the transaction boundary
    return entry


@dataclass
class ChainVerificationResult:
    ok: bool
    entries_checked: int
    # Set only when ok is False: the seq of the first entry where the
    # chain no longer verifies, and a short machine-readable reason.
    first_broken_seq: int | None = None
    reason: str | None = None


def verify_audit_chain(db: Session) -> ChainVerificationResult:
    """Walks every hash-chained row (entry_hash IS NOT NULL) in seq order
    and confirms: (1) each row's prev_hash equals the previous row's
    entry_hash (or GENESIS_HASH for the first row), and (2) each row's
    entry_hash matches what its stored content actually hashes to. Either
    check failing means a row was altered, removed, or reordered after it
    was written -- the DB-level append-only trigger should already prevent
    that, so a broken chain here means that protection was somehow
    defeated, not that this check is redundant with it.

    Rows with entry_hash IS NULL (written before hash-chaining existed, or
    inserted directly for test scaffolding -- see app/models/audit.py's
    docstring) are skipped entirely: they were never part of the chain, so
    they're neither verified nor treated as a break in it.
    """
    rows = db.execute(
        select(AuditLog).where(AuditLog.entry_hash.is_not(None)).order_by(AuditLog.seq.asc())
    ).scalars().all()

    expected_prev = GENESIS_HASH
    for row in rows:
        if row.prev_hash != expected_prev:
            return ChainVerificationResult(
                ok=False,
                entries_checked=row.seq,
                first_broken_seq=row.seq,
                reason=f"entry seq={row.seq} has prev_hash that doesn't match the preceding chained entry",
            )

        recomputed = _compute_entry_hash(
            prev_hash=row.prev_hash,
            seq=row.seq,
            actor_id=row.actor_id,
            action=row.action,
            target_type=row.target_type,
            target_id=row.target_id,
            payload=row.payload,
            created_at=row.created_at,
        )
        if recomputed != row.entry_hash:
            return ChainVerificationResult(
                ok=False,
                entries_checked=row.seq,
                first_broken_seq=row.seq,
                reason=f"entry seq={row.seq}'s content no longer matches its stored entry_hash",
            )

        expected_prev = row.entry_hash

    return ChainVerificationResult(ok=True, entries_checked=len(rows))
