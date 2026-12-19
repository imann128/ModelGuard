"""
FR10: verifies the generated files actually parse back and contain the
right content, not just that a 200 with some bytes came back (a PDF/xlsx
that opens as garbage would pass a bytes-only check just as easily as a
correct one)."""
import io

from openpyxl import load_workbook
from pypdf import PdfReader


def register_model(client, owner, name="Report Test Model"):
    r = client.post(
        "/api/models",
        json={"name": name, "purpose": "test purpose", "methodology": "test methodology"},
        headers=owner["headers"],
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_audit_package_pdf_is_valid_and_contains_model_data(client, make_user):
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    model = register_model(client, owner, name="Retail PD Scorecard")

    client.post(
        f"/api/models/{model['id']}/workflow/submit-to-review",
        json={"note": "please review"}, headers=validator["headers"],
    )

    r = client.get(f"/api/models/{model['id']}/reports/audit-package", headers=owner["headers"])
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"

    reader = PdfReader(io.BytesIO(r.content))
    assert len(reader.pages) >= 1
    text = "\n".join(page.extract_text() for page in reader.pages)

    assert "Retail PD Scorecard" in text
    assert "test methodology" in text
    assert "SUBMITTED -> UNDER_REVIEW" in text or "submitted -> under_review" in text
    assert "please review" in text


def test_audit_package_404_for_unknown_model(client, make_user):
    owner = make_user(["model_owner"])
    import uuid

    r = client.get(f"/api/models/{uuid.uuid4()}/reports/audit-package", headers=owner["headers"])
    assert r.status_code == 404


def test_portfolio_summary_xlsx_is_valid_and_lists_models(client, make_user):
    owner = make_user(["model_owner"])
    model = register_model(client, owner, name="Portfolio Test Model XYZ")

    r = client.get("/api/reports/portfolio-summary", headers=owner["headers"])
    assert r.status_code == 200
    assert r.headers["content-type"] == (
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )

    wb = load_workbook(io.BytesIO(r.content))
    ws = wb.active
    header_row = [cell.value for cell in ws[1]]
    assert "Model Name" in header_row
    assert "Status" in header_row

    model_names = [row[0].value for row in ws.iter_rows(min_row=2)]
    assert "Portfolio Test Model XYZ" in model_names


def test_portfolio_summary_reflects_open_findings_count(client, make_user):
    owner = make_user(["model_owner"])
    validator = make_user(["validator"])
    model = register_model(client, owner, name="Findings Count Model")

    client.post(f"/api/models/{model['id']}/workflow/submit-to-review", json={"note": ""}, headers=validator["headers"])
    client.post(
        f"/api/models/{model['id']}/workflow/challenge",
        json={"reason": "issue found"}, headers=validator["headers"],
    )

    r = client.get("/api/reports/portfolio-summary", headers=owner["headers"])
    wb = load_workbook(io.BytesIO(r.content))
    ws = wb.active
    header_row = [cell.value for cell in ws[1]]
    name_col = header_row.index("Model Name")
    findings_col = header_row.index("Open Findings")

    for row in ws.iter_rows(min_row=2, values_only=True):
        if row[name_col] == "Findings Count Model":
            assert row[findings_col] == 1
            break
    else:
        raise AssertionError("Model not found in portfolio summary")
