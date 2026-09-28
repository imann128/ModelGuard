import { useEffect, useState } from "react";
import { api, type EffectiveThreshold, type Metric, type MetricType } from "../api/client";
import { MetricChart } from "./MetricChart";
import { GlassCard } from "./GlassCard";

const METRIC_TYPES: MetricType[] = ["psi", "ks", "auc", "gini", "backtest"];

export function MonitoringDashboard({ modelId }: { modelId: string }) {
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [thresholds, setThresholds] = useState<EffectiveThreshold[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // allSettled, not all: the threshold lookup is a secondary enhancement
    // (drawing the reference line) and must never blank out the metrics
    // themselves if it fails for any reason: a chart with no threshold
    // line is far more useful than an empty dashboard.
    Promise.allSettled([
      api.get<Metric[]>(`/models/${modelId}/metrics`),
      api.get<EffectiveThreshold[]>(`/models/${modelId}/drift-thresholds/effective`),
    ]).then(([metricsResult, thresholdsResult]) => {
      if (cancelled) return;
      if (metricsResult.status === "fulfilled") setMetrics(metricsResult.value.data);
      if (thresholdsResult.status === "fulfilled") setThresholds(thresholdsResult.value.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [modelId]);

  const hasAnyData = metrics.length > 0;

  return (
    <GlassCard className="p-[22px]">
      <h2 className="text-[15px] font-semibold text-cream m-0 mb-4">Monitoring</h2>

      {loading ? (
        <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
          Loading...
        </p>
      ) : !hasAnyData ? (
        <div className="rounded-lg py-10 text-center" style={{ border: "1px dashed rgba(236, 245, 226, 0.25)" }}>
          <div
            className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full text-gold"
            style={{ background: "rgba(212, 192, 77, 0.15)" }}
          >
            ◇
          </div>
          <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.8)" }}>
            No monitoring metrics recorded yet.
          </p>
          <p className="text-xs mt-1" style={{ color: "rgba(236, 245, 226, 0.55)" }}>
            PSI, KS, AUC, Gini, and backtest results ingested via the metrics API will appear here as
            trend charts once available.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {METRIC_TYPES.map((mt) => {
              const data = metrics.filter((m) => m.metric_type === mt);
              if (data.length === 0) return null;
              const threshold = thresholds.find((t) => t.metric_type === mt);
              return <MetricChart key={mt} metricType={mt} data={data} threshold={threshold} />;
            })}
          </div>
          {(() => {
            const missing = METRIC_TYPES.filter(
              (mt) => !metrics.some((m) => m.metric_type === mt),
            );
            if (missing.length === 0) return null;
            return (
              <p className="text-xs mt-3.5" style={{ color: "rgba(236, 245, 226, 0.55)" }}>
                Not yet monitored: {missing.map((m) => m.toUpperCase()).join(", ")}.
              </p>
            );
          })()}
        </>
      )}
    </GlassCard>
  );
}
