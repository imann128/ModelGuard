"""
NFR hardening: rate limiting for POST /api/auth/login and
POST /api/auth/mfa/{verify,disable}. Those are the endpoints an attacker can
hammer without already holding full, valid access (every other endpoint
requires a real JWT, which is already the actual access control) -- login
without a password, mfa/verify without the current TOTP code.

Backed by Postgres (app/models/rate_limit.py's RateLimitHit), not an
in-memory dict. The in-memory version this replaces worked correctly under
`uvicorn app.main:app` (one process) but silently broke under more than one
worker or more than one instance: each process kept its own counts, so a
deployment with e.g. 4 workers gave an attacker 4x the configured attempt
budget with no error or warning anywhere -- looked done, wasn't, exactly
the kind of gap Section 7 calls out about hand-rolled auth/security code.
Using the Postgres instance every worker already connects to gives every
worker the same view of a key's attempt history for free, no new service
(e.g. Redis) to run or containerize.

Concurrency: a fixed-window-log check-then-insert is a classic TOCTOU race
if two requests for the same key land at the same instant on different
workers/connections. `pg_advisory_xact_lock` serializes that per key: it's
a transaction-scoped advisory lock, released automatically on commit or
rollback, so there's no separate unlock call and no way a crashed worker
can leave one held.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import BigInteger, cast, delete, func, select
from sqlalchemy.orm import Session

from app.models.rate_limit import RateLimitHit


def check_rate_limit(db: Session, key: str, max_attempts: int, window_seconds: float) -> bool:
    """Records an attempt for `key` if it's allowed, and returns whether it
    was: True if this attempt is under budget (and now recorded), False if
    the key is currently over its max_attempts-per-window_seconds fixed
    window (attempt is NOT recorded in that case, matching the old
    in-memory version's semantics). Commits `db`'s current transaction as
    part of checking -- callers should treat this as a self-contained unit
    of work, not assume anything else on `db` is still pending after
    calling it."""
    # hashtext() is Postgres's own string->int32 hash, the standard way to
    # turn an arbitrary string key into the integer pg_advisory_xact_lock
    # needs; cast to bigint since that's the single-argument overload's
    # signature (int32 always fits, sign doesn't matter -- it's only ever
    # compared for equality against other hashes of the same key).
    db.execute(select(func.pg_advisory_xact_lock(cast(func.hashtext(key), BigInteger))))

    cutoff = datetime.now(timezone.utc) - timedelta(seconds=window_seconds)
    db.execute(delete(RateLimitHit).where(RateLimitHit.key == key, RateLimitHit.hit_at < cutoff))

    count = db.scalar(select(func.count()).select_from(RateLimitHit).where(RateLimitHit.key == key))
    if count >= max_attempts:
        db.commit()  # persist the prune and release the advisory lock
        return False

    db.add(RateLimitHit(key=key))
    db.commit()
    return True
