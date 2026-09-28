from pydantic import BaseModel, Field

from app.models.enums import RoleName
from app.schemas.auth import UserOut


class UserRolesUpdate(BaseModel):
    roles: list[RoleName] = Field(..., description="The complete replacement set of roles for this user")


class DefaultPsiThresholdUpdate(BaseModel):
    value: float = Field(..., gt=0, le=2, description="System-wide default PSI drift threshold")


class DefaultPsiThresholdOut(BaseModel):
    value: float


class UserAdminOut(UserOut):
    pass
