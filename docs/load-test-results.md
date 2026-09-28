# Load test results (Weeks 11-12)

Run with `python backend/scripts/load_test.py` against the live dev server
(`uvicorn app.main:app`, no `--workers`) with one seeded model and its
metric history, on the same machine the server runs on (loopback, no real
network).

## What this is, and isn't

This is a **smoke-level load test**, not a capacity plan. It answers "did I
just ship an obviously slow query"; it does not answer "how many
concurrent validators can this support in production." Specifically it
does **not** model: a multi-worker/multi-process deployment, a
production-sized Postgres instance (or one under concurrent write load
from other tenants), real network latency, TLS termination overhead, or
a realistic mix of read/write traffic. Treat the numbers below as relative
(this endpoint is slower than that one, and here's why) rather than
absolute capacity figures. See `scope-cuts.md` for why real load
infrastructure (k6/Locust against a staging deployment) was out of scope
this weekend.

## A mistake caught before trusting the numbers

The first run of the script reported p50 latencies of 500-530ms for
simple, single-row-lookup GET endpoints, implausibly slow for local
Postgres over loopback. Rather than write that number down, I spot-checked
5 **sequential** requests against the same server with a reused HTTP
client: 7-10ms each. That gap meant the slowness was in the load-test
script, not the server.

Cause: `timed_request()` opened a **brand-new `httpx.Client()`, and
therefore a fresh TCP connection with no keep-alive reuse, on every
single request**, so most of the "request time" being measured was TCP
handshake overhead multiplied across 200 requests at concurrency 10, not
server processing time. Fixed by sharing one connection-pooled client
across all worker threads (see the comment left in `load_test.py`
documenting the mistake, not just the fix; the point of leaving it
visible is so the same mistake gets caught faster next time, not
re-discovered from scratch). After the fix, the same scenario dropped to
p50 ≈ 59ms, an ~8.5x difference, entirely attributable to the harness, not
the app.

## A real finding, fixed

`GET /drift-thresholds/effective` measured slower than the other GETs
(p50 98.4ms vs. 58-77ms for comparable endpoints) even after fixing the
harness bug above. That gap **was** real: the endpoint looped over all 5
`MetricType`s and called `resolve_effective_threshold()` once per type,
each issuing its own `DriftThreshold` query: 5 round trips where 1
suffices. Fixed by adding `resolve_effective_thresholds_bulk()`
(`app/services/drift.py`), which fetches all of a model's threshold
overrides in a single query and resolves all 5 metric types from that one
result set in memory. Re-measured after the fix: p50 dropped to 72.5ms,
in line with the other endpoints. `check_and_alert`'s single-metric call
path (`resolve_effective_threshold`) was left as its own simple function
rather than bolting a "preload" option onto it; it only ever resolves one
metric type per call, so the N+1 pattern never applied there.

## Final numbers (after both fixes)

Single dev-machine Postgres 16, one seeded model with ~50 metric rows,
concurrency and request counts as run by the script:

| Scenario | Concurrency | Requests | Throughput | p50 | p95 | p99 |
|---|---|---|---|---|---|---|
| `GET /models` (list) | 10 | 200 | 146.5 req/s | 61.3ms | 122.4ms | 140.4ms |
| `GET /models/{id}/metrics` | 10 | 200 | 120.0 req/s | 75.7ms | 145.7ms | 189.6ms |
| `GET /models/{id}/drift-thresholds/effective` | 10 | 200 | 124.6 req/s | 72.5ms | 129.3ms | 213.8ms |
| `POST /auth/login` | 2 | 10 | 7.1 req/s | 277.3ms | 291.2ms | 296.9ms |

Login is the clear outlier, and deliberately so: bcrypt's hashing cost is
the whole point of using it (a fast password check is a weak password
check); see `app/core/security.py`. The scenario was deliberately kept
at concurrency 2 / 10 requests, well under the login rate limiter's
default of 20/60s, so this measures normal-use latency rather than 429s;
`backend/tests/test_nfr_hardening.py` is what proves the rate-limit
behavior itself.

## What this did and didn't validate

Validated: no endpoint threw errors or degraded to non-2xx status codes
under this concurrency; no query was so pathologically slow that it stood
out as an obvious missing index (Postgres's default indexes on primary
keys and the existing foreign-key columns were sufficient at this data
volume); the N+1-shaped bug above was actually catchable this way.

Not validated (see `scope-cuts.md`): behavior under a multi-worker
deployment sharing the in-memory rate limiter (it explicitly does not
coordinate across processes; a real deployment needs Redis or similar);
behavior with a metrics table at real production volume (thousands of
rows per actively-monitored model, not ~50); sustained load over minutes
rather than a few seconds; write-heavy concurrent workloads (concurrent
workflow transitions on the same model, concurrent metric ingestion).
</content>
