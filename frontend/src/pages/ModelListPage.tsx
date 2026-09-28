import { useEffect, useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, downloadFile, type ModelRecord } from "../api/client";
import { StatusBadge } from "../components/StatusBadge";
import { GlassCard } from "../components/GlassCard";
import { Breadcrumb } from "../components/Breadcrumb";
import { useAuth } from "../auth/AuthContext";

type StatusFilter = "all" | ModelRecord["status"];
type TierFilter = "all" | ModelRecord["tier"];

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "challenge", label: "Challenge" },
  { value: "sign_off", label: "Signed off" },
];

const TIER_OPTIONS: { value: TierFilter; label: string }[] = [
  { value: "all", label: "All tiers" },
  { value: "tier_1", label: "Tier 1" },
  { value: "tier_2", label: "Tier 2" },
  { value: "tier_3", label: "Tier 3" },
];

export function ModelListPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [models, setModels] = useState<ModelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [downloadingSummary, setDownloadingSummary] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");

  const downloadPortfolioSummary = async () => {
    setDownloadError(null);
    setDownloadingSummary(true);
    try {
      await downloadFile("/reports/portfolio-summary", "modelguard-portfolio-summary.xlsx");
    } catch {
      setDownloadError("Couldn't download the portfolio summary. Try again.");
    } finally {
      setDownloadingSummary(false);
    }
  };

  const load = () => {
    setLoading(true);
    api
      .get<ModelRecord[]>("/models")
      .then((res) => setModels(res.data))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const isOwner = user?.roles.includes("model_owner");

  const counts = useMemo(() => {
    const c = { sign_off: 0, under_review: 0, challenge: 0, submitted: 0 };
    for (const m of models) c[m.status]++;
    return c;
  }, [models]);

  // Client-side only: filters the page of models already fetched from
  // GET /models, not a server-side query. Fine for the inventory sizes
  // this build has been exercised against; if the model count grows past
  // what one page returns (see api/pagination.py, 1-500, default 100),
  // this stops being "search my models" and starts silently only
  // searching the first page. That's a real limit, not a bug to hide:
  // filtering more than one page needs query params on GET /models,
  // which the backend doesn't expose yet.
  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return models.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (tierFilter !== "all" && m.tier !== tierFilter) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.purpose.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [models, searchQuery, statusFilter, tierFilter]);

  const filtersActive = searchQuery.trim() !== "" || statusFilter !== "all" || tierFilter !== "all";

  return (
    <div className="flex flex-col gap-7">
      <div>
        <Breadcrumb items={[{ label: "Models" }]} />
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs text-gold uppercase tracking-[0.08em] m-0 mb-1">Governance</p>
            <h1 className="font-serif text-[22px] sm:text-[26px] font-semibold m-0 text-cream leading-[1.3]">
              Model Inventory
            </h1>
          </div>
          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              onClick={downloadPortfolioSummary}
              disabled={downloadingSummary}
              className="btn-stamped flex items-center gap-1.5 text-[13px] font-bold tracking-[0.04em] uppercase border-2 rounded-[2px] px-4 py-2.5 cursor-pointer disabled:opacity-40"
              style={{ background: "transparent", color: "#ECF5E2", borderColor: "rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 4px 4px 0px" }}
            >
              {downloadingSummary ? "Preparing..." : "Portfolio Summary (.xlsx)"}
            </button>
            {isOwner && (
              <button
                onClick={() => setShowForm((s) => !s)}
                className="btn-stamped flex items-center gap-1.5 bg-gold text-void text-[13px] font-bold tracking-[0.04em] uppercase border-2 border-void rounded-[2px] px-4 py-2.5 cursor-pointer"
                style={{ boxShadow: "#291100 4px 4px 0px" }}
              >
                {showForm ? "Cancel" : (
                  <>
                    <span className="text-base leading-none">+</span> Register Model
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {downloadError && (
        <div
          className="text-sm rounded px-3 py-2 border"
          style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
        >
          {downloadError}
        </div>
      )}

      {!loading && models.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <StatTile label="Models" value={models.length} />
          <StatTile label="Signed Off" value={counts.sign_off} accent="gold" />
          <StatTile label="Under Review" value={counts.under_review} />
          <StatTile label="Needs Attention" value={counts.challenge} accent="danger" />
        </div>
      )}

      {!loading && models.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or purpose"
            aria-label="Search models"
            className="w-full sm:w-64 rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
            style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter by status"
            className="rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
            style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} style={{ color: "#000" }}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as TierFilter)}
            aria-label="Filter by tier"
            className="rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
            style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
          >
            {TIER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} style={{ color: "#000" }}>
                {o.label}
              </option>
            ))}
          </select>
          {filtersActive && (
            <button
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("all");
                setTierFilter("all");
              }}
              className="text-[12.5px] underline cursor-pointer self-start sm:self-auto"
              style={{ color: "rgba(236, 245, 226, 0.65)" }}
            >
              Clear filters
            </button>
          )}
          {filtersActive && (
            <span className="text-[12.5px]" style={{ color: "rgba(236, 245, 226, 0.55)" }}>
              Showing {filteredModels.length} of {models.length}
            </span>
          )}
        </div>
      )}

      {showForm && (
        <RegisterModelForm
          onCreated={(model) => {
            setShowForm(false);
            navigate(`/models/${model.id}`);
          }}
        />
      )}

      {loading ? (
        <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
          Loading...
        </p>
      ) : models.length === 0 ? (
        <GlassCard className="py-12 text-center" style={{ borderStyle: "dashed" }}>
          <div
            className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full text-gold"
            style={{ background: "rgba(212, 192, 77, 0.15)" }}
          >
            ◇
          </div>
          <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.8)" }}>
            No models registered yet.
          </p>
          <p className="text-xs mt-1" style={{ color: "rgba(236, 245, 226, 0.55)" }}>
            {isOwner ? "Register your first one above to kick off the workflow." : "Check back once a model owner has registered one."}
          </p>
        </GlassCard>
      ) : filteredModels.length === 0 ? (
        <GlassCard className="py-12 text-center" style={{ borderStyle: "dashed" }}>
          <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.8)" }}>
            No models match these filters.
          </p>
          <button
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
              setTierFilter("all");
            }}
            className="text-xs mt-1.5 underline cursor-pointer"
            style={{ color: "rgba(236, 245, 226, 0.65)" }}
          >
            Clear filters
          </button>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden">
          {filteredModels.map((m) => (
            <Link
              key={m.id}
              to={`/models/${m.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between px-[18px] sm:px-[22px] py-[18px] gap-2.5 sm:gap-4 cursor-pointer transition-colors last:border-b-0 hover:bg-white/5"
              style={{ borderBottom: "1px solid rgba(236, 245, 226, 0.12)" }}
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[14.5px] text-cream leading-[1.4]">{m.name}</div>
                <div className="text-[13px] mt-1.5 leading-[1.4]" style={{ color: "rgba(236, 245, 226, 0.8)" }}>
                  {m.purpose}
                </div>
              </div>
              {/* Below sm, tier + status drop to their own row instead of
                  squeezing into a narrow right-hand column beside a
                  wrapping title, since that read as cramped on a phone. */}
              <div className="flex items-center gap-[18px] shrink-0">
                <span
                  className="text-[11.5px] uppercase tracking-[0.05em] whitespace-nowrap"
                  style={{ color: "rgba(236, 245, 226, 0.78)" }}
                >
                  {m.tier.replace("_", " ")}
                </span>
                <StatusBadge status={m.status} />
              </div>
            </Link>
          ))}
        </GlassCard>
      )}
    </div>
  );
}

function RegisterModelForm({ onCreated }: { onCreated: (m: ModelRecord) => void }) {
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [methodology, setMethodology] = useState("");
  const [dataLineage, setDataLineage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.post<ModelRecord>("/models", {
        name,
        purpose,
        methodology,
        data_lineage: dataLineage,
      });
      onCreated(res.data);
    } catch {
      setError("Could not register model.");
    }
  };

  return (
    <GlassCard as="form" onSubmit={submit} className="p-6 flex flex-col gap-3">
      {error && (
        <div
          className="text-sm rounded px-3 py-2 border"
          style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
        >
          {error}
        </div>
      )}
      <Field label="Name" value={name} onChange={setName} required />
      <Field label="Purpose" value={purpose} onChange={setPurpose} required textarea />
      <Field label="Methodology" value={methodology} onChange={setMethodology} required textarea />
      <Field label="Data lineage" value={dataLineage} onChange={setDataLineage} textarea />
      <button
        className="btn-stamped self-start bg-gold text-void text-[13px] font-bold tracking-[0.04em] uppercase border-2 border-void rounded-[2px] px-4 py-2.5 cursor-pointer"
        style={{ boxShadow: "#291100 4px 4px 0px" }}
      >
        Register
      </button>
    </GlassCard>
  );
}

function Field({
  label,
  value,
  onChange,
  required,
  textarea,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  textarea?: boolean;
}) {
  // Accessibility fix, same issue and same fix as LoginPage.tsx's own
  // Field component: a bare <label>/<input> pair with no htmlFor/id has no
  // programmatic association, so a screen reader (and Testing Library's
  // getByLabelText, which mirrors that resolution) can't connect this
  // label to its control.
  const id = useId();
  const shared = "w-full rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold";
  const style = { background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" };
  return (
    <div className="flex flex-col gap-[5px]">
      <label htmlFor={id} className="text-[12.5px] font-semibold tracking-wide" style={{ color: "rgba(236, 245, 226, 0.85)" }}>
        {label}
      </label>
      {textarea ? (
        <textarea id={id} required={required} value={value} onChange={(e) => onChange(e.target.value)} className={shared} style={style} rows={2} />
      ) : (
        <input id={id} required={required} value={value} onChange={(e) => onChange(e.target.value)} className={shared} style={style} />
      )}
    </div>
  );
}

/**
 * A small orientation beat: the count row a person actually wants before
 * scanning the raw table, not just a bare list dropped on the page. Real
 * aggregated data from what's already fetched, not a fabricated metric.
 */
function StatTile({ label, value, accent }: { label: string; value: number; accent?: "gold" | "danger" }) {
  const color = accent === "gold" ? "#D4C04D" : accent === "danger" && value > 0 ? "var(--color-danger)" : "#ECF5E2";
  return (
    <div
      className="rounded-md px-4 py-3 min-w-[110px] transition-transform hover:-translate-y-0.5"
      style={{ background: "rgba(236, 245, 226, 0.08)", border: "1px solid rgba(236, 245, 226, 0.15)" }}
    >
      <div className="font-serif text-2xl font-semibold leading-none" style={{ color }}>
        {value}
      </div>
      <div className="text-[10.5px] uppercase tracking-[0.05em] mt-1.5" style={{ color: "rgba(236, 245, 226, 0.6)" }}>
        {label}
      </div>
    </div>
  );
}
