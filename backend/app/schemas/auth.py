import uuid

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.enums import RoleName


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    roles: list[RoleName] = []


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
    password: str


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
