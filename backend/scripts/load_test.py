"""
Weeks 11-12: a lightweight, honest load test against the live dev server.

What this IS: a way to catch an obviously broken query (missing index,
N+1) before it ships, and to put real numbers next to a claim like "this
handles concurrent load" instead of asserting it.

What this is NOT, and should never be represented as: a production
capacity plan. This runs single-process uvicorn (no --workers), against a
laptop-class Postgres instance, over loopback (no real network latency),
with one seeded model. Numbers here say nothing about behavior under a
real multi-worker deployment, a production-sized database, or realistic
network conditions. This gap is noted honestly in docs/scope-cuts.md
rather than dressed up as a load-test report from real infrastructure.

Usage:
    python scripts/load_test.py

Requires the dev server running at 127.0.0.1:8000 (uvicorn app.main:app)
and the seeded admin user (scripts/seed_admin.py).
"""
import os
import statistics
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import httpx

BASE = "http://127.0.0.1:8000/api"
ADMIN_EMAIL = "admin@modelguard.example"
ADMIN_PASSWORD = os.environ["SEED_ADMIN_PASSWORD"]


def get_admin_token(client: httpx.Client) -> str:
    r = client.post(f"{BASE}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    r.raise_for_status()
    return r.json()["access_token"]


# A single, connection-pooled client shared across all worker threads.
# Earlier mistake, left visible here deliberately: the first version of
# this script opened a brand-new httpx.Client() (and therefore a fresh TCP
# connection, no keep-alive reuse) inside every single request. That
# inflated p50 latency roughly 8x (506ms vs. the ~60ms measured once this
# was fixed), a load-test-harness artifact that would have been reported
# as if it were real server latency. Caught by spot-checking a handful of
# sequential single requests against the same server (~8ms each) before
# trusting the concurrent numbers, and confirmed by rerunning the same
# scenario with a pooled client. Left as a comment, not just fixed
# silently, because "the load test itself was slow, not the server" is
# exactly the kind of mistake worth being able to catch again next time.
_client = httpx.Client(timeout=30, limits=httpx.Limits(max_connections=50, max_keepalive_connections=50))


def timed_request(method: str, url: str, headers: dict, json: dict | None = None) -> tuple[int, float]:
    start = time.perf_counter()
    r = _client.request(method, url, headers=headers, json=json)
    elapsed_ms = (time.perf_counter() - start) * 1000
    return r.status_code, elapsed_ms


def run_scenario(
    name: str, method: str, url: str, headers: dict, concurrency: int, total_requests: int,
    json: dict | None = None,
):
    latencies: list[float] = []
    statuses: dict[int, int] = {}

    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        futures = [pool.submit(timed_request, method, url, headers, json) for _ in range(total_requests)]
        for f in as_completed(futures):
            status, elapsed_ms = f.result()
            latencies.append(elapsed_ms)
            statuses[status] = statuses.get(status, 0) + 1
    wall_seconds = time.perf_counter() - start

    latencies.sort()
    p50 = statistics.median(latencies)
    p95 = latencies[int(len(latencies) * 0.95) - 1]
    p99 = latencies[int(len(latencies) * 0.99) - 1] if len(latencies) >= 100 else latencies[-1]
    throughput = total_requests / wall_seconds

    print(f"\n{name}")
    print(f"  requests: {total_requests}, concurrency: {concurrency}")
    print(f"  wall time: {wall_seconds:.2f}s, throughput: {throughput:.1f} req/s")
    print(f"  latency (ms): p50: {p50:.1f}, p95: {p95:.1f}, p99: {p99:.1f}, max: {max(latencies):.1f}")
    print(f"  status codes: {statuses}")
    return {"name": name, "throughput_rps": throughput, "p50_ms": p50, "p95_ms": p95, "statuses": statuses}


def main():
    with httpx.Client() as c:
        token = get_admin_token(c)
        headers = {"Authorization": f"Bearer {token}"}
        models = c.get(f"{BASE}/models", headers=headers).json()
        if not models:
            print("No models found. Run the app and register at least one model first.")
            return
        model_id = models[0]["id"]

    results = []
    # Read-heavy scenarios (the common case for a monitoring dashboard):
    results.append(run_scenario("GET /models (list)", "GET", f"{BASE}/models", headers, concurrency=10, total_requests=200))
    results.append(
        run_scenario(
            "GET /models/{id}/metrics (dashboard load)",
            "GET", f"{BASE}/models/{model_id}/metrics", headers, concurrency=10, total_requests=200,
        )
    )
    results.append(
        run_scenario(
            "GET /models/{id}/drift-thresholds/effective",
            "GET", f"{BASE}/models/{model_id}/drift-thresholds/effective", headers,
            concurrency=10, total_requests=200,
        )
    )
    # Login is separately rate-limited (NFR hardening); this deliberately runs at
    # low concurrency here to characterize normal-use latency without
    # tripping the throttle and reporting 429s as if they were a
    # performance problem; test_nfr_hardening.py is what proves the 429
    # behavior itself.
    results.append(
        run_scenario(
            "POST /auth/login (below rate limit)", "POST", f"{BASE}/auth/login", {},
            concurrency=2, total_requests=10,
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        )
    )

    print("\nSummary")
    for r in results:
        non_2xx = sum(v for k, v in r["statuses"].items() if k >= 300)
        print(f"  {r['name']}: {r['throughput_rps']:.1f} req/s, p50={r['p50_ms']:.1f}ms, p95={r['p95_ms']:.1f}ms, non-2xx={non_2xx}")


if __name__ == "__main__":
    main()
