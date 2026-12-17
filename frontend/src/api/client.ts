import axios from "axios";

// Same-origin "/api" in development (Vite proxies it, see vite.config.ts)
// and in Docker (nginx proxies it). A deployment that serves the frontend
// and API from different hosts sets VITE_API_BASE_URL at build time.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL ?? "/api" });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("mg_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Centralized 401 handling: an expired/invalid token bounces to login rather
// than leaving the UI in a half-authenticated state with silent failures.
//
// Bug found during the Weeks 11-12 usability walkthrough, fixed here: this
// used to fire on any 401, including the login request's own 401 for wrong
// credentials, causing a full-page redirect to /login on top of the /login
// page itself, which reset LoginPage's component state before its catch
// block's setError() ever rendered. The visible symptom was a login failure
// that silently reloaded the page and cleared the form instead of showing
// "Invalid email or password." Fixed by only treating a 401 as a stale-
// session bounce when it did not come from the login endpoint itself: a
// wrong-password 401 on /auth/login is an expected, handled response the
// caller's own .catch() deals with, not evidence of a stale token.
//
// /auth/mfa/verify gets the same carve-out and for the same reason: a
// wrong TOTP/recovery code is a 401 the MFA step's own form handles
// inline (show "invalid code", let them retry), not a stale-session bounce.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url as string | undefined;
    const isAuthStepRequest = url?.includes("/auth/login") || url?.includes("/auth/mfa/verify");
    if (error.response?.status === 401 && !isAuthStepRequest) {
      localStorage.removeItem("mg_token");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  },
);

// FR10 report downloads. Both report endpoints require the same bearer
// auth as everything else, so a plain `<a href="/api/...">` won't work --
// the browser navigation wouldn't carry the Authorization header, just an
// unauthenticated GET the backend would 401. Fetching as a blob through
// the same authenticated `api` client and triggering the download
// ourselves is the only way to reuse the existing auth wiring instead of
// inventing a second one (e.g. a short-lived signed URL) just for this.
export async function downloadFile(url: string, fallbackFilename: string): Promise<void> {
  const res = await api.get(url, { responseType: "blob" });
  const disposition = res.headers["content-disposition"] as string | undefined;
  const match = disposition?.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] ?? fallbackFilename;

  const blobUrl = window.URL.createObjectURL(res.data as Blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}

export type Role =
  | "model_owner"
  | "validator"
  | "mrm_committee"
  | "auditor"
  | "admin";

export type WorkflowState = "submitted" | "under_review" | "challenge" | "sign_off";

export interface User {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  is_active: boolean;
  mfa_enabled: boolean;
}

// TOTP-based MFA. See backend app/core/mfa.py / app/api/routes/auth.py for
// the enroll -> confirm -> verify lifecycle these mirror.
export interface LoginResult {
  mfa_required: boolean;
  access_token?: string;
  mfa_token?: string;
}

export interface MfaEnrollResult {
  secret: string;
  otpauth_uri: string;
  qr_code_png_base64: string;
  recovery_codes: string[];
}

// GET /api/users: names and roles only, for showing people instead of ids.
export interface DirectoryUser {
  id: string;
  name: string;
  roles: Role[];
}

export interface ModelRecord {
  id: string;
  name: string;
  owner_id: string;
  assigned_validator_id: string | null;
  purpose: string;
  methodology: string;
  data_lineage: string;
  tier: "tier_1" | "tier_2" | "tier_3";
  tier_rationale: string;
  status: WorkflowState;
  created_at: string;
  updated_at: string;
}

// FR5: the append-only document changelog. Every "edit" is a new row
// sharing document_group_id with prior versions -- see backend
// app/api/routes/documents.py's own docstring.
export interface DocumentRecord {
  id: string;
  document_group_id: string;
  model_id: string;
  file_ref: string;
  version_note: string;
  uploaded_by: string;
  created_at: string;
}

export interface Finding {
  id: string;
  model_id: string;
  description: string;
  assigned_to: string;
  created_by: string;
  status: "open" | "in_remediation" | "resolved";
  due_date: string | null;
  created_at: string;
  resolved_at: string | null;
}

// FR6/FR7: monitoring metrics and drift thresholds.
export type MetricType = "psi" | "ks" | "auc" | "gini" | "backtest";

export interface Metric {
  id: string;
  model_id: string;
  metric_type: MetricType;
  value: number;
  details: Record<string, unknown> | null;
  computed_at: string;
}

// FR12: in-app notifications.
export type NotificationType = "workflow_state_change" | "drift_alert" | "finding_due";

export interface AppNotification {
  id: string;
  type: NotificationType;
  // Shape varies by type (see backend app/services/notifications.py and
  // app/services/drift.py, the two places these get created) -- always
  // has model_id/model_name in practice, everything else is type-specific,
  // hence the loose index type rather than a discriminated union for what
  // is, today, a two-producer payload.
  payload: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

// FR11: static, hand-seeded reference table -- never a live feed, never
// editable through the app. See backend app/models/regulatory.py: every
// row must carry is_illustrative=True and map to a general theme, never a
// specific clause number, per the build spec's Section 6 content
// discipline.
export interface RegulatoryMapping {
  id: string;
  feature_or_control: string;
  clause_reference: string;
  source_standard: string;
  theme_description: string;
  is_illustrative: boolean;
  created_at: string;
}

export interface EffectiveThreshold {
  metric_type: MetricType;
  threshold: number | null;
  // "model_specific" | "system_default" | "none": see backend
  // app/services/drift.py's resolve_effective_threshold, the single
  // source of truth this value is read from.
  source: "model_specific" | "system_default" | "none";
}

// GET /api/findings: the global tracker row, names resolved server-side.
export interface FindingRow extends Finding {
  model_name: string;
  assignee_name: string;
}

// GET /api/audit-log
export interface AuditEntry {
  id: string;
  seq: number | null;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
}

// Public "Request a demo" form (POST /api/contact-requests).
export interface ContactRequest {
  id: string;
  name: string;
  email: string;
  organisation: string;
  role: string;
  message: string;
  handled: boolean;
  created_at: string;
}

/**
 * Turns an API error into one readable sentence. FastAPI returns either
 * {detail: "message"} (our own HTTPExceptions) or {detail: [{loc, msg}]}
 * (request validation, 422); both become plain text here so every form
 * shows the server's real reason instead of a generic failure.
 */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  const response = (error as { response?: { status?: number; data?: { detail?: unknown } } })?.response;
  if (!response) return "Can't reach the server. Check your connection and try again.";
  const detail = response.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) => {
        const field = Array.isArray(d.loc) ? String(d.loc[d.loc.length - 1]).replace(/_/g, " ") : "";
        const msg = (d.msg ?? "is invalid").replace(/^Value error, /, "");
        return field && field !== "body" ? `${field}: ${msg}` : msg;
      })
      .join(". ");
  }
  if (response.status === 403) return "Your role doesn't allow this action.";
  if (response.status === 429) return "Too many attempts. Please wait a moment and try again.";
  return fallback;
}
