import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, StringConstraints, field_validator

ContactRole = Literal[
    "",
    "Model owner / developer",
    "Model validator",
    "Risk committee",
    "Internal audit",
    "Other",
]


class ContactRequestCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    email: EmailStr
    organisation: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    role: ContactRole = ""
    message: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] = ""
    acknowledged: bool

    @field_validator("acknowledged")
    @classmethod
    def _must_acknowledge(cls, v: bool) -> bool:
        # The form's checkbox: the visitor confirms this is a student
        # project and no real demo will be booked.
        if not v:
            raise ValueError("Please confirm you understand this is a student project")
        return v


class ContactRequestOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    organisation: str
    role: str
    message: str
    handled: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class ContactRequestUpdate(BaseModel):
    handled: bool
