import uuid
from datetime import datetime

from pydantic import BaseModel

from app.models.enums import ModelTier, WorkflowState


class ModelCreate(BaseModel):
    name: str
    purpose: str
    methodology: str
    data_lineage: str = ""


class ModelOut(BaseModel):
    id: uuid.UUID
    name: str
    owner_id: uuid.UUID
    assigned_validator_id: uuid.UUID | None
    purpose: str
    methodology: str
    data_lineage: str
    tier: ModelTier
    tier_rationale: str
    status: WorkflowState
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class TierUpdate(BaseModel):
    tier: ModelTier
    rationale: str  # required, logged reason (Section 3/FR3)


class TransitionRequest(BaseModel):
    note: str = ""
