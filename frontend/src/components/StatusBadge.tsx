import type { WorkflowState } from "../api/client";

/* Status pill colors straight from the mockup for the three states it shows
   (submitted/under_review/sign_off). "challenge" wasn't in the mockup's
   model-list/detail examples, so it reuses the same solid-red/white
   treatment the mockup already gives the Breach monitoring pill: the same
   semantic role (an active alert state), not an invented color. */
const STYLES: Record<WorkflowState, { background: string; color: string }> = {
  submitted: { background: "rgba(236, 245, 226, 0.92)", color: "#291100" },
  under_review: { background: "#FBF0D1", color: "#7A5A10" },
  challenge: { background: "#C0392B", color: "#FFFFFF" },
  sign_off: { background: "#D4C04D", color: "#291100" },
};

const LABELS: Record<WorkflowState, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  challenge: "Challenge",
  sign_off: "Signed Off",
};

export function StatusBadge({ status, size = "sm" }: { status: WorkflowState; size?: "sm" | "lg" }) {
  const padding = size === "lg" ? "6px 12px" : "5px 10px";
  return (
    <span
      className="text-[11.5px] font-bold uppercase tracking-[0.04em] rounded-[3px] whitespace-nowrap shrink-0"
      style={{ ...STYLES[status], padding }}
    >
      {LABELS[status]}
    </span>
  );
}
