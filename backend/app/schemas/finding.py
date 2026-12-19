import uuid
from datetime import date, datetime

from typing import Annotated

from pydantic import BaseModel, StringConstraints

from app.models.enums import FindingStatus


class FindingCreate(BaseModel):
    # Emptiness is still rejected in the route with its own message; this
    # bounds the length and strips padding.
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
    assigned_to: uuid.UUID
    due_date: date | None = None


class FindingStatusUpdate(BaseModel):
    status: FindingStatus


class FindingOut(BaseModel):
    id: uuid.UUID
    model_id: uuid.UUID
    description: str
    assigned_to: uuid.UUID
    created_by: uuid.UUID
    status: FindingStatus
    due_date: date | None
    created_at: datetime
    resolved_at: datetime | None

    model_config = {"from_attributes": True, "protected_namespaces": ()}


class FindingWithModelOut(FindingOut):
    """Global findings tracker row: the finding plus the names the table
    shows, resolved in the same query instead of one request per row."""

    model_name: str
    assignee_name: str
