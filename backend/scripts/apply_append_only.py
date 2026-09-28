"""(Re)applies app/db/append_only.sql against the configured database.
Safe to run every time (the file's own header comment: `CREATE OR REPLACE` /
`CREATE TRIGGER IF NOT EXISTS` throughout), which is exactly what lets the
container entrypoint run it unconditionally on every start rather than
needing to detect "is this a fresh database" first.

Previously a manual step in the README ("run this once, after migrations,
every time you rebuild the database from scratch") -- easy to forget, and
forgetting it silently defeats FR9's audit-trail immutability with no
error anywhere. Containerizing the app (punch-list item 6) is what makes
automating this actually worth doing: a fresh `docker compose up` now gets
it applied automatically instead of depending on whoever runs it
remembering a step from the README.

Run via `python -m scripts.apply_append_only` from the backend/ directory
(matches how scripts/seed_admin.py is invoked)."""
from pathlib import Path

from sqlalchemy import text

from app.db.session import engine

if __name__ == "__main__":
    sql_path = Path(__file__).resolve().parents[1] / "app" / "db" / "append_only.sql"
    sql = sql_path.read_text()
    with engine.connect() as conn:
        conn.execute(text(sql))
        conn.commit()
    print("append_only.sql applied.")
