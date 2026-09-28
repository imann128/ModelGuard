import uuid
from datetime import datetime

from pydantic import BaseModel


class DocumentOut(BaseModel):
    id: uuid.UUID
    document_group_id: uuid.UUID
    model_id: uuid.UUID
    file_ref: str
    version_note: str
    uploaded_by: uuid.UUID
    created_at: datetime

    model_config = {"from_attributes": True, "protected_namespaces": ()}
