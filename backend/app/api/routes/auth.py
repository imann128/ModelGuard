import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.config import settings
from app.core.mfa import (
    consume_recovery_code,
    generate_recovery_codes,
    generate_totp_secret,
    hash_recovery_codes,
    provisioning_qr_png_base64,
    provisioning_uri,
    verify_totp_code,
)
from app.core.rate_limit import check_rate_limit
from app.core.security import (
    create_access_token,
    create_mfa_pending_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.enums import RoleName
from app.models.user import Role, User, UserRole
from app.schemas.auth import (
    LoginRequest,
    LoginResponse,
    MfaConfirmRequest,
    MfaDisableRequest,
    MfaEnrollResponse,
    MfaVerifyRequest,
    TokenResponse,
    UserCreate,
    UserOut,
)
from app.services.audit import write_audit_log

router = APIRouter(prefix="/api/auth", tags=["auth"])

_DUMMY_HASH = hash_password("no-such-account")


def _enforce_login_rate_limit(request: Request, db: Session = Depends(get_db)) -> None:
    """Keyed by client IP, not email. An attacker rotating through emails
    against one IP is the case this actually needs to stop; a legitimate
    user mistyping their own password a few times from one IP is the case
    it must not block too aggressively (see the generous default in
    Settings). `db` here is the same session instance the route handler's
    own `db` dependency resolves to (FastAPI caches a dependency's result
    per request), so check_rate_limit's commit happens on that one
    connection, not a second one."""
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(
        db, client_ip, settings.login_rate_limit_max_attempts, settings.login_rate_limit_window_seconds
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Try again in a minute.",
        )


def _enforce_mfa_rate_limit(db: Session, user_id) -> None:
    """Keyed by user id, not IP: the thing being brute-forced here is a
    6-digit code tied to one specific account, so that account's own
    attempt budget is what has to be scarce, regardless of how many IPs
    an attacker spreads the guesses across."""
    if not check_rate_limit(
        db, f"mfa:{user_id}", settings.mfa_rate_limit_max_attempts, settings.mfa_rate_limit_window_seconds
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many MFA attempts. Try again in a few minutes.",
        )


@router.post("/login", response_model=LoginResponse, dependencies=[Depends(_enforce_login_rate_limit)])
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    # Second limit keyed by account: the client IP comes from X-Forwarded-For
    # behind a proxy and can be forged to dodge the per-IP limit above.
    if not check_rate_limit(
        db,
        f"login:{payload.email.lower()}",
        settings.login_rate_limit_max_attempts,
        settings.login_rate_limit_window_seconds,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Try again in a minute.",
        )

    user = db.scalar(select(User).where(User.email == payload.email))
    # Always run one bcrypt check, so response time does not reveal which emails exist.
    password_ok = verify_password(payload.password, user.password_hash if user else _DUMMY_HASH)
    if user is None or not password_ok:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    if user.totp_enabled:
        # Password proven, second factor not yet: no access token, no
        # audit "login" entry either -- that's only written once the
        # session is actually established below/in mfa_verify, so a
        # correct-password-wrong-code attempt never shows up in the audit
        # trail as a successful login.
        return LoginResponse(mfa_required=True, mfa_token=create_mfa_pending_token(subject=str(user.id)))

    token = create_access_token(subject=str(user.id))
    write_audit_log(
        db, actor_id=user.id, action="login", target_type="user", target_id=user.id
    )
    db.commit()
    return LoginResponse(mfa_required=False, access_token=token)


@router.post("/mfa/verify", response_model=TokenResponse)
def mfa_verify(payload: MfaVerifyRequest, db: Session = Depends(get_db)):
    """Second step of login when the account has TOTP enabled. Accepts
    either a live 6-digit TOTP code or one of the account's unused
    recovery codes (for the lost-device case) -- exactly one of the two
    needs to match."""
    claims = decode_access_token(payload.mfa_token)
    if claims is None or claims.get("purpose") != "mfa" or "sub" not in claims:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired MFA session")

    try:
        user_id = uuid.UUID(claims["sub"])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired MFA session"
        ) from None

    user = db.get(User, user_id)
    if user is None or not user.is_active or not user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired MFA session")

    _enforce_mfa_rate_limit(db, user.id)

    code = payload.code.strip()
    matched_recovery = False
    if verify_totp_code(user.totp_secret, code):
        pass
    else:
        updated_codes = consume_recovery_code(user.mfa_recovery_codes, code)
        if updated_codes is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid code")
        user.mfa_recovery_codes = updated_codes
        matched_recovery = True

    token = create_access_token(subject=str(user.id))
    write_audit_log(
        db,
        actor_id=user.id,
        action="login",
        target_type="user",
        target_id=user.id,
        payload={"mfa": "recovery_code" if matched_recovery else "totp"},
    )
    db.commit()
    return TokenResponse(access_token=token)


@router.post("/mfa/enroll", response_model=MfaEnrollResponse)
def mfa_enroll(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Starts (or restarts) enrollment. Does NOT set totp_enabled -- that
    only happens once /mfa/confirm proves the user actually captured the
    secret (scanned the QR / saved it), so a browser tab closed mid-setup
    can never leave the account requiring a code nobody has. Calling this
    again before confirming simply replaces the pending secret/codes."""
    # Re-enrolling would replace the second factor using only a session token.
    if current_user.totp_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="MFA is already enabled. Turn it off first."
        )

    secret = generate_totp_secret()
    codes = generate_recovery_codes()

    current_user.totp_secret = secret
    current_user.mfa_recovery_codes = hash_recovery_codes(codes)
    # totp_enabled stays False until /mfa/confirm.
    db.commit()

    uri = provisioning_uri(secret, current_user.email)
    return MfaEnrollResponse(
        secret=secret,
        otpauth_uri=uri,
        qr_code_png_base64=provisioning_qr_png_base64(uri),
        recovery_codes=codes,
    )


@router.post("/mfa/confirm", response_model=UserOut)
def mfa_confirm(
    payload: MfaConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.totp_secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Call /mfa/enroll first")
    if current_user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MFA is already enabled")
    if not verify_totp_code(current_user.totp_secret, payload.code.strip()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid code")

    current_user.totp_enabled = True
    write_audit_log(
        db, actor_id=current_user.id, action="mfa_enabled", target_type="user", target_id=current_user.id
    )
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/mfa/disable", response_model=UserOut)
def mfa_disable(
    payload: MfaDisableRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Requires the account password AND a currently-valid code/recovery
    code, not just the (already-authenticated) session -- an attacker who
    hijacks a logged-in session shouldn't be able to strip MFA off the
    account with nothing but that session, since that would turn "steal
    one access token" into "permanently downgrade this account's
    security"."""
    # Before the password check, so a stolen session cannot guess the password freely.
    _enforce_mfa_rate_limit(db, current_user.id)

    if not verify_password(payload.password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect password")
    if not current_user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MFA is not enabled")

    code = payload.code.strip()
    if not verify_totp_code(current_user.totp_secret, code):
        updated_codes = consume_recovery_code(current_user.mfa_recovery_codes, code)
        if updated_codes is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid code")

    current_user.totp_enabled = False
    current_user.totp_secret = None
    current_user.mfa_recovery_codes = None
    write_audit_log(
        db, actor_id=current_user.id, action="mfa_disabled", target_type="user", target_id=current_user.id
    )
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
):
    """
    FR13/Admin panel: only Admin can create users and assign roles.
    Admin manages accounts, not model content (Section 2): this endpoint
    grants no elevated access to model data itself.
    """
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(name=payload.name, email=payload.email, password_hash=hash_password(payload.password))
    db.add(user)
    db.flush()

    for role_name in set(payload.roles):
        role = db.scalar(select(Role).where(Role.name == role_name))
        if role is None:
            role = Role(name=role_name)
            db.add(role)
            db.flush()
        db.add(UserRole(user_id=user.id, role_id=role.id))

    write_audit_log(
        db,
        actor_id=admin.id,
        action="create_user",
        target_type="user",
        target_id=user.id,
        payload={"roles": [r.value for r in payload.roles]},
    )
    db.commit()
    db.refresh(user)
    return user
