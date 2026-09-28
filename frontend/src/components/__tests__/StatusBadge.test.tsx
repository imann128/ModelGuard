import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBadge } from "../StatusBadge";
import type { WorkflowState } from "../../api/client";

// Real business rule this locks in: every WorkflowState the backend can
// send must render as a real, human label, not "undefined" -- a state the
// UI has no label for is a silent bug (STYLES/LABELS are plain object
// lookups, so a mismatch renders undefined rather than throwing).
const CASES: { status: WorkflowState; expectedLabel: string }[] = [
  { status: "submitted", expectedLabel: "Submitted" },
  { status: "under_review", expectedLabel: "Under Review" },
  { status: "challenge", expectedLabel: "Challenge" },
  { status: "sign_off", expectedLabel: "Signed Off" },
];

describe("StatusBadge", () => {
  it.each(CASES)("renders the correct label for status=$status", ({ status, expectedLabel }) => {
    render(<StatusBadge status={status} />);
    expect(screen.getByText(expectedLabel)).toBeInTheDocument();
  });

  it("never renders a raw/undefined value for any known WorkflowState", () => {
    for (const { status } of CASES) {
      const { unmount } = render(<StatusBadge status={status} />);
      expect(screen.queryByText("undefined")).not.toBeInTheDocument();
      unmount();
    }
  });
});
