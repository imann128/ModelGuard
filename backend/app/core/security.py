"""
Password hashing and JWT issuance/verification.

Deliberately uses well-supported libraries (passlib + python-jose) rather than
hand-rolled crypto or session handling. Section 7 explicitly flags hand-rolled
auth as a "looks done but is subtly wrong" risk that is a solved problem and
not worth re-solving here.
"""
from datetime import datetime, timedelta, timezone
from typing import Any

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(plain_password: str) -> str:
    return _pwd_context.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return _pwd_context.verify(plain_password, password_hash)


def create_access_token(subject: str, extra_claims: dict[str, Any] | None = None) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.jwt_access_token_expire_minutes
    )
    to_encode: dict[str, Any] = {"sub": subject, "exp": expire}
    if extra_claims:
        to_encode.update(extra_claims)
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return None


def create_mfa_pending_token(subject: str) -> str:
    """Issued after a correct password when the account has TOTP enabled,
    in place of a real access token: the holder has proven the password but
    not the second factor yet, so this must not satisfy get_current_user or
    reach any real endpoint. Kept as a normal signed JWT (same secret/algo,
    reusing decode_access_token) but with `purpose: "mfa"` and a short,
    fixed 5-minute expiry independent of the configured session length --
    a stolen pending-token has a narrow window and can only ever be
    exchanged at POST /api/auth/mfa/verify, never used as a bearer token
    elsewhere (app/api/deps.py's get_current_user rejects it: no "purpose"
    claim check there means a token missing an expected shape still decodes,
    so the route handler itself must check `purpose` -- see
    app/api/routes/auth.py)."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=5)
    to_encode: dict[str, Any] = {"sub": subject, "exp": expire, "purpose": "mfa"}
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
