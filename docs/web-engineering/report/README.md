# Regenerating the report PDF

1. Sections 5 and 6 (VI and VII in the IEEE version) are filled in. After the pull requests are opened, replace each `#[n]` with the real PR number in `report.html` and `report_ieee.html`, then reprint both PDFs.
2. Print it to PDF with Chrome or Edge, from this folder:

   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless --no-pdf-header-footer --print-to-pdf="$PWD\ModelGuard_Implementation_Report.pdf" "file:///$($PWD -replace '\\','/')/report.html"
   ```

   Or open `report.html` in Chrome, press Ctrl+P, choose *Save as PDF*, set margins to *Default*, untick *Headers and footers*, tick *Background graphics*.
3. Check it is still 4 to 6 pages.

Screenshots in `img/` come from `frontend/e2e/responsive-a11y.mjs` and `frontend/e2e/flows.mjs` (see `docs/web-engineering/testing.md`).

## IEEE two-column version (use this one)

`ModelGuard_Implementation_Report_IEEE.pdf` is built from `report_ieee.html`. After replacing the `#[n]` PR numbers, print it to PDF with Chrome (headers and footers off, background graphics on). The files above are the earlier single-column draft.
