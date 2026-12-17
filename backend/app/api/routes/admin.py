"""
FR13: deliberately minimal admin panel (Section 3: "don't over-build this.
It is the least academically interesting FR and shouldn't absorb build time
that FR4/FR6/FR9 need more"). Two things only: user/role management, and the
one system setting the spec names by example (default drift threshold).
Admin does not get elevated access to model data itself (Section 2:
"Admin manages accounts, not model content").
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.api.pagination import Pagination, pagination_params
from app.db.session import get_db
from app.models.enums import RoleName
from app.models.user import Role, User, UserRole
from app.schemas.admin import DefaultPsiThresholdOut, DefaultPsiThresholdUpdate, UserAdminOut, UserRolesUpdate
from app.services.audit import write_audit_log
from app.services.system_settings import get_default_psi_threshold, set_default_psi_threshold

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/users", response_model=list[UserAdminOut])
def list_users(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
    page: Pagination = Depends(pagination_params),
):
    stmt = select(User).order_by(User.created_at).limit(page.limit).offset(page.offset)
    return list(db.scalars(stmt))


@router.put("/users/{user_id}/roles", response_model=UserAdminOut)
def set_user_roles(
    user_id: uuid.UUID,
    payload: UserRolesUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
):
    """Replaces the user's complete role set (assign + revoke in one call,
    simpler and less error-prone than separate add/remove endpoints for a
    panel this small)."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")

    if user_id == admin.id and RoleName.ADMIN not in payload.roles:
        raise HTTPException(status_code=409, detail="You cannot remove your own Admin role")

    old_roles = sorted(r.name.value for r in user.roles)

    # Remove existing role links, then add the requested set.
    db.query(UserRole).filter(UserRole.user_id == user_id).delete()
    db.flush()
    for role_name in set(payload.roles):
        role = db.scalar(select(Role).where(Role.name == role_name))
        if role is None:
            role = Role(name=role_name)
            db.add(role)
            db.flush()
        db.add(UserRole(user_id=user_id, role_id=role.id))

    write_audit_log(
        db, actor_id=admin.id, action="set_user_roles", target_type="user", target_id=user_id,
        payload={"from": old_roles, "to": sorted(r.value for r in payload.roles)},
    )
    db.commit()
    db.refresh(user)
    return user


@router.get("/settings/default-drift-threshold", response_model=DefaultPsiThresholdOut)
def get_default_threshold(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
):
    return DefaultPsiThresholdOut(value=get_default_psi_threshold(db))


@router.put("/settings/default-drift-threshold", response_model=DefaultPsiThresholdOut)
def update_default_threshold(
    payload: DefaultPsiThresholdUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
):
    old_value = get_default_psi_threshold(db)
    set_default_psi_threshold(db, payload.value)
    write_audit_log(
        db, actor_id=admin.id, action="set_default_psi_threshold", target_type="system_setting",
        target_id=None, payload={"from": old_value, "to": payload.value},
    )
    db.commit()
    return DefaultPsiThresholdOut(value=payload.value)
