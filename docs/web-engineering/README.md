# CS344 rubric checklist

Where each rubric item is met, and what the team still has to do. Status: **Done**, **Team** (needs a person, cannot be done in code), **Before demo**.

## Implementation rubric (30)

| Rubric item | Status | Evidence |
|---|---|---|
| A. Project recap and changes (1) | Done | [design-changes.md](design-changes.md), report draft section 1 |
| A. SRS mapping, justification, future work (2) | Done | [requirements-traceability.md](requirements-traceability.md) |
| B. Fidelity to design (2) | Done | A02 stylesheet ported to `frontend/src/styles/modelguard.css`; deviations explained in design-changes.md |
| B. 4+ pages including Home, no broken links (2) | Done | 15 routes; E2E T1; 404 page for unknown URLs |
| B. Responsive (2) | Done | 42 automated overflow checks at 1440/768/390 px; `screenshots/` |
| B. Semantic HTML, external CSS, consistent nav (2) | Done | One stylesheet, shared `PublicLayout` / `AppLayout` |
| B. Accessibility (1) | Done | axe-core 0 violations; Lighthouse accessibility 100 |
| C. Two+ server-side features end to end (4) | Done | Workflow, CRUD (create, read, edit), search/filter/sort, contact form, admin; E2E T1 to T36 |
| C. Database integration (3) | Done | [database-schema.svg](database-schema.svg), Alembic migrations, seed scripts |
| C. Server-side validation and errors (2) | Done | Pydantic schemas, 4xx with reasons; [testing.md](testing.md) |
| C. Back-end code quality, no secrets (1) | Done | No secrets in code; `.env.example` files; secrets from environment |
| D. Commits from every member (1) | **Team** | Each member must commit their own part (see below) |
| D. Branches / pull requests (1) | **Team** | Use the branch plan below and merge through PRs with a review |
| D. Contribution table (1) | **Team** | Report draft section 6; must match commit history |
| E. Report (5) | **Team** (sections 5 and 6 only) | `report/ModelGuard_Implementation_Report.pdf` (5 pages, all 7 sections); fill in sections 5 and 6 in `report/report.html` and regenerate |

## Final presentation rubric (30)

| Rubric item | Status | Evidence |
|---|---|---|
| A. Public deployment (4) | **Before demo** | `render.yaml` blueprint ready; someone must deploy it from their Render account. Docker Compose is the fallback |
| B. Architecture diagram (2) | Done | [architecture.svg](architecture.svg), [architecture.md](architecture.md) |
| B. HTTP methods, status codes, 3+ real examples (2) | Done | [http-examples.md](http-examples.md) |
| B. Request lifecycle (2) | Done | architecture.md, last section |
| C. 3+ security measures (3) and threats (2) | Done | [security.md](security.md) (11 measures) |
| D. Lighthouse audit (2) and 2+ improvements with before/after (2) | Done | [performance-accessibility.md](performance-accessibility.md), `lighthouse/` |
| E. Test table (3) and bugs fixed (2) | Done | [testing.md](testing.md) |
| F. Live demo, timing, individual Q&A (6) | **Team** | Rehearse; every member must explain the parts they present |

## Branch and commit plan (so the history shows everyone's work)

`main` holds the first 4 commits. The rest of the work is split into five branches, merged by pull request in this order so each branch's imports already exist on `main`. Each PR is approved by the named reviewer and merged with **Create a merge commit** (not squash, which would hide the individual authors). Each person commits only work they can explain in the Q&A.

| # | Branch | Commits by | Reviewer |
|---|---|---|---|
| 1 | `feature/backend-core-security` | Iman | Laiba |
| 2 | `feature/contact-and-model-edit` | Laiba | Iman |
| 3 | `feature/metrics-reports-api` | Ailya | Iman |
| 4 | `feature/frontend` | Laiba, then Iman, then Ailya | Iman |
| 5 | `feature/testing-and-docs` | Ailya | Laiba |

Why this order: `documents.py` and `metrics.py` import `ensure_can_write_model` from `deps.py` (branch 1); `main.py` registers the contact router, so it ships with branch 2; the front end's `App.tsx` imports pages from all three members, so the front end is one branch with three commits. The updated tests come last, so CI on PRs 1 to 4 may show test failures that PR 5 clears.

The exact `git add` paths for each branch are in `git-steps.md`, one folder above the repository. Section 5 of the report shows the same split.
