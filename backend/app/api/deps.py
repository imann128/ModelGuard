"""
Centralized RBAC dependencies (Section 7/9): permission checks live here, as
FastAPI dependencies applied per-route, never as inline if-checks scattered
across handlers and never as a frontend-only concern. This is what makes
"enforced at the API level" (FR1, Section 9 risk #4) verifiable by reading
one file instead of auditing every endpoint by hand.
"""
import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.enums import RoleName
from app.models.model import ModelRecord
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None or "sub" not in payload:
        raise credentials_error

    # MFA hardening: a pending-MFA token (issued by /api/auth/login when
    # totp_enabled is True, see create_mfa_pending_token) is signed with
    # the same secret/algorithm as a real access token, so it decodes fine
    # here -- the one thing distinguishing it is the "purpose" claim a real
    # access token never carries. Without this check, a stolen or leaked
    # pending token would work as a full bearer token against every
    # endpoint, silently skipping the second factor it exists to enforce.
    if payload.get("purpose") is not None:
        raise credentials_error

    try:
        user_id = uuid.UUID(payload["sub"])
    except ValueError:
        raise credentials_error from None

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise credentials_error
    return user


def ensure_can_write_model(model: ModelRecord, user: User) -> None:
    """A user whose only writing role is Model Owner may add data to their own models only."""
    if model.owner_id == user.id:
        return
    if not (user.has_role(RoleName.VALIDATOR) or user.has_role(RoleName.MRM_COMMITTEE)):
        raise HTTPException(status_code=403, detail="Model Owners can only change their own models")


def require_roles(*allowed: RoleName):
    """
    Route-level guard: `Depends(require_roles(RoleName.MRM_COMMITTEE))`.
    Returns the current user if they hold at least one of the allowed roles;
    otherwise 403. This is deliberately a dependency factory, not a decorator,
    so it composes with FastAPI's own dependency injection and shows up
    explicitly in each route's signature, easy to grep and easy to audit.
    """

    def _check(current_user: User = Depends(get_current_user)) -> User:
        if not any(current_user.has_role(role) for role in allowed):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires one of roles: {[r.value for r in allowed]}",
            )
        return current_user

    return _check
