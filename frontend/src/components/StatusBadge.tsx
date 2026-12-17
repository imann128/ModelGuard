import type { Finding, WorkflowState } from "../api/client";
import { FINDING_STATUS_LABELS, STATUS_LABELS, tierLabel } from "../lib/format";

// Colour is never the only signal: every badge also carries its text label.
export function StatusBadge({ status }: { status: WorkflowState }) {
  return <span className={`status st-${status}`}>{STATUS_LABELS[status]}</span>;
}

export function FindingStatusBadge({ status }: { status: Finding["status"] }) {
  return <span className={`status fs-${status}`}>{FINDING_STATUS_LABELS[status]}</span>;
}

export function TierBadge({ tier }: { tier: string }) {
  return <span className="tier">{tierLabel(tier)}</span>;
}
