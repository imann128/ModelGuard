import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../../auth/AuthContext";
import { LoginPage } from "../LoginPage";
import { api } from "../../api/client";

// Mocks the same `api` axios instance AuthContext calls through, so no real
// network/backend is involved -- this is a frontend unit test, not an
// integration test against a running FastAPI server. Only the two methods
// these flows actually use are given explicit behavior per test; anything
// else called by mistake fails loudly instead of silently resolving.
vi.mock("../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../api/client")>("../../api/client");
  return {
    ...actual,
    api: { get: vi.fn(), post: vi.fn() },
  };
});

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("LoginPage / two-step MFA login", () => {
  beforeEach(() => {
    vi.mocked(api.post).mockReset();
    vi.mocked(api.get).mockReset();
    localStorage.clear();
  });

  it("logs in directly (no MFA) and stores the access token", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { mfa_required: false, access_token: "real-token-123" },
    });
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { id: "u1", name: "Test User", email: "a@b.com", roles: ["model_owner"], is_active: true, mfa_enabled: false },
    });

    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText("Email"), "a@b.com");
    await user.type(screen.getByLabelText("Password"), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => expect(localStorage.getItem("mg_token")).toBe("real-token-123"));
    // Password alone must never leave the user stuck on a code-entry
    // screen when the account has no MFA enrolled.
    expect(screen.queryByLabelText("Code")).not.toBeInTheDocument();
  });

  it("shows the MFA code step instead of logging in when the account has TOTP enabled", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { mfa_required: true, mfa_token: "pending-mfa-token" },
    });

    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText("Email"), "mfa-user@b.com");
    await user.type(screen.getByLabelText("Password"), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    // The critical thing this proves: a password-only response for an
    // MFA-enabled account must NOT store a bearer token -- see
    // backend/app/api/deps.py's purpose-claim check, which this UI
    // behavior exists alongside (a pending token is never treated as a
    // real session on either side).
    expect(await screen.findByLabelText("Code")).toBeInTheDocument();
    expect(localStorage.getItem("mg_token")).toBeNull();
  });

  it("shows an inline error on wrong credentials instead of crashing or redirecting", async () => {
    vi.mocked(api.post).mockRejectedValueOnce({
      response: { status: 401, data: { detail: "Incorrect email or password" } },
    });

    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText("Email"), "a@b.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Invalid email or password.")).toBeInTheDocument();
    expect(localStorage.getItem("mg_token")).toBeNull();
  });

  it("completes login after a correct MFA code is submitted on the second step", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { mfa_required: true, mfa_token: "pending-mfa-token" } });
    vi.mocked(api.post).mockResolvedValueOnce({ data: { access_token: "real-token-after-mfa" } });
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { id: "u1", name: "MFA User", email: "mfa@b.com", roles: ["validator"], is_active: true, mfa_enabled: true },
    });

    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText("Email"), "mfa@b.com");
    await user.type(screen.getByLabelText("Password"), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await user.type(await screen.findByLabelText("Code"), "123456");
    await user.click(screen.getByRole("button", { name: /verify code/i }));

    await waitFor(() => expect(localStorage.getItem("mg_token")).toBe("real-token-after-mfa"));
    expect(api.post).toHaveBeenCalledWith("/auth/mfa/verify", { mfa_token: "pending-mfa-token", code: "123456" });
  });
});
