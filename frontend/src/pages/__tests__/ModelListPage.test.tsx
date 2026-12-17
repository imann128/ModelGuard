import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../../auth/AuthContext";
import { ModelListPage } from "../ModelListPage";
import { api, type ModelRecord } from "../../api/client";

vi.mock("../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../api/client")>("../../api/client");
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn() },
  };
});

const MODELS: ModelRecord[] = [
  {
    id: "m1",
    name: "Credit Scoring Model",
    owner_id: "o1",
    assigned_validator_id: null,
    purpose: "Score retail credit applications",
    methodology: "Logistic regression",
    data_lineage: "",
    tier: "tier_1",
    tier_rationale: "",
    status: "under_review",
    created_at: "",
    updated_at: "",
  },
  {
    id: "m2",
    name: "Fraud Detection Model",
    owner_id: "o1",
    assigned_validator_id: null,
    purpose: "Flag suspicious transactions",
    methodology: "Gradient boosting",
    data_lineage: "",
    tier: "tier_2",
    tier_rationale: "",
    status: "sign_off",
    created_at: "",
    updated_at: "",
  },
  {
    id: "m3",
    name: "Churn Prediction Model",
    owner_id: "o1",
    assigned_validator_id: null,
    purpose: "Predict customer churn",
    methodology: "Random forest",
    data_lineage: "",
    tier: "tier_1",
    tier_rationale: "",
    status: "challenge",
    created_at: "",
    updated_at: "",
  },
];

function renderModelList(path = "/models") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <ModelListPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

// Search, filter and sort now run in the database (GET /api/models?q=&status=
// &tier=&sort=&order=), so these tests check that the page sends the right
// query parameters and renders what the server returns, rather than
// re-implementing the filtering in the browser.
describe("ModelListPage", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    localStorage.clear();
    vi.mocked(api.get).mockImplementation((url: string, config?: { params?: unknown }) => {
      const params = (config?.params ?? {}) as Record<string, unknown>;
      if (url === "/models") {
        const q = String(params.q ?? "").toLowerCase();
        const status = params.status;
        const data = MODELS.filter(
          (m) => (!q || `${m.name} ${m.purpose}`.toLowerCase().includes(q)) && (!status || m.status === status),
        );
        return Promise.resolve({ data });
      }
      if (url === "/models/summary") return Promise.resolve({ data: [] });
      if (url === "/users") return Promise.resolve({ data: [{ id: "o1", name: "Sara Khan", roles: ["model_owner"] }] });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  });

  it("shows every model returned by the API, with owner names", async () => {
    renderModelList();
    expect(await screen.findByText("Credit Scoring Model")).toBeInTheDocument();
    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
    expect(screen.getByText("Churn Prediction Model")).toBeInTheDocument();
    expect(await screen.findAllByText("Sara Khan")).toHaveLength(3);
    expect(screen.getByText("3 models")).toBeInTheDocument();
  });

  it("sends the typed search to the server as ?q= (debounced)", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.type(screen.getByLabelText("Search by name, purpose or owner"), "churn");

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("/models", expect.objectContaining({ params: expect.objectContaining({ q: "churn" }) })),
    );
    await waitFor(() => expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument());
    expect(screen.getByText("Churn Prediction Model")).toBeInTheDocument();
  });

  it("sends the status filter to the server", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.selectOptions(screen.getByLabelText("Filter by status"), "sign_off");

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith("/models", expect.objectContaining({ params: expect.objectContaining({ status: "sign_off" }) })),
    );
    await waitFor(() => expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument());
    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
  });

  it("reads filters from the URL so links like /models?status=challenge work", async () => {
    renderModelList("/models?status=challenge");
    expect(await screen.findByText("Churn Prediction Model")).toBeInTheDocument();
    expect(screen.queryByText("Fraud Detection Model")).not.toBeInTheDocument();
  });

  it("shows an empty state when nothing matches", async () => {
    renderModelList("/models?q=nothing-matches-this");
    expect(await screen.findByText("No models match these filters.")).toBeInTheDocument();
  });

  it("disables registration for users without the Model Owner role", async () => {
    renderModelList();
    await screen.findByText("Credit Scoring Model");
    expect(screen.getByRole("button", { name: /register model/i })).toBeDisabled();
  });
});
