import type { FindingRow, Role, WorkflowState } from "../api/client";

export const ROLE_LABELS: Record<Role, string> = {
  model_owner: "Model Owner",
  validator: "Validator",
  mrm_committee: "MRM Committee",
  auditor: "Auditor",
  admin: "Admin",
};

export const ALL_ROLES: Role[] = ["model_owner", "validator", "mrm_committee", "auditor", "admin"];

export const STATUS_LABELS: Record<WorkflowState, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  challenge: "Challenge",
  sign_off: "Signed off",
};

export const FINDING_STATUS_LABELS: Record<FindingRow["status"], string> = {
  open: "Open",
  in_remediation: "In remediation",
  resolved: "Resolved",
};

export function tierLabel(tier: string): string {
  return tier.replace("tier_", "Tier ");
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
}

/** True when a due date falls within the next 7 days (or is already past). */
export function isDueSoon(due: string | null): boolean {
  if (!due) return false;
  const days = (new Date(due).getTime() - Date.now()) / 86_400_000;
  return days <= 7;
}

/** "workflow_transition:under_review->challenge" -> "Workflow: Under review to Challenge" */
export function describeAction(action: string): string {
  if (action.startsWith("workflow_transition:")) {
    const [from, to] = action.slice("workflow_transition:".length).split("->");
    const label = (s: string) => STATUS_LABELS[s as WorkflowState] ?? s;
    return `Workflow: ${label(from ?? "")} to ${label(to ?? "")}`;
  }
  const words = action.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function hasRole(roles: Role[] | undefined, ...wanted: Role[]): boolean {
  return !!roles && wanted.some((r) => roles.includes(r));
}
