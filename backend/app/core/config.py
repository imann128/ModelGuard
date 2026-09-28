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

    # Port 5433, matching docker-compose.yml's host mapping (not Postgres's
    # usual 5432) so this doesn't collide with a native Postgres install
    # already running on the host for other projects. Override via .env if
    # your setup differs.
    database_url: str = "postgresql+psycopg://modelguard:modelguard_dev_password@localhost:5433/modelguard"

    jwt_secret_key: str = "dev-only-secret-change-me"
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

    @property
    def cors_allowed_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_allowed_origins.split(",") if origin.strip()]


settings = Settings()
