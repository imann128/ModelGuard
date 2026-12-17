# Security measures

Each measure below is implemented in the code and covered by an automated test.

| # | Measure | Threat it addresses | How it works | Where |
|---|---|---|---|---|
| 1 | Password hashing (bcrypt) | Stolen database exposes passwords | Passwords are stored only as salted bcrypt hashes; login compares hashes. | `app/core/security.py` |
| 2 | Signed JWT sessions + server-side RBAC on every route | Using the API without signing in, or doing something your role does not allow (for example an Owner signing off their own model) | Each request's token signature and expiry are verified; `require_roles(...)` and the workflow service check the role and the conflict-of-interest rule. The UI hides or disables buttons, but the server is what enforces it. | `app/api/deps.py`, `app/services/workflow.py`, `tests/test_rbac_and_workflow.py` |
| 3 | Server-side input validation | Bad or oversized data stored, crashes on unexpected input | Pydantic schemas strip whitespace and enforce lengths, email format, allowed enum values and the consent checkbox; invalid requests get 422 with the field and reason. | `app/schemas/*.py`, `tests/test_web_engineering_features.py` |
| 4 | SQL injection protection | Attacker-controlled search text changing the SQL query | All queries go through SQLAlchemy with bound parameters, including the ILIKE search. A test sends `' OR 1=1 --` and gets an empty list, not every row. | `app/api/routes/models.py`, `test_search_input_is_a_bound_parameter_not_sql` |
| 5 | XSS protection | A model name or demo-request message containing `<script>` running in another user's browser | React renders all API data as text nodes; there is no `dangerouslySetInnerHTML` anywhere. `X-Content-Type-Options: nosniff` stops JSON being sniffed as HTML. | `frontend/src`, `app/main.py` |
| 6 | Rate limiting | Password guessing, MFA code guessing, flooding the public Contact form | Postgres-backed fixed-window limiter: logins limited per IP and per account, MFA code and password re-checks limited per account, demo requests limited per IP with an overall cap (the IP can be forged behind a proxy, so it is never the only limit). Returns 429. | `app/core/rate_limit.py`, `app/api/routes/contact.py` |
| 7 | Optional TOTP two-factor authentication | A stolen password alone being enough to sign in | After enrolment, login returns a short-lived pending token that only `/auth/mfa/verify` accepts. | `app/core/mfa.py`, `tests/test_mfa.py` |
| 8 | Append-only, hash-chained audit log | Someone quietly editing or deleting history | Database triggers reject UPDATE/DELETE/TRUNCATE on `audit_log`; each entry stores the hash of the previous one, so a removed or altered row breaks the chain (`scripts/verify_audit_chain.py`). | `app/db/append_only.sql`, `tests/test_audit_log_immutability.py`, `tests/test_hash_chain.py` |
| 9 | Safe file uploads | Path traversal, huge uploads, executable files | Only the last path component of a filename is kept and unsafe characters replaced; allow-list of document types; 10 MB cap read in a bounded way; downloads check the path stays inside the storage folder. | `app/core/storage.py`, `app/api/routes/documents.py` |
| 10 | Secrets kept out of the repository | Leaked database password or JWT signing key | `DATABASE_URL` and `JWT_SECRET_KEY` have no defaults and must come from the environment or a git-ignored `.env`; `.env.example` files show the shape only. Seed scripts read demo passwords from the environment. | `app/core/config.py`, `.gitignore`, `.env.example` |
| 11 | HTTP security headers, CORS allow-list, HSTS behind HTTPS | Clickjacking, MIME sniffing, other sites calling the API from a user's browser | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`; CORS only for configured origins; `Cache-Control: no-store` on API responses; HSTS added when the request arrived over HTTPS. The frontend is served with a Content-Security-Policy. | `app/main.py`, `frontend/nginx.conf`, `render.yaml` |
| 12 | Ownership and separation-of-duties rules | A user changing another owner's model data, or closing a finding against their own model | Only Model Owner (own models), Validator and Committee can add metrics or documents; only whoever raised a finding can resolve it; an owner cannot sign off their own model; workflow changes lock the model row. | `app/api/deps.py`, `tests/test_security_rules.py` |
| 13 | Safe report export | Spreadsheet formula injection; markup in a model name being interpreted by the PDF library | Spreadsheet strings are stored as text; PDF text is escaped. | `app/services/reports.py`, `tests/test_security_rules.py` |
| 14 | Dependencies without known advisories | Exploiting a published library flaw | `pip-audit` and `npm audit` reported no known vulnerabilities on 16 December 2026. | `backend/requirements.txt`, `frontend/package-lock.json` |

## Known limits (stated honestly)

- The JWT is stored in localStorage, so a successful XSS could read it. Measure 5 is what prevents XSS; an httpOnly cookie would be the next step.
- No password change, password reset or email verification (accounts are created by an Admin).
- Per-account login limiting means someone who knows an email address can keep that account temporarily locked out.
- Tokens cannot be revoked before they expire, and TOTP secrets are stored unencrypted in the database.
- The audit hash chain detects edits and gaps, but not removal of the newest entries. The database role that owns the tables could disable the triggers.
- Every signed-in user can read all model records and the audit log.
- No virus scanning of uploads.
- HTTPS is provided by the hosting platform or a reverse proxy, not by the app itself.
