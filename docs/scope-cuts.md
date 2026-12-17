# Scope cuts

What this build deliberately does not do, and why, written up honestly
rather than discovered by surprise later. This is a weekend, solo build
against a much larger spec (see the build prompt PDF); every cut here is a
conscious tradeoff, not a gap nobody noticed. Cross-referenced from
`app/core/config.py`'s own docstring and from `docs/usability-notes.md`
and `docs/load-test-results.md`, which each go into more depth on their
own areas.

## Status update (December 2026, CS344 implementation stage)

Several cuts listed below have since been closed. Where an item below
disagrees with this list, this list is current:

- MFA: TOTP two-factor sign-in is implemented (SSO/SAML is still a cut).
- Containers and CI: Docker Compose runs db + backend + frontend; GitHub
  Actions runs the backend tests, frontend lint/tests/build and Docker builds.
- FR9 hash-chaining: implemented (`prev_hash`/`entry_hash`,
  `scripts/verify_audit_chain.py`).
- JWT secret: no longer has a default; the app refuses to start without
  `JWT_SECRET_KEY` (32+ characters) and `DATABASE_URL`.
- Frontend: rebuilt to the A02 design; model search, filters and sorting
  run as database queries; findings, reports, audit log, notifications and
  admin all have pages; Vitest + Playwright tests; axe-core audit with no
  violations; Recharts and Tailwind removed (bundle warning gone).
- Uploads: file-type allow-list and 10 MB limit (virus scanning is still a cut).

## Authentication & identity

- **No SSO/SAML/OIDC, no MFA.** Plain email+password only. `users.email`
  is kept as the single identity field specifically so an identity-provider
  field (e.g. `sso_subject`) could be added later without a schema
  rewrite, but nothing wires that up today.
- **No password reset or email verification flow.** An Admin creates every
  account (FR13); there's no self-service "forgot password."
  Password reset (which requires reliable email delivery, see FR12
  below) was cut together with real email/SMS notification delivery.
- **No account lockout policy.** The login rate limiter (Weeks 11-12,
  `app/core/rate_limit.py`) throttles brute-force attempts by IP; it does
  not lock an account after N failures. A deliberate choice: account
  lockout is itself a denial-of-service vector (anyone who knows a
  victim's email can lock them out), and the IP-based throttle was judged
  the better tradeoff for this build's scope.
- **JWT secret has no rotation story and no secrets-manager integration.**
  `Settings.jwt_secret_key` is a plain env var with an obviously-fake dev
  default (`"dev-only-secret-change-me"`); there's no startup check that
  refuses to run with that default in a non-dev environment, and no
  documented rotation procedure.

## Infrastructure & deployment

- **No containerization of the app itself.** `docker-compose.yml` runs
  Postgres only; there's no Dockerfile for the backend or frontend, no
  multi-stage build, no image published anywhere.
- **No CI/CD pipeline.** Tests run manually (`pytest`, `npm run build`)
  before each commit in this build, not automatically on push/PR. No
  coverage threshold is enforced or even measured.
- **No HTTPS/TLS in this build's own scope**, it's assumed to run behind
  something else (a reverse proxy, a platform's own TLS termination) in
  any real deployment. Consequently, `SecurityHeadersMiddleware`
  deliberately omits `Strict-Transport-Security`: shipping HSTS while the
  app itself only ever speaks plain HTTP would be a cargo-culted header
  with no real effect, or worse, a false signal that HTTPS is handled here
  when it isn't.
- **Single-process, single-worker dev server only** (`uvicorn app.main:app`,
  no `--workers`, no gunicorn/hypercorn front end). Two direct
  consequences, both already called out where they're implemented rather
  than only here: the login rate limiter (`app/core/rate_limit.py`) is a
  plain in-memory dict and does **not** coordinate across multiple worker
  processes, so a real multi-worker or horizontally-scaled deployment needs
  a shared store (Redis is the standard choice) or the throttle silently
  becomes N times more permissive than configured; and the load test
  (`docs/load-test-results.md`) measured this single-process configuration
  only.
- **No real load-testing infrastructure.** `backend/scripts/load_test.py`
  is a lightweight concurrent-request script against the local dev server,
  not k6/Locust/Gatling against a staging deployment. It caught one real
  N+1 query bug (see that doc), which is genuinely useful, but its numbers
  are not a production capacity plan; see the doc's own "what this is
  and isn't" section.
- **No structured logging, APM, or error tracking** (no Sentry-equivalent,
  no request tracing, no log aggregation). `uvicorn`'s default access log
  is the only operational visibility this build has.
- **No documented backup/disaster-recovery procedure** for the Postgres
  database.

## FR-specific simplifications

- **FR9 audit trail has no cryptographic hash-chaining**, despite
  `audit_log.prev_hash`/`entry_hash` columns existing in the schema as
  reserved-but-unused placeholders. Tamper-evidence today relies entirely
  on a DB-level `BEFORE UPDATE/DELETE/TRUNCATE` trigger
  (`app/db/append_only.sql`, empirically verified, see the Weeks 1-2 status
  section) rather than a verifiable hash chain a third party could
  independently check. This started as a plain `REVOKE UPDATE, DELETE`
  grant; that turned out to have two real gaps found later in testing --
  it never covered `TRUNCATE` at all (the app's own runtime role could
  wipe a table in one statement), and it broke deleting any row these
  tables reference via foreign key, since Postgres's internal FK-check row
  locks need `UPDATE` privilege. The trigger fixes both and, unlike the
  REVOKE, still fires even for a superuser's write -- disabling it takes an
  explicit `ALTER TABLE ... DISABLE TRIGGER`, not just an elevated role. A
  determined attacker with that level of access could still disable the
  trigger and rewrite history; nothing here is a substitute for a real
  hash chain, only a stronger baseline than before.
- **FR10 reports are functional but plain.** The audit-package PDF and
  portfolio-summary xlsx (ReportLab/openpyxl) have no embedded charts, no
  organization branding/logo, and no customizable template; they're
  fixed-layout documents, not a report-builder.
- **FR11 regulatory mapping is static, illustrative, and hand-seeded**
  (`scripts/seed_regulatory_mappings.py`), never a live feed from an
  actual regulatory body, and deliberately carrying no invented clause
  numbers. Changing it requires a code change and redeploy, not an admin
  UI, on purpose (see the README's own design-decision note on why there's
  no write endpoint for this resource).
- **Content-accuracy check on the regulatory mapping itself (Section 6's
  own warning).** Every seeded row was re-checked against what the
  backend actually enforces, not just what its label implies. One row —
  "Read-only Auditor role with access to evidence and validation
  history" — was false until this pass: `POST
  /api/models/{id}/documents` had no role check at all, so an
  auditor-only account (or any authenticated account) could write a new
  document version, not just read. Fixed by restricting that endpoint to
  `model_owner`/`validator`/`mrm_committee` (the roles that plausibly
  produce documentation), with a regression test
  (`test_auditor_cannot_upload_documents`) so it can't silently regress.
  The other nine rows were checked the same way and hold up: RBAC is
  enforced server-side on every other write endpoint, all five monitored
  metric types are genuinely ingested and alertable, and the workflow/
  findings/audit-log claims all match tested behavior. Metric-ingestion
  endpoints (`POST .../metrics/*`) still accept any authenticated caller
  with no role check — left as-is since that's a monitoring-pipeline
  integration point, not a Section 2 human role, so it isn't a claim any
  regulatory-mapping row makes.
- **FR12 notifications are in-app only.** No email, SMS, or Slack
  delivery; a user who isn't actively looking at the notifications bell
  dropdown has no way to be alerted.
- **FR6/FR7: only PSI gets a system-wide default drift threshold.**
  AUC/GINI/KS/BACKTEST alert only once MRM Committee sets a threshold
  manually. This one is per the spec's own instruction, not a cut made
  under time pressure, flagged here anyway since it's easy to mistake for
  an oversight.
- **FR3 tiering has no automated risk-scoring formula**, entirely a
  manual MRM Committee judgment call with a mandatory logged rationale.
  Also per the spec, not a shortcut.
- **No file-upload virus/malware scanning.** FR5's document changelog
  handles metadata and text content; nothing in this build scans an
  uploaded binary for malicious content before storage.
- **No multi-tenancy.** Single organization only; there's no
  organization/tenant boundary anywhere in the schema.
- **No internationalization.** UI text and generated reports are English
  only.

## NFR7/NFR8: compliance and uptime claims

The build prompt is explicit that these two must not be left as
unqualified "shall" requirements while the build also disclaims them
elsewhere — that self-contradiction is called out in the spec itself as
something to avoid. Stated plainly here instead:

- **NFR7 (GDPR/SOC2 compliance) is not implemented and not claimed.**
  Nothing in this build has been audited against either framework, and
  no such audit was in scope for a solo weekend academic build. Where
  data-handling choices happen to overlap with GDPR-adjacent practice
  (e.g. no unnecessary PII collection), that is incidental, not a
  compliance posture.
- **NFR8 (99.5% uptime) does not apply to this build and is not claimed.**
  There is no deployed, monitored instance this could be measured
  against — see "Single-process, single-worker dev server only" above.
  This NFR is treated as out of scope for an academic prototype rather
  than as a requirement that was attempted and missed.

## Frontend (see `docs/usability-notes.md` for the full walkthrough)

- **FR12 notifications, FR13 admin, FR10 report downloads, FR8 findings
  creation/status, and confirmation dialogs on irreversible workflow
  actions are now built:** a notification bell dropdown, an admin-only
  `/admin` page (role reassignment + default PSI threshold, guarded by a
  `RequireAdmin` route wrapper), download buttons for both reports, a
  findings form with status transitions, and a confirm dialog before
  Raise Challenge / Sign Off. These closed what had been the single
  biggest usability gap in this build (API-complete features nobody
  could reach from the app). Each is verified end-to-end against the
  real backend, not just built and assumed working.
- **FR5 documents and FR11 regulatory mappings now have a frontend.**
  The model detail page shows an append-only document changelog with
  upload and download (a `GET .../documents/{id}/download` endpoint was
  added at the same time — upload and list existed but nothing had ever
  served the uploaded bytes back, so the changelog was a dead end even
  via `/docs`); a new `/regulatory` page lists every mapping grouped by
  source standard, each row labeled "Illustrative". Neither has a write
  UI for regulatory mappings, which remains deliberate (see above).
  Documents also have no delete/replace UI, matching the backend
  (append-only by design, stated plainly on the page itself); regulatory
  mappings have no search/filter, left out since there are ~10 rows
  across 3 standards today and search over that is noise, not a gap —
  worth adding if the seeded set grows past roughly a screenful.
- **No model list search, filter, or "assigned to me" view.** Every role
  sees the identical flat list of every model.
- **No pagination UI**, despite the backend now paginating
  (Weeks 11-12 NFR hardening): `GET /api/models` caps at 100 rows by
  default and the frontend has no way to request page 2. Invisible at
  today's data volume, a real gap the moment a portfolio exceeds 100
  models.
- **No session-expiry warning or token refresh.** The JWT expires after 8
  hours; a user mid-note who hits an expired token is redirected to login
  and loses unsaved text in the workflow note field.
- **No automated frontend test suite.** No Vitest/React Testing
  Library/Playwright tests are committed; verification this weekend was
  manual (build + live-server screenshots), which is not a substitute for
  a real regression suite.
- **No accessibility audit.** Color/contrast wasn't run through a formal
  WCAG check; keyboard-only navigation and screen-reader support were not
  systematically verified.
- **Recharts pulled the frontend bundle past 500KB** (the build's own
  warning); no code-splitting was set up to address it. Not a
  functional problem at this scale, but a real first-load cost that would
  be worth addressing before a real deployment.

## What was not cut

Worth stating plainly, since a list of cuts can read as more damning than
it is: FR1 (auth/RBAC), FR4 (validation workflow state machine), FR9
(audit trail with real DB-level append-only enforcement, trigger-based —
see below), FR6/FR7 (metrics + drift alerting, correctness-proven against
hand-computed ground truth), and FR2/FR3/FR5/FR8/FR10/FR11/FR12/FR13 (all
now including their frontend surfaces) are all functionally complete per
the spec's own definition of each, backed by 81 passing tests against a
real (not mocked) Postgres instance. There is no longer an FR-level gap
that isn't a deliberate, documented cut above (search/filter, pagination
UI, session-expiry handling, and the rest of the "Frontend" section are
the honest remainder — real gaps, sized and named rather than glossed
over, not a sign the core platform is unfinished).
