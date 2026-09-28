"""
TOTP-based MFA (Weeks 11-12 hardening, punch-list item 2).

Deliberately narrower than "SSO/MFA" as a single line item: real SSO means
federating identity to an external IdP (SAML/OIDC) that this build has no
credentials for and cannot fake without shipping a dead button. TOTP MFA
needs no external dependency -- it's a shared secret plus an algorithm
(RFC 6238), fully self-contained against this app's own `User` model. See
`app/models/user.py` for the schema and its own honesty note about
`totp_secret` being plaintext-at-rest rather than KMS-encrypted.

Uses pyotp (well-supported, not hand-rolled crypto) for the same reason
app/core/security.py gives for python-jose/passlib: auth primitives are a
solved problem, not worth re-solving here.
"""
import base64
import io
import json
import secrets

import pyotp
import qrcode

from app.core.security import hash_password, verify_password

ISSUER = "ModelGuard"
_RECOVERY_CODE_COUNT = 8
_RECOVERY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I ambiguity


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def provisioning_uri(secret: str, email: str) -> str:
    return pyotp.totp.TOTP(secret).provisioning_uri(name=email, issuer_name=ISSUER)


def provisioning_qr_png_base64(uri: str) -> str:
    """Renders the otpauth:// URI as a QR code PNG, base64-encoded for
    direct embedding in a JSON response as a data: URL. Generated
    server-side so the frontend doesn't need its own QR-rendering
    dependency for what is, in this build, a single enroll screen."""
    img = qrcode.make(uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def verify_totp_code(secret: str, code: str) -> bool:
    """valid_window=1 tolerates one 30s step of clock drift either side,
    matching how every mainstream authenticator app / RFC 6238 reference
    implementation behaves -- without it, a phone a few seconds out of
    sync with the server produces confusing, intermittent login failures
    that look like a bug rather than a clock."""
    totp = pyotp.TOTP(secret)
    return totp.verify(code, valid_window=1)


def generate_recovery_codes() -> list[str]:
    """Plaintext codes to show the user exactly once. Formatted in two
    groups of 5 (e.g. ABCDE-2F7HJ) purely for human readability/typing,
    not a security property."""
    codes = []
    for _ in range(_RECOVERY_CODE_COUNT):
        raw = "".join(secrets.choice(_RECOVERY_CODE_ALPHABET) for _ in range(10))
        codes.append(f"{raw[:5]}-{raw[5:]}")
    return codes


def hash_recovery_codes(codes: list[str]) -> str:
    """Stored as a JSON array of bcrypt hashes, via the same hash_password
    used for the account password itself -- these are equivalent to a
    second password and get the same treatment, never stored in
    plaintext."""
    return json.dumps([hash_password(c) for c in codes])


def consume_recovery_code(stored: str | None, submitted: str) -> str | None:
    """Checks `submitted` against the stored hashed codes. Returns the
    updated JSON string (with the matched code removed) if it matched, or
    None if it didn't -- the caller decides what "None" means (invalid
    code) versus persisting the returned string (code consumed, one-time
    use enforced)."""
    if not stored:
        return None
    hashes: list[str] = json.loads(stored)
    for h in hashes:
        if verify_password(submitted.strip(), h):
            hashes.remove(h)
            return json.dumps(hashes)
    return None
