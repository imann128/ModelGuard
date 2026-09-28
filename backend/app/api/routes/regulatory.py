"""
FR11: read-only. The mapping data is seeded once (scripts/seed_regulatory_mappings.py)
and rendered as reference pages, never edited through the API. Section 3/6
is explicit that this is not a dynamically editable "library management
system", because the content risk (a confidently wrong regulatory citation)
is worse than the engineering cost of making it editable.
"""
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.regulatory import RegulatoryMapping
from app.models.user import User
from app.schemas.regulatory import RegulatoryMappingOut

router = APIRouter(tags=["regulatory"])


@router.get("/api/regulatory-mappings", response_model=list[RegulatoryMappingOut])
def list_regulatory_mappings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return list(db.scalars(select(RegulatoryMapping).order_by(RegulatoryMapping.source_standard)))
