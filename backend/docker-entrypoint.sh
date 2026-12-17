#!/bin/sh
# Runs on every container start (not just the first): migrations and
# append_only.sql are both safe to re-run (alembic tracks its own applied
# revisions; append_only.sql's own header explains why it's idempotent),
# and seed_admin.py checks for an existing admin before creating one. That
# combination is what makes "just run this every time" simpler and safer
# than trying to detect "is this a fresh database" and branching on it.
set -e

echo "Running database migrations..."
alembic upgrade head

echo "Applying append-only enforcement (app/db/append_only.sql)..."
python -m scripts.apply_append_only

echo "Ensuring a bootstrap admin exists..."
python -m scripts.seed_admin

echo "Seeding the read-only regulatory reference table..."
python -m scripts.seed_regulatory_mappings

# Demo accounts and sample models, only when a demo password is configured
# (SEED_DEMO_PASSWORD in .env or the host's environment). Idempotent.
if [ -n "${SEED_DEMO_PASSWORD:-}" ]; then
  echo "Seeding demo team and portfolio..."
  # Optional sample data: a problem here (for example a password that is too
  # short) is reported but must not stop the API from starting.
  python -m scripts.seed_demo_team || echo "WARNING: demo data was not seeded (see the message above). The API will start without it."
fi

echo "Starting API server..."
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="*"
