import uuid

from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints, field_validator

from app.models.enums import RoleName


class UserCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=255)]
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=8, max_length=128)]
    roles: list[RoleName] = []

    @field_validator("password")
    @classmethod
    def _within_bcrypt_limit(cls, v: str) -> str:
        # bcrypt silently ignores everything after 72 bytes.
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes")
        return v


class UserOut(BaseModel):
    id: uuid.UUID
    name: str
    email: EmailStr
    roles: list[RoleName]
    is_active: bool
    # Exposes only the on/off state, never totp_secret or
    # mfa_recovery_codes -- this schema is what /auth/me and /auth/users
    # return, so those two fields must never appear on a response model.
    mfa_enabled: bool = Field(validation_alias="totp_enabled")

    model_config = {"from_attributes": True, "populate_by_name": True}

    @field_validator("roles", mode="before")
    @classmethod
    def _extract_role_names(cls, v):
        # `User.roles` is a list of ORM `Role` objects; unwrap to the enum
        # values UserOut actually declares.
        return [r.name if hasattr(r, "name") else r for r in v]


class LoginRequest(BaseModel):
    email: EmailStr
    password: Annotated[str, StringConstraints(max_length=128)]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginResponse(BaseModel):
    """/api/auth/login's real response shape. When the account has TOTP
    enabled, no access token is issued yet -- only a short-lived
    mfa_token to be exchanged at /api/auth/mfa/verify. Kept as one
    endpoint/one response model (rather than a second endpoint) so the
    frontend has a single place to branch on `mfa_required`."""

    mfa_required: bool
    access_token: str | None = None
    token_type: str = "bearer"
    mfa_token: str | None = None


class MfaEnrollResponse(BaseModel):
    """Returned by /api/auth/mfa/enroll. `secret` is included alongside the
    QR code so a user without a camera/phone-scan flow can still type it
    in manually -- every real-world authenticator app supports both. Not
    yet enabled: the account only starts requiring MFA once /mfa/confirm
    succeeds."""

    secret: str
    otpauth_uri: str
    qr_code_png_base64: str
    recovery_codes: list[str]


class MfaConfirmRequest(BaseModel):
    code: str


class MfaVerifyRequest(BaseModel):
    mfa_token: str
    code: str


class MfaDisableRequest(BaseModel):
    password: str
    code: str


class UserDirectoryOut(BaseModel):
    """What any signed-in user may see about colleagues: enough to show
    "Owner: Sara Khan" instead of a UUID. No email, no MFA state."""

    id: uuid.UUID
    name: str
    roles: list[RoleName]

    model_config = {"from_attributes": True}

    @field_validator("roles", mode="before")
    @classmethod
    def _extract_role_names(cls, v):
        return [r.name if hasattr(r, "name") else r for r in v]
