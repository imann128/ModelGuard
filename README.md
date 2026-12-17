# ModelGuard

ModelGuard is a web-based **Model Risk Management (MRM)** platform for banks, fintechs and quant teams. It replaces spreadsheets and email threads with one system of record: a model inventory with risk tiering, a validation workflow (Submitted, Under review, Challenge, Signed off), drift monitoring (PSI, KS, AUC, Gini, backtest), a findings tracker, an append-only audit trail and audit-ready reports.

CS344 Web Engineering group project, BSDS-2A, NUST SEECS: Iman Naeem (525378), Laiba Nasir (510419), Ailya Zainab (523506).

## Features

**Public website** (no sign-in): Home, Platform, About, Contact. The Contact page's *Request a demo* form is stored in the database and shown to Admins.

**Signed-in application** (five roles: Model Owner, Validator, MRM Committee, Auditor, Admin):

| Page | What it does | Dynamic, database-backed |
|---|---|---|
| Dashboard | Portfolio counts, role-specific task list, drift alerts, findings due, tier chart | Reads models, findings, audit log |
| Models | Inventory with search, status and tier filters and sorting; register a model | `GET /api/models?q=&status=&tier=&sort=` runs as SQL; `POST /api/models` |
| Model detail | Workflow actions, tier assignment, monitoring chart with thresholds, findings, documents, audit trail | Workflow state machine, document uploads, metrics |
| Findings | Portfolio-wide findings tracker with filters; record and update findings | `GET/POST/PATCH` on findings |
| Reports | Per-model PDF audit package and portfolio Excel export (both logged) | Generated from stored records |
| Audit log | Append-only, hash-chained history with search and filters | `GET /api/audit-log` |
| Regulatory reference | Read-only, illustrative control-to-guidance mapping | Seeded table |
| Admin | Add users, grant and revoke roles, default PSI threshold, demo requests | Admin-only CRUD |
| Security | Turn on two-factor authentication (TOTP) | MFA enrol/confirm/disable |

## Technology stack

| Layer | Technology | Why |
|---|---|---|
| Front end | React 19, TypeScript, Vite 8, React Router 7, axios | Component-based SPA with typed API calls |
| Styling | One external stylesheet, `frontend/src/styles/modelguard.css` (A02 design system: Ivory, Night Bordeaux, Cool Horizon; Lora, Inter, IBM Plex Mono, self-hosted) | Matches the approved design; inline style only for chart bar widths |
| Back end | Python 3.11, FastAPI, Pydantic v2, Uvicorn | Typed request validation and automatic API docs at `/docs` |
| Database | PostgreSQL 16, SQLAlchemy 2, Alembic migrations | Relational schema with triggers for the append-only audit log |
| Auth | JWT (PyJWT), bcrypt (passlib), TOTP MFA (pyotp, qrcode) | Stateless sessions, hashed passwords, optional second factor |
| Reports and metrics | ReportLab (PDF), openpyxl (Excel), numpy, scipy, scikit-learn | PSI/KS/AUC/Gini tested against hand-computed answers |
| Testing | pytest, Vitest, React Testing Library, Playwright, axe-core, Lighthouse | Backend, frontend unit, end-to-end, accessibility, performance |
| Delivery | Docker Compose, nginx, GitHub Actions CI, Render blueprint | One-command local run, automated tests on every push |

All libraries are open source and listed in `backend/requirements.txt` and `frontend/package.json`. Fonts: Lora, Inter and IBM Plex Mono (SIL Open Font License). Hero and sign-in photos are the stock images used in the A02 prototype.

## Quick start with Docker (recommended)

Needs Docker Desktop.

```bash
cp .env.example .env          # then edit .env: set POSTGRES_PASSWORD, JWT_SECRET_KEY,
                              # and optionally SEED_ADMIN_PASSWORD / SEED_DEMO_PASSWORD
docker compose up --build
```

- App: http://localhost:8080
- API docs (Swagger): http://localhost:8000/docs

On start the backend runs the migrations, applies the append-only triggers, seeds the regulatory table and the admin account, and, if `SEED_DEMO_PASSWORD` is set, a demo team and sample portfolio.

## Local development setup (without Docker)

Needs Python 3.11+, Node 22+ and PostgreSQL 16.

**1. Database**

```sql
CREATE ROLE modelguard WITH LOGIN PASSWORD 'choose-a-password' CREATEDB;
CREATE DATABASE modelguard OWNER modelguard;
```

(or `docker compose up -d db`, which listens on host port 5433).

**2. Backend**

```bash
cd backend
cp .env.example .env            # set DATABASE_URL, JWT_SECRET_KEY, SEED_* passwords
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
python -m scripts.apply_append_only
python -m scripts.seed_admin
python -m scripts.seed_regulatory_mappings
python -m scripts.seed_demo_team   # optional demo accounts and models
uvicorn app.main:app --reload
```

**3. Frontend** (second terminal)

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The dev server proxies `/api` to the backend on port 8000.

### Demo accounts (after `seed_demo_team`)

| Email | Role | Password |
|---|---|---|
| admin@modelguard.example | Admin | `SEED_ADMIN_PASSWORD` |
| owner@modelguard.example | Model Owner | `SEED_DEMO_PASSWORD` |
| validator@modelguard.example | Validator | `SEED_DEMO_PASSWORD` |
| committee@modelguard.example | MRM Committee | `SEED_DEMO_PASSWORD` |
| auditor@modelguard.example | Auditor | `SEED_DEMO_PASSWORD` |

No password is stored in the repository: they come from your `.env`.

## Database scripts and sample data

- Schema: `backend/alembic/versions/` (run with `alembic upgrade head`)
- Append-only triggers: `backend/app/db/append_only.sql` (run with `python -m scripts.apply_append_only`)
- Sample data: `backend/scripts/seed_admin.py`, `seed_demo_team.py`, `seed_regulatory_mappings.py`, `seed_demo_data.py`
- Audit chain check: `python -m scripts.verify_audit_chain`

## Running the tests

```bash
cd backend && pytest           # 129 tests, uses a throwaway modelguard_test database
cd frontend && npm test        # 15 component tests
cd frontend && npm run lint && npm run build
```

End-to-end, accessibility and Lighthouse results are in `docs/web-engineering/`.

## Deployment

`render.yaml` is a Render Blueprint: in Render choose *New, Blueprint*, select this repository, and it creates the database, the API (Docker) and the static frontend. Set `CORS_ALLOWED_ORIGINS` on the API to the frontend's URL, and the two `SEED_*` passwords if you want the demo accounts. Any host that runs Docker works the same way with `docker compose`.

## Project structure

```
backend/
  app/
    api/routes/   FastAPI routers (auth, models, workflow, findings, documents,
                  metrics, reports, audit, users, contact, notifications, admin, regulatory)
    api/deps.py   authentication and role checks used by every route
    core/         settings, password hashing/JWT, MFA, rate limiting, file storage
    db/           session, base, append_only.sql
    models/       SQLAlchemy tables
    schemas/      Pydantic request/response models (server-side validation)
    services/     workflow state machine, metrics, drift alerts, audit log, reports
  alembic/        migrations
  scripts/        seeding, audit-chain verification, smoke and load tests
  tests/          pytest suite
frontend/
  src/
    api/client.ts      axios instance, types, error messages
    auth/              session context and route guards
    components/        layouts, dialogs, chart, badges, notifications
    pages/             app pages; pages/public/ for the public site
    styles/modelguard.css   the one stylesheet
docs/
  web-engineering/   architecture, HTTP examples, security, testing, performance,
                     requirements mapping, design changes, report draft
  development-history.md   original build log and design notes
A02/                 design stage deliverables (wireframes, prototype, report)
```

## Documentation

- `docs/web-engineering/README.md`: rubric checklist and index
- `docs/workflow-state-machine.md`: the validation workflow rules
- `docs/scope-cuts.md`: what is deliberately not built, and why
- `docs/development-history.md`: the original week-by-week build log

## Academic integrity note

AI assistance (Claude) was used for parts of design, implementation and testing, as allowed by the course guidelines for learning and debugging. Every team member must be able to explain the code they present.
