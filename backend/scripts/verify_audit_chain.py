"""Walks the audit_log hash chain and reports whether it's intact.

Punch-list item: FR9 hash-chaining needs a real verification mechanism, not
just the columns. A script (not an admin API endpoint) deliberately, in
keeping with FR13's own documented decision to keep the admin panel minimal
(app/api/routes/admin.py: "don't over-build this... shouldn't absorb build
time that FR4/FR6/FR9 need more") -- this is exactly the kind of operational
check an admin/auditor runs periodically or after an incident, not something
that needs to be reachable from the app's own UI.

Run via `python -m scripts.verify_audit_chain` from the backend/ directory
(matches how scripts/seed_admin.py and scripts/apply_append_only.py are
invoked). Exits 0 and prints "OK" if the chain verifies; exits 1 and prints
where it broke otherwise, so this is safe to wire into a cron job or a CI
step and have it actually fail loudly.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.session import SessionLocal
from app.services.audit import verify_audit_chain

if __name__ == "__main__":
    db = SessionLocal()
    try:
        result = verify_audit_chain(db)
    finally:
        db.close()

    if result.ok:
        print(f"OK: {result.entries_checked} chained audit_log entries verified, chain intact.")
        sys.exit(0)
    else:
        print(
            f"TAMPER DETECTED: chain verification failed at seq={result.first_broken_seq} "
            f"({result.entries_checked} entries checked before the break).\n"
            f"Reason: {result.reason}"
        )
        sys.exit(1)
