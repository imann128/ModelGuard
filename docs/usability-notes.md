# Usability walkthrough (Weeks 11-12)

## Method, and why this isn't "usability testing"

There was no time this weekend to recruit real Model Owners, Validators,
or MRM Committee members to test with, and manufacturing fake user quotes
would be worse than having none. What this actually is: a heuristic
walkthrough. I drove the real app (real dev server, real seeded data,
real browser via Playwright) through the main flows a person would
actually take, looking for friction, dead ends, and outright bugs, and
fixed what was cheap to fix along the way. Two of the findings below
turned out to be real bugs, not just polish opportunities, found only
because this was an actual walkthrough rather than a code review.

## Bugs found and fixed during this pass

**1. Failed login silently reloaded the page instead of showing an error.**
`api/client.ts` had a global axios interceptor that redirected to `/login`
on *any* 401 response, to bounce a user with an expired/invalid token back
to sign-in. It didn't distinguish that case from a 401 on the login
request itself (wrong password), so entering the wrong password
triggered `window.location.href = "/login"` on top of the login page,
which reset React's component state before the `catch` block's
`setError()` ever rendered. Visible symptom: type the wrong password,
click Sign In, the form silently clears and nothing appears to happen,
exactly the kind of failure a real user would read as "the site is
broken" and abandon. Fixed by excluding the login endpoint from the
auto-redirect check. Screenshotted before/after in the delivered zip.

**2. Header text wrapped illegibly on a phone-width screen.** At 375px
(a typical phone), "System Admin · admin" and "Sign out" wrapped onto
multiple lines and visually collided with the avatar chip. Fixed by
hiding the name/role text below the `sm` breakpoint, keeping just the
avatar initial and the Sign out button, the two things a mobile user
actually needs (am I signed in, how do I get out), not the full detail
a wider screen has room for.

## Real gaps, not fixed this pass (scope, not oversight)

These are genuine usability findings, left alone because fixing them
properly is real feature work, not a quick pass; tracked here and in
`scope-cuts.md` rather than rushed:

- **No frontend UI for FR12 notifications.** The backend fully supports
  in-app notifications (list, unread filter, mark-read), but nothing in
  the UI surfaces them: no bell icon, no badge, no list. A Model Owner
  who gets notified that their model was challenged has no way to
  discover that from the app itself; they'd need to already know to poll
  `/api/notifications` directly. This is the single biggest usability gap
  found this pass, because it undermines FR12's whole purpose (telling
  the right person to act) for anyone who isn't calling the API by hand.
- **No frontend UI for FR13 admin (role management, default threshold)
  or FR10 reports (PDF/xlsx download).** All three work correctly via
  `/docs` (Swagger), which is a real but developer-facing workaround, not
  a usable path for an actual Admin or Model Owner.
- **The model list has no search, filter, or "assigned to me" view.**
  Every role sees the same flat list of every model. At demo scale (one
  model) this is invisible; at real scale (a portfolio of dozens or
  hundreds of models) a Validator has no way to see just their queue
  without scanning everything.
- **A newly-introduced interaction bug, caught by cross-referencing this
  weekend's own two changes:** the backend's new pagination (Weeks 11-12
  NFR hardening) caps `GET /api/models` at 100 rows by default, but the
  frontend model list has no pagination UI and doesn't pass `limit`/
  `offset`, so a portfolio past 100 models would silently show only the
  first 100 with zero indication more exist. Not a problem at current
  scale, but worth flagging now rather than after it ships unnoticed:
  fixing it properly means adding pagination controls to the list page,
  not just raising the default limit.
- **No due date, assignee, or creation UI for findings.** FR8's findings
  tracker is readable (description + status) but not writable from the
  UI; a Validator can only create a manual finding via the API.
- **Chart x-axis dates can collapse to the same label when several
  metrics are computed within the same day** (visible in the seeded demo
  data, where all points landed on one day), a real chart usability
  issue once metrics are actually ingested more than once a day, since
  there's currently no time-of-day fallback in the axis formatting.
- **No confirmation step before an irreversible workflow action** (Raise
  Challenge, Sign Off). The audit trail records everything, so nothing is
  silently lost, but a misclick still fires a real state transition with
  no "are you sure."
- **Session expiry is silent.** The JWT expires after 8 hours with no
  warning or refresh; a user with an in-progress note in the workflow
  textarea who hits an expired token loses that note to the redirect
  (the same interceptor discussed above, in its legitimate case this
  time).

## What held up well

Worth naming, not just gaps: role-gated actions on the model detail page
(the workflow buttons that appear/disappear by role and state) matched
the backend's own RBAC exactly in manual testing, no case found where
the UI offered an action the server then rejected. The monitoring
dashboard's grid reflows to a single column on mobile without any extra
work (Tailwind's `md:grid-cols-2` doing its job), and the empty/loading
states throughout are plain but never blank-and-confusing: every list
says something when it has nothing to show.
</content>
