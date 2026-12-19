import re
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.model import ModelRecord
from app.models.user import User
from app.services.audit import write_audit_log
from app.services.reports import generate_model_audit_package_pdf, generate_portfolio_summary_xlsx

router = APIRouter(tags=["reports"])


@router.get("/api/models/{model_id}/reports/audit-package")
def get_model_audit_package(
    model_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = db.get(ModelRecord, model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")

    pdf_bytes = generate_model_audit_package_pdf(db, model)
    # Model names are user input: keep only safe characters so a name with
    # quotes or line breaks cannot break out of the Content-Disposition header.
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", model.name).strip("_") or "model"
    filename = f"modelguard-audit-package-{safe_name}.pdf"
    # "Every export is logged" (Reports page): who pulled which evidence, when.
    write_audit_log(
        db, actor_id=current_user.id, action="export_audit_package", target_type="model", target_id=model.id
    )
    db.commit()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/api/reports/portfolio-summary")
def get_portfolio_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    xlsx_bytes = generate_portfolio_summary_xlsx(db)
    write_audit_log(
        db, actor_id=current_user.id, action="export_portfolio_summary", target_type="report", target_id=None
    )
    db.commit()
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="modelguard-portfolio-summary.xlsx"'},
    )
