from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import UserDirectoryOut

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("", response_model=list[UserDirectoryOut])
def user_directory(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Names and roles of active users, so pages can show people instead of
    UUIDs and offer an assignee list. Emails and account state stay on the
    Admin-only /api/admin/users."""
    stmt = select(User).where(User.is_active.is_(True)).options(selectinload(User.roles)).order_by(User.name)
    return list(db.scalars(stmt))
