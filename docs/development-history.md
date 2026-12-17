# ModelGuard development history

This is the original project README (weekly build log, design decisions and detailed setup notes), kept unchanged for reference. The current setup instructions are in the main README.md.


Web-based Model Risk Management (MRM) and model governance platform. See
`docs/ModelGuard - Build Prompt & Implementation Spec.pdf` for the full
build spec, tradeoffs, and scope decisions. Every design choice below
traces back to a specific section of that document.

## Status

### Weeks 1-2: Foundations (done, verified against a real Postgres instance)

- **Schema** (Section 5): all 10 tables, migrated via Alembic, indexed per
  the design (`docs/workflow-state-machine.md` covers the workflow-specific
  design decisions).
- **Auth + RBAC** (FR1): JWT auth, five roles, permission checks centralized
  as FastAPI dependencies (`app/api/deps.py`), never inline and never
  frontend-only.
- **FR4 validation workflow**: full state machine implemented as four
  discrete service functions (`app/services/workflow.py`), each with its own
  permission check, matching `docs/workflow-state-machine.md` exactly.
  Conflict-of-interest rule (a model's owner cannot validate it) is
  enforced and tested.
- **FR9 audit trail baseline**: every write path logs to `audit_log`
  (`app/services/audit.py`). DB-level append-only enforcement is live and
  was empirically verified: `UPDATE`/`DELETE` against `audit_log`,
  `workflow_transitions`, and `documents` fail with "permission denied" for
  the app's own DB role, while `INSERT`/`SELECT` still work.

### Weeks 3-5: Core CRUD + workflow (in progress)

- **FR8 findings tracker**: automatic findings from a raised challenge, plus
  manual findings (Validator/MRM Committee only), status transitions
  restricted to the finding's assignee or creator.
- **FR5 documents**: append-only changelog: each "edit" is a new row
  sharing a `document_group_id`, never an UPDATE of a prior version. Backed
  by the same DB-level append-only grant as `audit_log`.
- **Frontend scaffold** (React + TypeScript + Vite + Tailwind v4 +
  react-router): login, model list + registration, and a model detail page
  with workflow action buttons (submit to review / challenge / respond /
  sign off) wired to the real backend. This satisfies the spec's Week 5
  milestone: a working submission → review → challenge → sign-off path,
  even with a bare-bones UI. Client-side role checks are UI convenience
  only; every permission is re-enforced server-side regardless of what the
  UI shows.

### Weeks 6-8: Monitoring, alerting, audit trail (FR6/FR7 done, backend)

The spec's own highest-remaining-risk item (Section 9 risk #2): "it is easy
to write a plausible but wrong PSI/KS/AUC function". Addressed by building
and proving correctness before wiring anything to storage or alerting:

- **FR6 metrics** (`app/services/metrics.py`): PSI, KS (scorecard KS: the
  two-sample KS statistic between positive/negative class scores, not a
  goodness-of-fit test), AUC, Gini (= 2·AUC − 1, per the SRS's own
  definition), and a backtest metric (Brier score, a documented, deliberate
  choice since the SRS doesn't specify a backtesting methodology). Every
  function is unit-tested against an independently hand-computed answer
  (worked out on paper in each test's docstring, not just "does it run");
  see `tests/test_metrics.py`. Includes the failure modes Section 9 names by
  name: division-by-zero on sparse PSI bins, and requiring both classes
  present for AUC/KS.
- **FR7 drift alerting** (`app/services/drift.py`): a per-model, per-metric
  configurable threshold. PSI ships with a defensible default (0.2, a
  commonly-cited rule of thumb, explicitly labeled a placeholder; see
  `Settings.default_drift_psi_threshold`) so monitoring works without
  manual setup. AUC/KS/GINI/BACKTEST get no invented default: they only
  alert once MRM Committee sets one (mandatory rationale required, same
  discipline as FR3 tiering). Direction is metric-specific and explicit
  (PSI/Brier: higher is worse; AUC/KS/Gini: lower is worse). Getting this
  backwards silently would be exactly the kind of bug Section 9 warns
  about, so both directions are tested (`tests/test_metrics_api.py`
  proves a low AUC alerts and a high AUC on the same model doesn't).
- A threshold breach creates a `Notification` for the model's owner and
  assigned validator, and logs to `audit_log`.
- **46 pytest tests total** now (up from 18), against a real disposable
  Postgres DB created fresh each run.

Not built yet: the dashboard/chart rendering FR6 also calls for (data layer
is ready: `GET /api/models/{id}/metrics` returns the full time series).
See Section 8 of the spec for the intended phasing.

### Weeks 9-10: Reporting, regulatory mapping, notifications, admin (done, backend)

- **FR10 reporting** (`app/services/reports.py`): a per-model audit package
  PDF (ReportLab, with model details, full validation workflow history,
  findings, latest monitoring metrics, and audit trail) and a portfolio
  summary Excel (openpyxl) with one row per model (owner, validator, tier,
  status, open findings count, latest PSI, key dates). Both are
  round-trip-tested: `tests/test_reports.py` parses the generated PDF back
  with `pypdf` and the xlsx back with `openpyxl` and asserts the actual
  content is correct, not just that bytes came back with the right
  content-type. Every generated report carries a disclaimer that regulatory
  references are illustrative and unverified (see FR11).
- **FR11 regulatory mapping** (`app/services/`, `scripts/seed_regulatory_mappings.py`):
  a static, seeded, theme-level mapping of platform features/controls to
  general regulatory guidance themes (e.g. SR 11-7). Deliberately
  illustrative only (no fabricated clause numbers or citations) and
  read-only: there is no write endpoint at all (`POST` on the collection
  correctly returns 405, not a hidden write path). `is_illustrative=True` is
  asserted on every row returned by the API and tested.
- **FR12 notifications** (`app/services/notifications.py`): in-app
  notifications on workflow transitions and drift-threshold breaches. A
  recipient table (`_RECIPIENTS_FOR_TRANSITION`) makes explicit who is
  notified for each transition (e.g. submit-to-review notifies the owner,
  not the validator who triggered it); the actor is always excluded from
  their own notification. Users can only list/mark-read their own
  notifications (verified: attempting to mark another user's notification
  read returns 404, not 403, to avoid confirming the notification's
  existence).
- **FR13 admin panel** (`app/api/routes/admin.py`): admin-only user listing
  and role reassignment, plus a single system setting: the default PSI
  drift threshold that FR7 falls back to when no per-model threshold is
  configured. This is the one system setting explicitly called for by the
  spec, not a general settings framework. The threshold change was verified
  to actually change alerting behavior end-to-end (raising the default to
  2.0 and confirming a PSI value that would normally breach 0.2 no longer
  fires a notification), not just that a row was written to the DB.
- **58 pytest tests total** now (up from 46), zero regressions.

### FR6/FR7 monitoring dashboard (done, frontend)

- **Monitoring section on the model detail page** (`MonitoringDashboard`,
  `MetricChart`): one Recharts line chart per metric type with data
  (PSI/KS/AUC/GINI/BACKTEST): a threshold reference line, breach-colored
  end points, and a stat tile with delta-vs-prior colored by whether that
  direction is actually good for that metric (mirrors `drift.py`'s
  `_HIGHER_IS_WORSE` table by explicit comment, not by coincidence). Built
  following the project's dataviz skill: single-series charts get no
  legend box, but the threshold line is a second "series" so each chart
  has a compact inline key.
- **Closed a real RBAC gap found while building this**: FR13 locked the
  default PSI threshold behind admin-only access, which is correct for the
  raw setting but left a Model Owner/Validator with no way to know what
  threshold line their own chart should draw. Added
  `GET /api/models/{id}/drift-thresholds/effective` (non-admin,
  `app/services/drift.py`'s `resolve_effective_threshold`): exposes the
  *resolved* per-metric value, never the raw admin setting. Documented as
  a scope decision made without stopping to ask, since a dashboard that
  silently omits the threshold line for non-admins defeats FR7's purpose
  for exactly the people it's for.
- **64 pytest tests total** at this point (up from 58).

### Weeks 11-12: NFR hardening, load/usability testing, scope-cut docs (done)

- **Pagination** (`app/api/pagination.py`) on every list endpoint that can
  grow unbounded (models, admin users, notifications, a model's metric
  history): 1-500 rows, default 100. The metrics endpoint is
  deliberately not oldest-first: it returns the most recent `limit` points
  (in chronological order) by default, since that's what a monitoring
  chart actually needs.
- **Login rate limiting** (`app/core/rate_limit.py`): fixed-window,
  in-memory, keyed by client IP, 20 attempts/60s by default. Documented as
  single-process only: a multi-worker deployment needs a shared store
  (Redis) instead. See `docs/scope-cuts.md`.
- **CORS allowlist + security headers** (`app/main.py`): explicit origin
  allowlist instead of `*`, plus `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`. No HSTS: meaningless until the
  deployment is actually served over HTTPS, which is out of scope here.
- **Unbounded-payload cap** on metric ingestion arrays
  (`app/schemas/metric.py`'s `_MAX_METRIC_ARRAY_LENGTH`), found while
  reviewing what the rate limiter does and doesn't cover (it doesn't cover
  authenticated endpoints like metric ingestion).
- **Load test** (`backend/scripts/load_test.py`,
  `docs/load-test-results.md`): caught and fixed a bug in the load-test
  script itself (a fresh TCP connection per request was inflating
  measured latency ~8.5x) before trusting its numbers, then found and
  fixed a real N+1 query in the new effective-threshold endpoint (5
  queries collapsed to 1 via `resolve_effective_thresholds_bulk`).
  Numbers, methodology, and explicit limitations (single dev machine, not
  a production capacity plan) are documented rather than oversold.
- **Usability walkthrough** (`docs/usability-notes.md`): an honest
  heuristic walkthrough of the actual running app (no real users were
  available this weekend), which found and fixed two real bugs: a failed
  login silently reloading the page instead of showing an error (a global
  401-redirect interceptor firing on the login request's own 401), and
  the header wrapping illegibly on a phone-width screen. It also produced
  a list of real, unfixed gaps (no frontend UI for notifications/admin/reports,
  no model list filtering, and a newly-introduced interaction between this
  weekend's pagination and the model list's lack of any pagination UI).
- **Scope cuts** (`docs/scope-cuts.md`): the full honest list: no
  SSO/MFA, no CI/CD, no containerization of the app itself, no
  cryptographic audit-log hash-chaining (columns reserved, unused), no
  accessibility audit, no automated frontend tests, and more, sized and
  named rather than glossed over.
- **78 pytest tests total** now (up from 64), zero regressions across the
  entire hardening pass.

### Frontend redesign: "vaulted ledger" theme (done)

Replaces the earlier navy/blue "Financial Stability" palette entirely, per a
mockup (`ModelGuard Redesign Standalone.html`, a self-extracting exported
HTML file) supplied at the project root. Reproduced pixel-for-pixel
rather than reinterpreted: colors, fonts, spacing, and the corner-bracket
card framing were extracted from the mockup's own rendered/computed styles
(decoded its embedded manifest for the exact background texture asset and
the `Lora` font weights) rather than eyeballed from a screenshot.

- **Palette**: near-black void (`#291100`) base, cream text (`#ECF5E2`),
  mustard-gold accent (`#D4C04D`): a deliberate departure from generic
  corporate navy/blue toward something that reads as an old ledger or vault.
  `Lora` (serif, weights 500/600, via `@fontsource/lora`) for display
  headings; the existing system-sans stack stays for body text.
- **`GlassCard`** (`frontend/src/components/GlassCard.tsx`, new): the
  frosted, corner-bracketed panel used for every card app-wide (model list,
  detail sections, login, monitoring tiles), one shared component instead
  of repeating the backdrop-blur/border/corner-mark styles at each call
  site.
- **Status colors stay semantic, not brand-recolored**: `StatusBadge` and
  the monitoring breach/threshold colors keep their own meaning (tan for
  under-review, gold for signed-off, solid red for a breach/challenge
  alert), exactly the discipline `docs/scope-cuts.md`'s original palette
  note called for, just with a different accent color underneath.
- A background texture layer (a darkened/blurred finance-chart photo,
  `frontend/src/assets/finance-texture.jpg`, extracted from the mockup's
  embedded asset bundle) sits behind every page via `position: fixed`
  layers in `Layout.tsx`/`LoginPage.tsx`. It was confirmed to follow scroll
  correctly in the live app; a flat-color artifact appeared only in a
  stitched full-page *screenshot* (a known Chromium fixed-position capture
  quirk), not in actual browser use.
- `npm run build` clean throughout; no backend changes.

## Stack

- **Backend:** Python 3.11, FastAPI, SQLAlchemy 2.0, PostgreSQL 16, Alembic.
- **Auth:** JWT (python-jose) + bcrypt (passlib), centralized RBAC via
  FastAPI dependencies.
- **Frontend:** React + TypeScript + Vite + Tailwind v4 + react-router.
  Recharts for the FR6/FR7 monitoring dashboard.
- **Reporting:** ReportLab (PDF) + openpyxl (Excel), round-trip-tested with
  `pypdf`/`openpyxl` readback (`app/services/reports.py`).
- **Metrics:** numpy/scipy/scikit-learn for PSI/KS/AUC/Gini/backtest,
  unit-tested against hand-computed ground truth (`app/services/metrics.py`).

## Further reading

- `docs/workflow-state-machine.md`: FR4 design, read before touching workflow code.
- `docs/scope-cuts.md`: everything this build deliberately does not do, and why.
- `docs/load-test-results.md`: load test methodology, results, and a bug the test itself had.
- `docs/usability-notes.md`: heuristic walkthrough findings, including two real bugs found and fixed.

## Local setup

### Option A: everything, with Docker

`docker-compose.yml` now runs the whole app, not just Postgres (see
`docs/scope-cuts.md`'s "Infrastructure & deployment" section for what this
does and doesn't cover -- e.g. still no CI/CD pipeline running it
automatically):

```bash
docker compose up --build
```

This builds and starts Postgres, the backend (migrations, append-only
enforcement, and a bootstrap admin all applied automatically on every
start -- see `backend/docker-entrypoint.sh`), and the frontend (built and
served by nginx, which also reverse-proxies `/api` to the backend
container so the browser only ever talks to one origin). Once it's up:

- Frontend: http://localhost:8080
- Backend API / interactive docs: http://localhost:8000/docs
- Postgres (for a local `psql`/GUI client): `localhost:5433`
- Bootstrap admin: `admin@modelguard.example` / the password set in SEED_ADMIN_PASSWORD

Steps 1-4 below are the non-Docker path -- useful for actively developing
the backend or frontend with hot reload, which the Docker path above
doesn't give you (rebuilding the image on every change would be slow).

### 1. Database

You need PostgreSQL 16 running locally, OR use `docker compose up -d db`
(the `db` service alone, without building/starting the app containers) if
you have Docker but want the non-Docker development flow below:

```bash
docker compose up -d db
```

If you don't have Docker, install Postgres locally and create the dev role/db:

```sql
CREATE ROLE modelguard WITH LOGIN PASSWORD 'choose-a-password' CREATEDB;
CREATE DATABASE modelguard OWNER modelguard;
```

### 2. Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
python -m scripts.seed_admin    # admin@modelguard.example, password from SEED_ADMIN_PASSWORD
```

**Important: run this once, after migrations, every time you rebuild the
database from scratch:**

```bash
psql -h localhost -U modelguard -d modelguard -f app/db/append_only.sql
```

This is FR9's DB-level immutability enforcement (see the file itself for
why it matters and how it was verified). Skipping it means `audit_log` and
`workflow_transitions` are writable/deletable by the app, which silently
defeats the audit-trail requirement.

### 3. Run the API

```bash
uvicorn app.main:app --reload
```

Visit `http://127.0.0.1:8000/docs` for interactive API docs (FastAPI's
auto-generated Swagger UI).

### 4. Run the automated test suite

```bash
pytest
```

This creates a throwaway `modelguard_test` database, migrates it fresh, and
applies the same append-only grants as production, then runs 78 tests
covering RBAC, the conflict-of-interest rule, the full workflow state
machine, findings, documents, the append-only DB enforcement itself, every
metric function against hand-computed ground truth, drift-alert direction
correctness (a low AUC alerts, a high AUC doesn't; PSI breaches alert, PSI
within threshold doesn't), generated report content (PDF/xlsx parsed back
and checked, not just bytes-and-content-type), notification recipient
correctness, admin RBAC + the default-threshold setting's actual effect on
alerting, the non-admin effective-threshold endpoint, and the Weeks 11-12
hardening (pagination page-stability, an actual 429 from the login rate
limiter and its recovery after the window, CORS allow/deny, security
headers, and the metric-array size cap). Run this after any change to
`app/api/deps.py`, `app/services/workflow.py`, `app/services/metrics.py`,
`app/services/drift.py`, `app/services/reports.py`,
`app/services/notifications.py`, `app/api/pagination.py`,
`app/core/rate_limit.py`, or the schema. (`scripts/smoke_test.py` still
exists as a quick manual check against a live running server, and
`scripts/load_test.py` for a lightweight concurrent load check; see
`docs/load-test-results.md`.)

### 5. Frontend

```bash
cd frontend
npm install
npm run dev
```

Visit `http://127.0.0.1:5173`. The dev server proxies `/api` to the backend
at `127.0.0.1:8000` (see `vite.config.ts`), so run the backend first. Log in
with the seeded admin, or create Model Owner/Validator/MRM Committee users
via `/docs` (Swagger UI) or the admin API to exercise the actual workflow.

## Repo layout

```
backend/
  app/
    core/       # config, JWT/password hashing
    db/         # SQLAlchemy session, Base, append-only enforcement SQL
    models/     # SQLAlchemy models (one file per entity, Section 5 schema)
    schemas/    # Pydantic request/response models
    api/
      deps.py   # RBAC dependencies: the single source of truth for permissions
      routes/   # FastAPI routers
    services/   # business logic: workflow state machine, audit logging
  alembic/      # migrations
  scripts/      # seed_admin.py, seed_regulatory_mappings.py, smoke_test.py, load_test.py
docs/
  workflow-state-machine.md   # FR4 design, read before touching workflow code
  scope-cuts.md               # everything deliberately not built, and why
  load-test-results.md        # load test methodology, results, limitations
  usability-notes.md          # heuristic walkthrough findings
```

## Design decisions worth knowing before you extend this

Everything here is explained in depth in the build spec PDF, but the short
version, so you don't accidentally undo a deliberate choice:

- `models.status` must only be written by `app/services/workflow.py`'s four
  transition functions. Do not add a generic `PATCH /models/{id}` that sets
  `status` directly.
- `workflow_transitions` and `audit_log` are intentionally separate tables
  (Section 5); don't merge them.
- Tiering (FR3) is a manual MRM Committee judgment call with a mandatory
  logged rationale, not an auto-computed score. Don't add a scoring
  formula without discussing it first (Section 3/10 explains why).
- Regulatory mappings (FR11) must stay labeled illustrative/unverified. Do
  not add specific clause numbers unless someone has actually read and
  confirmed the source regulatory text.
- `app/services/drift.py`'s `_HIGHER_IS_WORSE` map encodes which direction
  is bad per metric type (PSI/Brier: higher; AUC/KS/Gini: lower). If you add
  a new metric type, you must add it here explicitly: there's no sane
  default, and guessing wrong is a silent bug, not a crash.
- Only PSI gets an auto-applied default drift threshold
  (`Settings.default_drift_psi_threshold`). Don't add default thresholds for
  other metrics without a real basis: the spec is explicit that a
  confidently-wrong number is worse than no alert at all here.
- Metric computation functions (`app/services/metrics.py`) must never be
  edited without also updating their hand-computed test case in
  `tests/test_metrics.py`; that test is what makes a function trustworthy,
  not the fact that it runs.
- `app/services/notifications.py`'s `_RECIPIENTS_FOR_TRANSITION` map is the
  single source of truth for who gets notified on a workflow transition.
  The actor is always excluded. If you add a new transition, add its
  recipients here explicitly; don't assume "notify everyone" or "notify
  the owner" as a default.
- Regulatory mappings (FR11) have no write endpoint on purpose: they are
  only ever changed via `scripts/seed_regulatory_mappings.py`, reviewed like
  any other code change. Don't add a `POST`/`PUT` route for this resource
  without discussing it first; letting arbitrary users edit "regulatory"
  content is exactly the kind of thing that undermines the illustrative
  disclaimer's credibility.
- `app/services/drift.py`'s `resolve_effective_threshold` /
  `resolve_effective_thresholds_bulk` are the single source of truth for
  "what threshold applies right now," used by both the alerting path
  (`check_and_alert`) and the read-only dashboard endpoint. Never
  reimplement this resolution order a second time anywhere: two copies
  drifting apart is exactly the class of bug this project exists to avoid.
  Use the `_bulk` variant when resolving more than one metric type at once
  (it's one query instead of N); use the single variant only when you
  already have one specific metric type in hand.
- `app/api/pagination.py`'s `Pagination`/`pagination_params` is the shared
  dependency for every list endpoint. Don't hand-roll `limit`/`offset`
  query params on a new endpoint; reuse it, so every list endpoint
  validates and caps the same way.
- The metrics list endpoint's pagination orders descending internally and
  reverses before returning (see the route's own docstring); this is
  deliberate, not a bug to "simplify" back to a plain ascending scan. A
  monitoring chart's default page must be the most recent window, not the
  oldest.
- `app/core/rate_limit.py`'s limiter is in-memory and per-process by
  design for this build's scope (see `docs/scope-cuts.md`); don't assume
  it enforces a global limit if the app is ever run with multiple workers
  without also adding a shared backing store.
- Metric-ingestion request schemas (`app/schemas/metric.py`) must keep a
  `max_length` on every array field. These endpoints require a valid JWT
  so they aren't covered by the login rate limiter; the size cap is what
  stands between them and an arbitrarily large single-request payload.
</content>
</invoke>
