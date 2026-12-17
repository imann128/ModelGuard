"""
Public "Request a demo" form (Contact page). Create is the only
unauthenticated write in the API, so it is:
  * validated server-side by ContactRequestCreate (lengths, email format,
    allowed role values, consent checkbox),
  * rate-limited per client IP with the same Postgres-backed limiter as
    login (app/core/rate_limit.py),
  * stored as plain text and only ever rendered by React as text nodes,
    so markup in a message cannot execute (no dangerouslySetInnerHTML).
Reading and closing requests is Admin-only.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.api.pagination import Pagination, pagination_params
from app.core.config import settings
from app.core.rate_limit import check_rate_limit
from app.db.session import get_db
from app.models.contact_request import ContactRequest
from app.models.enums import RoleName
from app.models.user import User
from app.schemas.contact import ContactRequestCreate, ContactRequestOut, ContactRequestUpdate
from app.services.audit import write_audit_log

router = APIRouter(prefix="/api/contact-requests", tags=["contact"])


def _enforce_contact_rate_limit(request: Request, db: Session = Depends(get_db)) -> None:
    client_ip = request.client.host if request.client else "unknown"
    if not check_rate_limit(
        db,
        f"contact:{client_ip}",
        settings.contact_rate_limit_max_attempts,
        settings.contact_rate_limit_window_seconds,
    ) or not check_rate_limit(
        # Overall cap, because the client IP can be forged behind a proxy.
        db,
        "contact:all",
        settings.contact_rate_limit_max_attempts * 20,
        settings.contact_rate_limit_window_seconds,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests from this address. Please try again later.",
        )


@router.post(
    "",
    response_model=ContactRequestOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_enforce_contact_rate_limit)],
)
def submit_contact_request(payload: ContactRequestCreate, db: Session = Depends(get_db)):
    item = ContactRequest(
        name=payload.name,
        email=str(payload.email).lower(),
        organisation=payload.organisation,
        role=payload.role,
        message=payload.message,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.get("", response_model=list[ContactRequestOut])
def list_contact_requests(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
    page: Pagination = Depends(pagination_params),
    handled: bool | None = Query(default=None),
):
    stmt = select(ContactRequest)
    if handled is not None:
        stmt = stmt.where(ContactRequest.handled == handled)
    stmt = stmt.order_by(ContactRequest.created_at.desc()).limit(page.limit).offset(page.offset)
    return list(db.scalars(stmt))


@router.patch("/{request_id}", response_model=ContactRequestOut)
def update_contact_request(
    request_id: uuid.UUID,
    payload: ContactRequestUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(RoleName.ADMIN)),
):
    item = db.get(ContactRequest, request_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Contact request not found")
    item.handled = payload.handled
    write_audit_log(
        db,
        actor_id=admin.id,
        action="update_contact_request",
        target_type="contact_request",
        target_id=item.id,
        payload={"handled": payload.handled},
    )
    db.commit()
    db.refresh(item)
    return item
