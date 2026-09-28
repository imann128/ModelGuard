import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, JSON, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AuditLog(Base):
    """
    FR9: the highest architectural-risk item per Section 9. Baseline
    implementation (see docs/workflow-state-machine.md and Section 9/10):
    "immutable" (DB-level append-only, no UPDATE/DELETE/TRUNCATE permitted
    against this table; see app/db/append_only.sql) plus "tamper-evident"
    (hash-chained): each row's entry_hash covers its own content and the
    previous row's entry_hash, so altering or removing a historical row
    (e.g. by an attacker who defeats the append-only trigger directly,
    such as a compromised superuser session disabling it) breaks the chain
    from that point forward in a way app/services/audit.py's
    verify_audit_chain() (see scripts/verify_audit_chain.py) will detect,
    even though the DB-level trigger alone couldn't have stopped that
    attacker.

    seq/prev_hash/entry_hash are populated for every row written through
    app.services.audit.write_audit_log (the module's own docstring: "the
    single write path for audit_log entries"), but stay nullable at the
    schema level: a handful of tests insert rows via raw SQL that predates
    hash-chaining and never mention these columns, and there is no real
    benefit to making that raw SQL scaffolding also carry a valid chain
    entry. verify_audit_chain() only ever walks rows where entry_hash IS
    NOT NULL, so those legacy/out-of-band rows don't participate in
    verification at all rather than being reported as tampered.
    """

    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(255), nullable=False)
    target_type: Mapped[str] = mapped_column(String(100), nullable=False)
    target_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # Hash-chain fields (FR9 stretch goal, now implemented -- see the class
    # docstring and app/services/audit.py). `seq` is assigned by the
    # application under an advisory lock, not a DB identity/serial column
    # (see this column's own migration, c4d8f1a6e295, for why: audit_log
    # permits no UPDATE, so entry_hash must be known before/at INSERT time,
    # which rules out "insert, then read back a DB-assigned id, then
    # backfill the hash").
    seq: Mapped[int | None] = mapped_column(BigInteger, nullable=True, unique=True)
    prev_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    entry_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
