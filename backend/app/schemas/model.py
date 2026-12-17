import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from app.models.enums import ModelTier, WorkflowState

# Server-side validation (CS344 rubric C, "correctness and validation"):
# whitespace is stripped first, so "   " is rejected as empty, and every
# free-text field has an upper bound so one request cannot store megabytes.
RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
OptionalText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class ModelCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=255)]
    purpose: RequiredText
    methodology: RequiredText
    data_lineage: OptionalText = ""


class ModelUpdate(BaseModel):
    """FR2 edit: any subset of the descriptive fields. Fields left out are
    unchanged; a field that is sent is validated like on create."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=255)] | None = None
    purpose: RequiredText | None = None
    methodology: RequiredText | None = None
    data_lineage: OptionalText | None = None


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
    rationale: OptionalText  # required, logged reason (Section 3/FR3); emptiness checked in the route for its specific message


class TransitionRequest(BaseModel):
    note: OptionalText = ""


class ChallengeRequest(BaseModel):
    reason: OptionalText  # emptiness is rejected by the workflow service with its own message


class ModelSummaryOut(BaseModel):
    """Per-model figures for the inventory table, computed in SQL."""

    model_id: uuid.UUID
    latest_psi: float | None
    psi_threshold: float | None
    psi_breached: bool
    open_findings: int

    model_config = {"protected_namespaces": ()}
