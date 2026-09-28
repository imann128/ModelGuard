"""
NFR hardening (Weeks 11-12): every list endpoint that can grow unbounded
with normal use (models, users, notifications, a model's metric history)
was returning its entire table with no limit. That's fine at demo scale
(a handful of rows) and a real problem in production (an actively-monitored
Tier 1 model can accumulate thousands of metric rows; a large org has
thousands of users). Rather than hand-roll limit/offset parsing per route
(and risk one route validating it differently from another), it's one
shared dependency.

Deliberately simple: offset pagination, not cursor-based. Cursor pagination
is the more correct choice for a table with frequent inserts (an offset
page can skip or repeat rows if new rows land mid-scroll), but it's more
machinery than a weekend-scope hardening pass justifies here, noted in
docs/scope-cuts.md. Default/max are conservative enough that no existing
caller needs to change to stay correct; they'll simply want to pass
`limit`/`offset` once a table actually grows past the default.
"""
from fastapi import Query
from pydantic import BaseModel


class Pagination(BaseModel):
    limit: int
    offset: int


def pagination_params(
    limit: int = Query(default=100, ge=1, le=500, description="Max rows to return (1-500)."),
    offset: int = Query(default=0, ge=0, description="Rows to skip, for the next page."),
) -> Pagination:
    return Pagination(limit=limit, offset=offset)
