from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.api.routes import admin, auth, documents, findings, metrics, models, notifications, regulatory, reports, workflow
from app.core.config import settings

app = FastAPI(title="ModelGuard API", version="0.1.0")

# NFR hardening: explicit allowlist rather than "*". In dev this defaults to
# the Vite dev server origin (see Settings.cors_allowed_origins); a real
# deployment sets CORS_ALLOWED_ORIGINS in its environment to its actual
# frontend origin(s) -- no MODELGUARD_ prefix: Settings has no
# env_prefix configured, so pydantic-settings matches env vars directly
# against field names (docker-compose.yml's `backend` service is the
# concrete example). allow_credentials=True because the frontend
# could move to cookie-based auth later, which is harmless with a real
# allowlist but would be a real vulnerability paired with
# allow_origins=["*"], which is exactly why that combination is avoided here.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """NFR hardening: a handful of response headers that cost nothing and
    close off classes of attack that don't otherwise come up in an API-only
    backend's own code (clickjacking via iframe embedding, MIME-sniffing a
    JSON response as something executable, leaking the full referrer to
    third parties).

    Strict-Transport-Security (punch-list item 4) is included, but
    self-gating: it's only ever written when the request is actually
    secure, checked two ways --

    1. `request.url.scheme == "https"`: true if this process itself
       terminates TLS (unlikely for a plain `uvicorn app.main:app`, but
       covers it).
    2. `X-Forwarded-Proto: https`: true when a reverse proxy or platform
       load balancer in front of this app (nginx, Caddy, a cloud
       provider's LB) terminates TLS and forwards plain HTTP internally,
       which is the realistic shape any real deployment of this build
       would take (see docs/scope-cuts.md's "no HTTPS/TLS in this build's
       own scope").

    Trusting a client-supplied X-Forwarded-Proto without also checking it
    came through a known proxy is a real spoofing concern for things like
    "what's the real client IP" (this app's login rate limiter
    deliberately does NOT trust forwarded-for headers for that reason).
    It is not a concern here: HSTS only ever tells a browser "prefer
    HTTPS for this origin in the future," so a spoofed header can, at
    worst, cause this response to include a header that a spec-compliant
    browser already ignores on a response it received over plain HTTP
    (RFC 6797 SS8.1). There's no path from "attacker forges this header"
    to a weakened security posture.

    Concretely: in this build's actual current state (bare `uvicorn`, no
    TLS anywhere in front of it, no reverse proxy configured) this branch
    never fires and the header is never sent -- which is correct, not a
    bug. The day a real deployment puts a TLS-terminating proxy in front
    (forwarding X-Forwarded-Proto, as nginx/Caddy do by default) or
    terminates TLS in-process, this activates with no further code
    change."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"

        is_secure = (
            request.url.scheme == "https"
            or request.headers.get("x-forwarded-proto", "").lower() == "https"
        )
        if is_secure:
            response.headers["Strict-Transport-Security"] = (
                f"max-age={settings.hsts_max_age_seconds}; includeSubDomains"
            )
        return response


app.add_middleware(SecurityHeadersMiddleware)

app.include_router(auth.router)
app.include_router(models.router)
app.include_router(workflow.router)
app.include_router(findings.router)
app.include_router(documents.router)
app.include_router(metrics.router)
app.include_router(regulatory.router)
app.include_router(notifications.router)
app.include_router(admin.router)
app.include_router(reports.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
