import type { Metric } from "../api/client";
import { formatDate } from "../lib/format";

/**
 * Line chart for one metric over time, drawn as plain SVG (no chart
 * library), with the effective alert threshold as a dashed red line and
 * breaching points marked. A text summary is exposed to screen readers.
 */
export function MetricChart({
  points,
  threshold,
  higherIsWorse,
  label,
}: {
  points: Metric[];
  threshold: number | null;
  higherIsWorse: boolean;
  label: string;
}) {
  if (points.length === 0) {
    return <p className="muted">No {label} values recorded for this model yet.</p>;
  }
  const W = 640;
  const H = 240;
  const pad = { l: 46, r: 14, t: 14, b: 30 };
  const values = points.map((p) => p.value);
  const all = threshold != null ? [...values, threshold] : values;
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 1e-9) {
    lo -= 0.05;
    hi += 0.05;
  }
  const span = hi - lo;
  lo -= span * 0.1;
  hi += span * 0.1;
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  // Same rule as the backend drift alerts (services/drift.py): reaching the
  // threshold counts as a breach.
  const breach = (v: number) => threshold != null && (higherIsWorse ? v >= threshold : v <= threshold);
  const ticks = [lo, lo + (hi - lo) / 2, hi];
  const latest = points[points.length - 1]!;
  const breachCount = values.filter(breach).length;
  // Screen-reader summary. The threshold is formatted the same way as the
  // values (a raw float like 0.30000000000000004 was read out before), and
  // the number of breaching readings is announced, since the red markers
  // that show it visually say nothing to a screen reader.
  const summary =
    `${label} over ${points.length} reading${points.length === 1 ? "" : "s"}. Latest ${latest.value.toFixed(3)}` +
    (threshold != null
      ? `, threshold ${threshold.toFixed(3)}. ${breachCount} reading${breachCount === 1 ? "" : "s"} at or beyond the threshold.`
      : ".");

  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgba(91,0,21,.12)" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end">{t.toFixed(2)}</text>
          </g>
        ))}
        {threshold != null && (
          <line x1={pad.l} x2={W - pad.r} y1={y(threshold)} y2={y(threshold)} stroke="#a3243b" strokeDasharray="6 5" strokeWidth="1.5" />
        )}
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
          fill="none"
          stroke="#5b0015"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        {points.map((p, i) => (
          <circle key={p.id} cx={x(i)} cy={y(p.value)} r={breach(p.value) ? 5 : 3.5} fill={breach(p.value) ? "#a3243b" : "#5b0015"}>
            <title>{`${formatDate(p.computed_at)}: ${p.value.toFixed(3)}`}</title>
          </circle>
        ))}
        <text x={pad.l} y={H - 8}>{formatDate(points[0]!.computed_at)}</text>
        <text x={W - pad.r} y={H - 8} textAnchor="end">{formatDate(latest.computed_at)}</text>
      </svg>
      <div className="legend">
        <span>Recorded value</span>
        {threshold != null && <span className="th">Alert threshold</span>}
      </div>
    </div>
  );
}
