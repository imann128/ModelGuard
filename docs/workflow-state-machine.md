# FR4: Validation Workflow State Machine

Designed before any workflow code, per the build spec's explicit instruction
(Section 3/FR4, Section 9 risk #3). This is the authority for the `workflow_transitions`
table and the `models.status` enum. Do not add a state or transition here without
updating this doc first.

## States

```
SUBMITTED  --------->  UNDER_REVIEW  <-------->  CHALLENGE
                             |
                             v
                         SIGN_OFF
```

- `SUBMITTED`: initial state when a Model Owner registers/submits a model for validation.
- `UNDER_REVIEW`: a Validator is actively reviewing. Re-entered from `CHALLENGE` once the
  owner has responded.
- `CHALLENGE`: the Validator has logged a finding/challenge; the model sits here until the
  Model Owner responds. This is not a terminal or reject state; it always resolves back to
  `UNDER_REVIEW`.
- `SIGN_OFF`: terminal, approved state. Only reachable directly from `UNDER_REVIEW`
  (never directly from `CHALLENGE`, since the spec requires a challenge to loop back through
  review before final approval, so a challenged model cannot be signed off without the
  Validator explicitly re-reviewing it first).

## Explicit design decision (documented, not silently added)

The SRS/spec names exactly these four states and three transition edges. It does not
define a "rejected"/"withdrawn" terminal state. Rather than inventing one and overstating
what the SRS actually specifies, ModelGuard v1 has no reject path: a model that should
not proceed simply stays in `CHALLENGE` indefinitely (visible on dashboards as an aging
item via `findings.due_date`). This is called out as a scope note, not a gap discovered
mid-build.

## Transition table

Each row is implemented as its own function (`transition_submit_to_review`,
`transition_to_challenge`, `transition_challenge_to_review`, `transition_sign_off`),
never a generic `set_status(new_status)`, so each has its own permission check and its
own required inputs, and each write is atomic with its `workflow_transitions` row and its
`audit_log` row.

| # | From | To | Actor role required | Additional permission check | Required input | Side effects |
|---|------|-----|---------------------|------------------------------|-----------------|---------------|
| 1 | SUBMITTED | UNDER_REVIEW | Validator | `actor.id != model.owner_id` (conflict-of-interest; Section 2) | none | sets `models.assigned_validator_id = actor.id` |
| 2 | UNDER_REVIEW | CHALLENGE | Validator | `actor.id == model.assigned_validator_id` (must be the assigned reviewer, not any validator) | challenge reason/description (required, non-empty) | creates a `findings` row linked to the model, assigned to the owner |
| 3 | CHALLENGE | UNDER_REVIEW | Model Owner | `actor.id == model.owner_id` | response note (required, non-empty) | marks the originating `findings` row `in_remediation` (owner has responded; Validator resolves it on next review) |
| 4 | UNDER_REVIEW | SIGN_OFF | MRM Committee | none beyond role (MRM Committee has portfolio-level authority per Section 2, no per-model assignment to check) | sign-off note (optional) | sets `models.status = SIGN_OFF`; this is the terminal state |

## Invariants enforced at the service layer (not just the DB)

- A transition function is the *only* way `models.status` changes; no direct UPDATE of
  that column anywhere else in the codebase. This is what keeps FR4 an explicit state
  machine rather than "a status string with scattered if-statements" (the exact failure
  mode the spec warns against).
- Every transition call, valid or rejected, is attempted inside one DB transaction that
  also inserts into `workflow_transitions` (state history) and `audit_log` (generic
  system-wide log); both writes succeed or neither does.
- Illegal transitions (e.g. `SUBMITTED -> SIGN_OFF` directly, or `CHALLENGE -> SIGN_OFF`)
  are not just unauthorized: they don't exist as callable functions, so they fail at the
  API-routing level, not as a runtime permission check that could be forgotten on a new
  endpoint.
- The Validator conflict-of-interest rule (#1) is enforced here, at the permission-check
  layer, per Section 2's explicit recommendation, never trusted to the frontend.

## Why `workflow_transitions` is a separate table from `audit_log`

Per Section 5's flagged tradeoff: `audit_log` is generic and system-wide (any actor, any
action, any entity: model edits, role changes, finding updates). `workflow_transitions`
is domain-specific to this state machine and carries structure the generic log doesn't
need (`from_state`, `to_state`, enforced against the transition table above). Every
workflow transition still also writes one generic `audit_log` entry, so the state
machine's history is queryable both ways: narrowly (workflow_transitions) and as part of
the full audit trail (audit_log).
</content>
