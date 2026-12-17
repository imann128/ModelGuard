# Testing

Three layers of tests, all run on every push by GitHub Actions (`.github/workflows/ci.yml`):

- **Backend:** 129 pytest tests against a real, throwaway PostgreSQL database migrated with the real Alembic migrations (`cd backend && pytest`).
- **Frontend unit:** 15 Vitest + React Testing Library tests (`cd frontend && npm test`).
- **End to end:** 36 browser tests with Playwright against the running app (backend + production build + freshly seeded database), covering every implemented SRS requirement (`frontend/e2e/flows.mjs`). Last run: 36 of 36 passed (16 December 2026).

## Test table (every implemented SRS requirement)

| ID | Requirement | Test steps | Expected result | Actual result | Pass/Fail |
|---|---|---|---|---|---|
| T1 | Public site: 4+ pages, working navigation | Open Home; click Platform, About, Contact, Home in the top nav | Each link opens the right page | Each URL loaded, active link underlined | Pass |
| T2 | Contact form validation | Press *Send request* with empty fields | Field errors; nothing sent | "Please enter your name." and consent errors shown | Pass |
| T3 | Contact form stored in database | Fill every field, tick consent, send | 201 from API; thank-you message | "Thanks, Ayesha." shown; row in `contact_requests` | Pass |
| T4 | FR1 Wrong password rejected | Sign in with a wrong password | Inline error, no session | "Invalid email or password." | Pass |
| T5 | FR1 App pages need a session | Signed out, open `/findings` | Redirect to sign in | Redirected to `/login` | Pass |
| T6 | FR2 Registration validation | As Owner, submit an empty *Register model* form | Field errors, no request | "Model name needs at least 3 characters." | Pass |
| T7 | FR2 Register a model | Fill name, purpose, methodology; submit | 201; model page opens in *Submitted* | Model page opened | Pass |
| T8 | FR1/FR4 Conflict of interest | As the same Owner, look at *Start review* | Disabled with a reason | "You own this model, so you cannot validate it." | Pass |
| T9 | FR2 Search in the database | As Validator, type "Liquidity" in the inventory search | `GET /api/models?q=Liquidity`; model listed | Request sent with `q`; model shown | Pass |
| T10 | FR4 Start review | *Start review*, confirm | Status *Under review* | As expected | Pass |
| T11 | FR4 Challenge needs a reason | *Raise challenge* empty, then with a reason | Error, then status *Challenge* | "This field is required for this action."; then *Challenge* | Pass |
| T12 | FR8 Challenge creates a finding; owner responds | As Owner, Findings tab, *Respond to challenge* | Finding listed; back to *Under review* | As expected | Pass |
| T13 | FR3 Tier with rationale | As MRM Committee, *Assign tier* = Tier 2 with rationale | Tier badge shows Tier 2 | As expected | Pass |
| T14 | FR4 Sign-off | *Sign off*, confirm | Status *Signed off* | As expected | Pass |
| T15 | FR9 Audit trail | Open *Audit trail* tab | Registration, every transition and tier change listed | All present | Pass |
| T16 | FR10 PDF audit package, logged | *Audit package (PDF)*; open Reports | PDF downloads; listed in Recent exports | `.pdf` downloaded; "Export audit package" listed | Pass |
| T17 | FR8 Findings filter in the database | Findings page, status = In remediation | `status=in_remediation` query; matching rows | As expected | Pass |
| T18 | FR9 Audit log filter | Audit log page, action type = Workflow | `category=workflow` query; workflow rows only | As expected | Pass |
| T19 | FR1 Auditor is read-only | As Auditor, open Models, then `/admin` | Register disabled; admin redirects away | As expected | Pass |
| T20 | FR13 Admin reads demo requests | As Admin, open Admin, *Mark handled* | Request from T3 listed; state changes | "Handled" shown | Pass |
| T21 | FR13 Role management | Toggle the Validator role on a user twice | Granted, then revoked, each saved | Toasts "granted" then "revoked" | Pass |
| T22 | FR2 Edit a model | As Owner, *Edit details*, clear Methodology, save; then enter a new value | Error first; then saved and audited with old and new value | "Methodology is required."; then new value shown; audit shows "changed methodology" | Pass |
| T23 | FR5 Document versions | Upload `payload.exe`; upload `model_card.md` with a note; download it | `.exe` refused; `.md` listed with note; download has the original name | "File type not allowed"; listed; `model_card.md` downloaded | Pass |
| T24 | FR12 In-app notification | As Owner after the challenge, open the bell, click the notification | Unread count above 0; opens the model | As expected | Pass |
| T25 | FR6 Monitoring over time | Open Card Fraud Detector; switch PSI, AUC, KS | Chart per metric; empty message when no data | "PSI over 9 readings", "AUC over 9 readings", "No KS values recorded" | Pass |
| T26 | FR7 Drift alert | PSI selected; check inventory and dashboard | Alert banner; red PSI in inventory; listed under Drift alerts | All three shown | Pass |
| T27 | FR7 Model-specific threshold | As MRM Committee, set PSI threshold empty, then 0.35 with rationale | Error, then "Alert above 0.35 (model setting)" and alert cleared | As expected | Pass |
| T28 | FR10 Excel export | Reports, *Export XLSX* | A valid `.xlsx` downloads | File starts with the ZIP signature `PK` | Pass |
| T29 | FR11 Regulatory library | Open Regulatory reference; click a guidance filter | 10 mappings; filter shows a subset | As expected | Pass |
| T30 | FR13 Admin adds a user | Password "short", then a valid one, role Auditor | Error, then user listed | "Use at least 8 characters."; then listed | Pass |
| T31 | FR13 System setting | Default PSI threshold 5, then 0.2 | Error, then saved | "Enter a value above 0 and at most 2."; then saved | Pass |
| T32 | FR1/NFR5 Turn on two-factor | New user, Security page, scan secret, enter code | Recovery codes shown; MFA on | As expected | Pass |
| T33 | FR1/NFR5 Two-factor sign-in | Sign out; sign in; wrong code; right code | Code step appears; wrong code refused; right code reaches Dashboard | As expected | Pass |
| T34 | Responsive navigation | 390 px wide: open Menu, go to About | Menu expands, label changes to Close; no sideways scroll | As expected | Pass |
| T35 | Keyboard navigation | Tab once; open Register dialog with Enter; press Escape | First stop is the skip link; focus moves into the dialog; Escape closes it and focus returns | As expected | Pass |
| T36 | No broken links | Follow every internal link from every public and app page | No 404 page, no console errors | 17 pages crawled, none broken | Pass |

Responsive and accessibility sweep (`frontend/e2e/responsive-a11y.mjs`): every page at 1440, 768 and 390 px, 42 checks: no horizontal overflow, no console errors, 0 axe-core WCAG A/AA violations.

Backend tests that cover the same requirements at the API level (selection): `test_full_legal_workflow_path`, `test_owner_cannot_validate_own_model`, `test_signoff_from_challenge_is_illegal`, `test_tier_change_requires_rationale`, `test_audit_log_immutability`, `test_hash_chain`, `test_model_search_filter_and_sort_run_in_the_database`, `test_contact_request_validation_*`, `test_contact_form_is_rate_limited`, `test_document_upload_rejects_disallowed_type_and_sanitises_name`, and the metric tests that compare PSI/KS/AUC/Gini with hand-computed answers.

## Bugs found and fixed during implementation

| Bug | How it was found | Fix |
|---|---|---|
| Frontend did not compile: `api/client.ts` had lost the MFA types (`LoginResult`, `MfaEnrollResult`, `mfa_enabled`) that `AuthContext` and `SecurityPage` use, and the Security page had dropped out of the router | `npm run build` (TypeScript errors) | Restored the types and the `/security` route |
| A blank model name ("   ") was accepted and stored | New validation tests | Pydantic constraints strip whitespace and enforce minimum and maximum lengths |
| Creating a finding for a user id that does not exist crashed with a 500 (foreign-key error) | New test | Assignee checked first; returns 422 "Assignee does not exist" |
| Upload filenames were used as given (path parts, spaces, any extension, any size) | Security review of `save_upload` | Filename sanitised, type allow-list, 10 MB cap, empty file rejected |
| PDF download header used the raw model name, so a name with a quote broke the `Content-Disposition` header | Test with the name `Quote"Name` | Name reduced to safe characters |
| Exports were not written to the audit log, although the design says every export is logged | Comparing the Reports page design with the API | Both exports now write an audit entry |
| The hidden toast element showed as a small dark shape at the bottom of the screen | Full-page screenshots | Hidden toast now has `visibility: hidden` |
| Consent checkbox on the Contact form sat on its own line, away from its label | Screenshot review | Moved out of the `.field` wrapper |
| Scrollable tables could not be reached with the keyboard on small screens (axe `scrollable-region-focusable`) | axe-core audit at 390 px | Table wrappers are focusable regions with a label |
| The SRS asks for models to be created **and edited** (FR2), but there was no edit feature | Re-checking the build against the A01 SRS wording | Owner can edit while Submitted or in Challenge; changes audited (T22) |
| The inventory turned PSI red at a fixed 0.2, while the model page used the model's own threshold, so the two could disagree | Review | Inventory now uses the same threshold rule as the alerts |
| Drift alerts fire when a value *reaches* the threshold (>=), but the chart and banner only counted values *above* it (>) | Review while fixing the item above | All three now use the alert rule |
| After signing out and back in, the app returned to the previous user's last page instead of the Dashboard | E2E test T33 | Sign-out now clears the token and reloads `/login`, which also clears the previous user's data from memory |
| The Models page scrolled sideways on phones once a model breached its PSI threshold (a hidden screen-reader label inside the scrolling table) | Responsive sweep at 390 px | The table frame now contains its positioned children |
| E2E test T34 failed because the Menu button relabels itself "Close" when opened | Playwright | Test locates the button by what it controls (test fix, not an app bug) |
| E2E test T12 initially failed: the challenge text also exists in the hidden Audit trail tab, so the test matched a hidden element | Playwright | Test now looks inside the visible Findings panel (test fix, not an app bug) |

## Container checks

The Docker images could not be built from the development environment (Docker Hub is blocked there), so each container's steps were run directly. GitHub Actions builds both images on every push.

- **Backend start-up script** (`backend/docker-entrypoint.sh`) run under `/bin/sh` as a non-root user against an empty database: migrations, append-only triggers, admin, regulatory table and demo data all applied; API healthy on the port given by `PORT`. A second start (container restart) skipped existing data without errors. The image's `HEALTHCHECK` command succeeded, and a document upload wrote to the volume folder as the non-root user.
- **Python 3.11 compatibility** (the image's version): checked with `vermin`; no newer-version syntax.
- **nginx** (`frontend/nginx.conf`): `nginx -t` passes. Served the production build with: deep links such as `/models/abc` fall back to the app, `/api` is proxied to the backend, JavaScript is gzipped (248 kB to 84 kB) with one-year caching on hashed assets, and the security headers are present.
- **All 21 end-to-end flows** (T1 to T21) passed against nginx + this backend + a fresh database.
