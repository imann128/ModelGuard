import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import RoleName


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)

    # NFR5 design-for-not-implemented: an identity-provider subject id, left
    # nullable and unused, so SSO/SAML could be wired in later without a
    # schema rewrite (Section 4). Not exposed via any API in this build.
    sso_subject: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)

    # TOTP-based MFA. `totp_secret` is written on /mfa/enroll but stays
    # unenforced (`totp_enabled=False`) until the user proves possession of
    # it via /mfa/confirm -- otherwise a stolen/expired enroll response
    # (or a client that never finished setup) could lock an account out of
    # its own login. Stored as plaintext base32 in this build, same trust
    # boundary as password_hash's table: protected by DB access control,
    # not application-layer encryption. A production deployment would put
    # this behind a KMS-backed column instead; out of scope here, see
    # docs/scope-cuts.md.
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(default=False, nullable=False)

    # One-time account-recovery codes, issued alongside totp_secret at
    # enroll time and shown to the user exactly once. Stored bcrypt-hashed
    # (same `_pwd_context` as password_hash) as a JSON array string, never
    # in plaintext -- these are equivalent to a second password. Consumed
    # (removed from the array) on use, same append-only-log honesty as the
    # rest of the app: each code works once.
    mfa_recovery_codes: Mapped[str | None] = mapped_column(String(2000), nullable=True)

    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    roles: Mapped[list["Role"]] = relationship(
        secondary="user_roles", back_populates="users", lazy="selectin"
    )

    def has_role(self, role: RoleName) -> bool:
        return any(r.name == role for r in self.roles)


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[RoleName] = mapped_column(unique=True, nullable=False)

    users: Mapped[list["User"]] = relationship(
        secondary="user_roles", back_populates="roles", lazy="selectin"
    )


class UserRole(Base):
    """users <-> roles, many-to-many (Section 2/5)."""

    __tablename__ = "user_roles"
    __table_args__ = (UniqueConstraint("user_id", "role_id", name="uq_user_role"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    role_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("roles.id"), nullable=False, index=True)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
