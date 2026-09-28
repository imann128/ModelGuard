import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EffectiveThreshold, Metric, MetricType } from "../api/client";

// Mirrors backend app/services/drift.py's _HIGHER_IS_WORSE table exactly:
// this is presentational only (which side of the threshold line is
// "breached", for dot coloring), never a decision that fires a
// notification, but it must still agree with the backend's table or the
// chart would color a point as safe/breached opposite to what actually
// alerted. If you add a metric type on the backend, add it here too.
const HIGHER_IS_WORSE: Record<MetricType, boolean> = {
  psi: true,
  backtest: true,
  auc: false,
  gini: false,
  ks: false,
};

const METRIC_LABELS: Record<MetricType, string> = {
  psi: "PSI",
  ks: "KS",
  auc: "AUC",
  gini: "Gini",
  backtest: "Backtest (Brier score)",
};

// Redesign palette: gold for the single data series (no legend box needed
// for one series, since the tile's own heading names it); the threshold line is
// the second "series" so it gets a compact inline key, matching the
// mockup's legend row exactly (solid gold swatch / dashed pink swatch /
// hollow ring swatch).
const SERIES_COLOR = "#D4C04D";
const THRESHOLD_COLOR = "#FF8A8A";
const BREACH_COLOR = "#FF8A8A";
const BREACH_BADGE_BG = "#C0392B";

function isBreached(value: number, threshold: number | null, metricType: MetricType): boolean {
  if (threshold === null) return false;
  return HIGHER_IS_WORSE[metricType] ? value >= threshold : value <= threshold;
}

function formatValue(v: number): string {
  // Proportional, compact: these are small decimals (0-1 range) or PSI
  // values rarely above a few, so 3 significant decimals reads cleanly
  // without the false precision of more.
  return v.toFixed(3);
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function MetricChart({
  metricType,
  data,
  threshold,
}: {
  metricType: MetricType;
  data: Metric[];
  threshold: EffectiveThreshold | undefined;
}) {
  const sorted = [...data].sort(
    (a, b) => new Date(a.computed_at).getTime() - new Date(b.computed_at).getTime(),
  );
  const latest = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];
  const thresholdValue = threshold?.source !== "none" ? (threshold?.threshold ?? null) : null;
  const latestBreached = latest ? isBreached(latest.value, thresholdValue, metricType) : false;

  const chartData = sorted.map((m) => ({
    date: formatDate(m.computed_at),
    value: m.value,
    breached: isBreached(m.value, thresholdValue, metricType),
  }));

  const delta = latest && previous ? latest.value - previous.value : null;
  // "Up is good" depends on direction: for higher-is-worse metrics, a drop
  // is the improvement.
  const deltaIsGood =
    delta === null ? null : HIGHER_IS_WORSE[metricType] ? delta < 0 : delta > 0;

  return (
    <div className="rounded-md p-[18px]" style={{ background: "rgba(236, 245, 226, 0.1)", border: "1px solid rgba(236, 245, 226, 0.2)" }}>
      <div className="flex items-start justify-between mb-1.5">
        <h3 className="text-[13px] font-bold uppercase tracking-[0.04em] m-0" style={{ color: "rgba(236, 245, 226, 0.85)" }}>
          {METRIC_LABELS[metricType]}
        </h3>
        {latestBreached && (
          <span
            className="text-[10.5px] font-bold uppercase tracking-[0.04em] rounded-[3px] px-2 py-0.5 text-white shrink-0"
            style={{ background: BREACH_BADGE_BG }}
          >
            Breach
          </span>
        )}
      </div>

      {latest ? (
        <>
          <div className="flex items-baseline gap-2 mb-2.5">
            <span className="text-[26px] font-semibold text-cream">{formatValue(latest.value)}</span>
            {delta !== null && (
              <span
                className="text-xs font-semibold"
                style={{
                  color:
                    deltaIsGood === null
                      ? "rgba(236, 245, 226, 0.6)"
                      : deltaIsGood
                        ? "var(--color-success)"
                        : "var(--color-danger)",
                }}
              >
                {delta >= 0 ? "+" : ""}
                {formatValue(delta)} vs prior
              </span>
            )}
          </div>

          {/* Compact inline key: two "series" (the metric line, the
              threshold line) means a legend is required. */}
          <div className="flex items-center gap-3.5 text-[11px] mb-2" style={{ color: "rgba(236, 245, 226, 0.75)" }}>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3" style={{ backgroundColor: SERIES_COLOR }} />
              {METRIC_LABELS[metricType]}
            </span>
            {thresholdValue !== null && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0 w-3" style={{ borderTop: `1.5px dashed ${THRESHOLD_COLOR}` }} />
                  Threshold
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ border: `1.5px solid ${THRESHOLD_COLOR}` }}
                  />
                  Breach
                </span>
              </>
            )}
          </div>

          <div className="h-40 -ml-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="rgba(236, 245, 226, 0.12)" strokeWidth={1} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: "rgba(236, 245, 226, 0.55)" }}
                  axisLine={{ stroke: "rgba(236, 245, 226, 0.2)" }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "rgba(236, 245, 226, 0.55)" }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                {thresholdValue !== null && (
                  <ReferenceLine
                    y={thresholdValue}
                    stroke={THRESHOLD_COLOR}
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                )}
                <Tooltip
                  formatter={(value) => [formatValue(Number(value)), METRIC_LABELS[metricType]]}
                  labelStyle={{ color: "#ECF5E2", fontSize: 12 }}
                  contentStyle={{
                    fontSize: 12,
                    borderRadius: 6,
                    background: "rgba(20, 15, 10, 0.92)",
                    borderColor: "rgba(236, 245, 226, 0.2)",
                  }}
                  itemStyle={{ color: "#ECF5E2" }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke={SERIES_COLOR}
                  strokeWidth={2}
                  dot={(props: { cx?: number; cy?: number; payload?: { breached?: boolean } }) => {
                    const { cx, cy, payload } = props;
                    if (cx === undefined || cy === undefined) return <g />;
                    return payload?.breached ? (
                      <circle
                        key={`dot-${cx}-${cy}`}
                        cx={cx}
                        cy={cy}
                        r={6}
                        fill="rgba(192, 57, 43, 0.25)"
                        stroke={BREACH_COLOR}
                        strokeWidth={2}
                      />
                    ) : (
                      <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={4} fill={SERIES_COLOR} stroke="#291100" strokeWidth={1} />
                    );
                  }}
                  activeDot={{ r: 5, stroke: "#291100", strokeWidth: 1 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : (
        <p className="text-sm py-8 text-center" style={{ color: "rgba(236, 245, 226, 0.5)" }}>
          Not monitored yet. No data ingested.
        </p>
      )}
    </div>
  );
}
