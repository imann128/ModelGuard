from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    App configuration. Design note (NFR5 / Section 4 & 10): TOTP-based MFA
    is implemented (app/core/mfa.py, User.totp_secret/totp_enabled); true
    SSO/SAML federation to an external IdP is not, since that needs a real
    identity provider's credentials this build doesn't have. We keep
    `email` as the single identity field on `users` specifically so an
    identity-provider field (`sso_subject`, already present and unused)
    could be wired up later without a schema rewrite.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Secrets are never hard-coded here (CS344 rubric: no passwords or keys
    # in the repository). Both values are required and come from the
    # environment or from backend/.env, which is git-ignored. Copy
    # backend/.env.example to backend/.env to get started locally.
    database_url: str
    jwt_secret_key: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60 * 8  # 8-hour session, prototype-scale

    # NFR2: monitoring refresh cadence, configurable per tier. Placeholder defaults
    # pending real domain calibration (see FR7 tradeoff note).
    default_drift_psi_threshold: float = 0.2

    # NFR hardening (Weeks 11-12): basic brute-force throttle on login,
    # backed by Postgres (app/core/rate_limit.py) so it holds across
    # multiple uvicorn workers, not just within one process.
    login_rate_limit_max_attempts: int = 20
    login_rate_limit_window_seconds: float = 60.0

    # NFR hardening: much stricter than login's, since a TOTP code is only
    # 6 digits (10^6 space) versus an arbitrary-length password -- 5 tries
    # per 5 minutes still comfortably covers a real user fat-fingering a
    # stale/mistyped code, while keeping brute-force infeasible.
    mfa_rate_limit_max_attempts: int = 5
    mfa_rate_limit_window_seconds: float = 300.0

    # NFR hardening (punch-list item 4): only ever sent when the request is
    # detected as secure (see main.py's SecurityHeadersMiddleware) -- 2
    # years + includeSubDomains is the standard "serious about it" value
    # (matches what HSTS preload submission itself requires as a floor),
    # not a magic number picked at random. Configurable here rather than
    # hardcoded so a real deployment can shorten it for an initial rollout
    # (a long max-age is somewhat risky to turn on before you're sure HTTPS
    # is solid everywhere, since browsers hold onto it) without a code
    # change.
    hsts_max_age_seconds: int = 63072000

    # NFR hardening: explicit CORS allowlist rather than "allow everything."
    # Comma-separated in .env (e.g. "https://modelguard.example,https://app.example").
    # Defaults to the Vite dev server origin so local development keeps working
    # out of the box.
    cors_allowed_origins: str = "http://127.0.0.1:5173,http://localhost:5173"

    # Public demo-request form (Contact page): per-IP throttle so the one
    # unauthenticated write endpoint cannot be used to flood the table.
    contact_rate_limit_max_attempts: int = 5
    contact_rate_limit_window_seconds: float = 600.0

    @field_validator("jwt_secret_key")
    @classmethod
    def _reject_placeholder(cls, v: str) -> str:
        if "CHANGE_ME" in v:
            raise ValueError("JWT_SECRET_KEY is still the example placeholder; generate a random one")
        return v

    @field_validator("database_url")
    @classmethod
    def _use_psycopg_driver(cls, v: str) -> str:
        # Hosting providers (Render, Railway, Heroku) hand out
        # "postgres://" or "postgresql://" URLs; SQLAlchemy needs the
        # driver named explicitly to use psycopg 3.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    @property
    def cors_allowed_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_allowed_origins.split(",") if origin.strip()]


settings = Settings()
