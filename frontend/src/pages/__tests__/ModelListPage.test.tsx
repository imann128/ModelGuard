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

function renderModelList() {
  return render(
    <MemoryRouter initialEntries={["/models"]}>
      <AuthProvider>
        <ModelListPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("ModelListPage filtering", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    localStorage.clear();
    // AuthProvider only calls GET /auth/me when a token already exists;
    // with none set, it resolves loading=false without a network call, so
    // the only api.get this page itself makes is GET /models.
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === "/models") return Promise.resolve({ data: MODELS });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
  });

  it("shows every model with no filters applied", async () => {
    renderModelList();
    expect(await screen.findByText("Credit Scoring Model")).toBeInTheDocument();
    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
    expect(screen.getByText("Churn Prediction Model")).toBeInTheDocument();
  });

  it("filters by free-text search across name and purpose", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.type(screen.getByLabelText("Search models"), "fraud");

    expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument();
    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
    expect(screen.queryByText("Churn Prediction Model")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();
  });

  it("search matches on purpose text, not just the model name", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    // "churn" appears in Churn Prediction Model's purpose text but not its
    // name -- this is the case that would break first if search regressed
    // to name-only matching.
    await user.type(screen.getByLabelText("Search models"), "churn");

    expect(screen.getByText("Churn Prediction Model")).toBeInTheDocument();
    expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument();
  });

  it("filters by workflow status", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.selectOptions(screen.getByLabelText("Filter by status"), "sign_off");

    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
    expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument();
    expect(screen.queryByText("Churn Prediction Model")).not.toBeInTheDocument();
  });

  it("filters by tier", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.selectOptions(screen.getByLabelText("Filter by tier"), "tier_2");

    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
    expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument();
    expect(screen.queryByText("Churn Prediction Model")).not.toBeInTheDocument();
  });

  it("combines search and filters (AND, not OR)", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.selectOptions(screen.getByLabelText("Filter by tier"), "tier_1");
    await user.type(screen.getByLabelText("Search models"), "churn");

    // tier_1 alone would match Credit Scoring + Churn Prediction; adding
    // the "churn" search must narrow that further to just one, not widen
    // it back out.
    expect(screen.getByText("Churn Prediction Model")).toBeInTheDocument();
    expect(screen.queryByText("Credit Scoring Model")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();
  });

  it("shows a no-match state and clears back to the full list", async () => {
    const user = userEvent.setup();
    renderModelList();
    await screen.findByText("Credit Scoring Model");

    await user.type(screen.getByLabelText("Search models"), "nonexistent model xyz");
    expect(await screen.findByText("No models match these filters.")).toBeInTheDocument();

    // Two "Clear filters" buttons render at once here: the filter bar's
    // own (shown whenever any filter is active) and the empty-state
    // card's (shown whenever the filters produce zero matches) -- either
    // one clears the same state, so click whichever comes first.
    const clearButtons = screen.getAllByRole("button", { name: /clear filters/i });
    await user.click(clearButtons[0]);

    await waitFor(() => expect(screen.getByText("Credit Scoring Model")).toBeInTheDocument());
    expect(screen.getByText("Fraud Detection Model")).toBeInTheDocument();
    expect(screen.getByText("Churn Prediction Model")).toBeInTheDocument();
  });
});
