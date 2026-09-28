import uuid
from datetime import date, datetime

from pydantic import BaseModel

from app.models.enums import FindingStatus


class FindingCreate(BaseModel):
    description: str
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
