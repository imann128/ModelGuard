import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricChart } from "../MetricChart";
import type { Metric } from "../../api/client";

// MetricChart draws FR7's monitoring chart. The rule that matters most is
// which points are marked as breaching: it must match the backend's alert
// rule (services/drift.py), where reaching the threshold counts as a breach,
// "higher is worse" for PSI/backtest and "lower is worse" for AUC/KS/Gini.

function metric(id: string, value: number, day: number): Metric {
  return {
    id,
    model_id: "m1",
    metric_type: "psi",
    value,
    details: null,
    computed_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`,
  };
}

const BREACH_COLOUR = "#a3243b";

function circles(container: HTMLElement) {
  return Array.from(container.querySelectorAll("circle"));
}

function breachingValues(container: HTMLElement) {
  return circles(container)
    .filter((c) => c.getAttribute("fill") === BREACH_COLOUR)
    .map((c) => c.querySelector("title")!.textContent!.split(": ")[1]);
}

describe("MetricChart", () => {
  it("shows an empty-state message instead of a chart when there are no points", () => {
    const { container } = render(<MetricChart points={[]} threshold={0.2} higherIsWorse label="PSI" />);
    expect(screen.getByText("No PSI values recorded for this model yet.")).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("draws one marker per reading and labels the first and last dates", () => {
    const points = [metric("a", 0.05, 1), metric("b", 0.08, 2), metric("c", 0.12, 3)];
    const { container } = render(<MetricChart points={points} threshold={null} higherIsWorse label="PSI" />);
    expect(circles(container)).toHaveLength(3);
    expect(screen.getByText("2026-12-01")).toBeInTheDocument();
    expect(screen.getByText("2026-12-03")).toBeInTheDocument();
  });

  it("draws a dashed threshold line and legend entry only when a threshold applies", () => {
    const points = [metric("a", 0.05, 1), metric("b", 0.08, 2)];

    const withLine = render(<MetricChart points={points} threshold={0.2} higherIsWorse label="PSI" />);
    expect(withLine.container.querySelector("line[stroke-dasharray]")).not.toBeNull();
    expect(screen.getByText("Alert threshold")).toBeInTheDocument();
    withLine.unmount();

    const without = render(<MetricChart points={points} threshold={null} higherIsWorse label="PSI" />);
    expect(without.container.querySelector("line[stroke-dasharray]")).toBeNull();
    expect(screen.queryByText("Alert threshold")).not.toBeInTheDocument();
  });

  it("marks values at or above the threshold when higher is worse (PSI)", () => {
    const points = [metric("a", 0.1, 1), metric("b", 0.2, 2), metric("c", 0.35, 3)];
    const { container } = render(<MetricChart points={points} threshold={0.2} higherIsWorse label="PSI" />);
    // 0.2 equals the threshold: it counts as a breach, same as the backend.
    expect(breachingValues(container)).toEqual(["0.200", "0.350"]);
  });

  it("marks values at or below the threshold when lower is worse (AUC)", () => {
    const points = [metric("a", 0.82, 1), metric("b", 0.7, 2), metric("c", 0.64, 3)];
    const { container } = render(<MetricChart points={points} threshold={0.7} higherIsWorse={false} label="AUC" />);
    expect(breachingValues(container)).toEqual(["0.700", "0.640"]);
  });

  it("marks nothing as breaching when there is no threshold", () => {
    const points = [metric("a", 0.9, 1), metric("b", 5, 2)];
    const { container } = render(<MetricChart points={points} threshold={null} higherIsWorse label="PSI" />);
    expect(breachingValues(container)).toEqual([]);
  });

  it("summarises the chart for screen readers, including how many readings breach", () => {
    const points = [metric("a", 0.1, 1), metric("b", 0.25, 2), metric("c", 0.3, 3)];
    render(<MetricChart points={points} threshold={0.1 + 0.2} higherIsWorse label="PSI" />);
    // 0.1 + 0.2 is 0.30000000000000004 in floating point: the summary must
    // show it rounded, not the raw float.
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "PSI over 3 readings. Latest 0.300, threshold 0.300. 0 readings at or beyond the threshold.",
    );
  });

  it("uses singular wording for a single reading and a single breach", () => {
    render(<MetricChart points={[metric("a", 0.4, 1)]} threshold={0.2} higherIsWorse label="PSI" />);
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "PSI over 1 reading. Latest 0.400, threshold 0.200. 1 reading at or beyond the threshold.",
    );
  });

  it.each([
    ["a single reading", [metric("a", 0.4, 1)]],
    ["a perfectly flat series", [metric("a", 0.5, 1), metric("b", 0.5, 2), metric("c", 0.5, 3)]],
  ])("never produces NaN coordinates for %s", (_name, points) => {
    const { container } = render(<MetricChart points={points} threshold={null} higherIsWorse label="PSI" />);
    expect(container.querySelector("svg")!.innerHTML).not.toContain("NaN");
  });
});
