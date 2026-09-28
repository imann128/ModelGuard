import uuid
from datetime import datetime

from pydantic import BaseModel


class RegulatoryMappingOut(BaseModel):
    id: uuid.UUID
    feature_or_control: str
    clause_reference: str
    source_standard: str
    theme_description: str
    is_illustrative: bool
    created_at: datetime

    model_config = {"from_attributes": True}
