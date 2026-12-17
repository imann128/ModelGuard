import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../../components/Toast";
import { ReportsPage } from "../ReportsPage";
import { api, downloadFile, type AuditEntry, type ModelRecord } from "../../api/client";

// FR10: the Reports page asks the backend for the two exports and shows the
// recent-export history from the audit log. These tests mock the API layer
// and check that the page requests the right URLs, reports success and the
// server's own error message, and renders the history.

vi.mock("../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../api/client")>("../../api/client");
  return {
    ...actual,
    api: { get: vi.fn() },
    downloadFile: vi.fn(),
  };
});

function model(id: string, name: string): ModelRecord {
  return {
    id,
    name,
    owner_id: "o1",
    assigned_validator_id: null,
    purpose: "",
    methodology: "",
    data_lineage: "",
    tier: "tier_1",
    tier_rationale: "",
    status: "under_review",
    created_at: "",
    updated_at: "",
  };
}

const MODELS = [model("m1", "Credit Scoring Model"), model("m2", "Fraud Detection Model")];

const HISTORY: AuditEntry[] = [
  {
    id: "a1",
    seq: 1,
    actor_id: "u1",
    actor_name: "Ailya Shah",
    action: "export_audit_package",
    target_type: "model",
    target_id: "m2",
    payload: null,
    created_at: "2026-12-17T09:30:00Z",
  },
];

function mockApi({ models = MODELS, history = HISTORY }: { models?: ModelRecord[]; history?: AuditEntry[] } = {}) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === "/models") return Promise.resolve({ data: models }) as never;
    if (url === "/audit-log") return Promise.resolve({ data: history }) as never;
    return Promise.reject(new Error(`unexpected GET ${url}`)) as never;
  });
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <ReportsPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("ReportsPage", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    vi.mocked(downloadFile).mockReset();
    vi.mocked(downloadFile).mockResolvedValue(undefined);
  });

  it("lists the models and preselects the first one", async () => {
    mockApi();
    renderPage();
    const select = await screen.findByLabelText("Model");
    await waitFor(() => expect(select).toHaveValue("m1"));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Credit Scoring Model",
      "Fraud Detection Model",
    ]);
  });

  it("downloads the audit package for the selected model", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    const select = await screen.findByLabelText("Model");
    await waitFor(() => expect(select).toHaveValue("m1"));

    await user.selectOptions(select, "m2");
    await user.click(screen.getByRole("button", { name: "Generate PDF" }));

    expect(downloadFile).toHaveBeenCalledWith("/models/m2/reports/audit-package", "audit-package.pdf");
    expect(await screen.findByRole("status")).toHaveTextContent("Report downloaded.");
  });

  it("downloads the portfolio summary", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Export XLSX" }));
    expect(downloadFile).toHaveBeenCalledWith("/reports/portfolio-summary", "modelguard-portfolio-summary.xlsx");
  });

  it("reloads the export history after a successful download", async () => {
    mockApi();
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Export XLSX" }));
    await waitFor(() => {
      const historyCalls = vi.mocked(api.get).mock.calls.filter(([url]) => url === "/audit-log");
      expect(historyCalls).toHaveLength(2);
    });
  });

  it("shows 'Generating...' and disables the button while the report is being made", async () => {
    mockApi();
    let finish: () => void = () => {};
    vi.mocked(downloadFile).mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Export XLSX" }));
    const busyButton = screen.getByRole("button", { name: "Generating..." });
    expect(busyButton).toBeDisabled();

    finish();
    expect(await screen.findByRole("button", { name: "Export XLSX" })).toBeEnabled();
  });

  it("shows the server's error message when a report download fails", async () => {
    mockApi();
    // With responseType "blob", axios hands the JSON error body back as a Blob.
    const body = new Blob([JSON.stringify({ detail: "Model not found" })], { type: "application/json" });
    vi.mocked(downloadFile).mockRejectedValue({ response: { status: 404, data: body } });
    const user = userEvent.setup();
    renderPage();

    const select = await screen.findByLabelText("Model");
    await waitFor(() => expect(select).toHaveValue("m1"));
    await user.click(screen.getByRole("button", { name: "Generate PDF" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Model not found");
  });

  it("falls back to a generic message when the error body isn't JSON", async () => {
    mockApi();
    const body = new Blob(["<html>Bad Gateway</html>"], { type: "text/html" });
    vi.mocked(downloadFile).mockRejectedValue({ response: { status: 502, data: body } });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Export XLSX" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Couldn't generate the report.");
  });

  it("renders recent exports with the actor and the model name", async () => {
    mockApi();
    renderPage();
    expect(await screen.findByText("Ailya Shah")).toBeInTheDocument();
    expect(screen.getByText(/Export audit package/)).toBeInTheDocument();
    expect(screen.getByText(/Fraud Detection Model/, { selector: "span" })).toBeInTheDocument();
  });

  it("says when there are no exports yet", async () => {
    mockApi({ history: [] });
    renderPage();
    expect(await screen.findByText("No exports yet.")).toBeInTheDocument();
  });

  it("disables the PDF button and explains why when no models exist", async () => {
    mockApi({ models: [] });
    renderPage();
    expect(await screen.findByText("No models registered yet, so there is nothing to export.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate PDF" })).toBeDisabled();
  });
});
