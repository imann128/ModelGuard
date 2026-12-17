import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  api,
  downloadFile,
  errorMessage,
  type AuditEntry,
  type EffectiveThreshold,
  type Finding,
  type Metric,
  type MetricType,
  type ModelRecord,
} from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useBreadcrumb } from "../components/Breadcrumb";
import { DocumentsSection } from "../components/DocumentsSection";
import { Field } from "../components/Field";
import { MetricChart } from "../components/MetricChart";
import { Modal } from "../components/Modal";
import { FindingStatusBadge, StatusBadge, TierBadge } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import { describeAction, formatDate, formatDateTime, isDueSoon, tierLabel } from "../lib/format";
import { useDirectory } from "../lib/useDirectory";
import { usePageTitle } from "../lib/usePageTitle";

const METRICS: { key: MetricType; label: string; higherIsWorse: boolean }[] = [
  { key: "psi", label: "PSI", higherIsWorse: true },
  { key: "ks", label: "KS", higherIsWorse: false },
  { key: "auc", label: "AUC", higherIsWorse: false },
  { key: "gini", label: "Gini", higherIsWorse: false },
  { key: "backtest", label: "Backtest (Brier)", higherIsWorse: true },
];

const STEPS = ["submitted", "under_review", "challenge", "sign_off"] as const;
const STEP_LABELS = ["Submitted", "Under review", "Challenge", "Signed off"];
const TABS = ["overview", "monitoring", "findings", "documents", "audit"] as const;
type Tab = (typeof TABS)[number];

type Action = {
  key: "submit-to-review" | "challenge" | "respond" | "sign-off";
  label: string;
  title: string;
  text: string;
  noteLabel: string;
  required: boolean;
  allowed: boolean;
  why: string;
};

export function ModelDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const { users, nameOf } = useDirectory();
  const toast = useToast();

  const [model, setModel] = useState<ModelRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [thresholds, setThresholds] = useState<EffectiveThreshold[]>([]);
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [tab, setTab] = useState<Tab>("monitoring");
  const [metric, setMetric] = useState<MetricType>("psi");

  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [tierOpen, setTierOpen] = useState(false);
  const [tierForm, setTierForm] = useState({ tier: "", rationale: "" });
  const [tierErrors, setTierErrors] = useState<{ tier?: string; rationale?: string; server?: string }>({});

  const [findingOpen, setFindingOpen] = useState(false);
  const [findingForm, setFindingForm] = useState({ description: "", due_date: "", assigned_to: "" });
  const [findingErrors, setFindingErrors] = useState<{ description?: string; server?: string }>({});

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", purpose: "", methodology: "", data_lineage: "" });
  const [editErrors, setEditErrors] = useState<{ name?: string; purpose?: string; methodology?: string; server?: string }>({});

  const [thresholdOpen, setThresholdOpen] = useState(false);
  const [thresholdForm, setThresholdForm] = useState({ threshold: "", rationale: "" });
  const [thresholdErrors, setThresholdErrors] = useState<{ threshold?: string; rationale?: string; server?: string }>({});

  usePageTitle(model?.name ?? "Model");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Models", to: "/models" }, { label: model?.name ?? "Model" }]);

  const load = useCallback(async () => {
    try {
      const [m, f, met, th, h] = await Promise.all([
        api.get<ModelRecord>(`/models/${id}`),
        api.get<Finding[]>(`/models/${id}/findings`),
        api.get<Metric[]>(`/models/${id}/metrics`, { params: { limit: 500 } }),
        api.get<EffectiveThreshold[]>(`/models/${id}/drift-thresholds/effective`),
        api.get<AuditEntry[]>("/audit-log", { params: { model_id: id, limit: 100 } }),
      ]);
      setModel(m.data);
      setFindings(f.data);
      setMetrics(met.data);
      setThresholds(th.data);
      setHistory(h.data);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 422) setNotFound(true);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (notFound) {
    return (
      <div className="panel">
        <h1>Model not found</h1>
        <p className="muted">It may have been removed or the link is wrong.</p>
        <Link className="btn btn-primary" to="/models">Back to the inventory</Link>
      </div>
    );
  }
  if (!model || !user) return <p className="loading" role="status">Loading model...</p>;

  const roles = user.roles;
  const isOwner = model.owner_id === user.id;
  const isAssignedValidator = model.assigned_validator_id === user.id;
  const actions: Action[] = [];
  if (model.status === "submitted") {
    const allowed = roles.includes("validator") && !isOwner;
    actions.push({
      key: "submit-to-review", label: "Start review", title: "Start independent review",
      text: "You become this model's assigned validator. The owner is notified.", noteLabel: "Comment (optional)", required: false,
      allowed, why: isOwner ? "You own this model, so you cannot validate it." : "Only a Validator can do this.",
    });
  }
  if (model.status === "under_review") {
    actions.push({
      key: "challenge", label: "Raise challenge", title: "Raise a challenge",
      text: "The reason becomes a finding assigned to the model owner.", noteLabel: "Reason *", required: true,
      allowed: isAssignedValidator, why: "Only the validator assigned to this model can do this.",
    });
    actions.push({
      key: "sign-off", label: "Sign off", title: "Sign off this model",
      text: "Final approval. This is recorded in the audit trail and cannot be undone.", noteLabel: "Comment (optional)", required: false,
      allowed: roles.includes("mrm_committee"), why: "Only the MRM Committee can do this.",
    });
  }
  if (model.status === "challenge") {
    actions.push({
      key: "respond", label: "Respond to challenge", title: "Respond to the challenge",
      text: "The model goes back to Under review and the open finding moves to In remediation.", noteLabel: "Response *", required: true,
      allowed: isOwner, why: "Only the model's owner can do this.",
    });
  }

  const openAction = (a: Action) => {
    setAction(a);
    setNote("");
    setNoteError(null);
    setActionError(null);
  };

  const runAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!action) return;
    if (action.required && !note.trim()) {
      setNoteError("This field is required for this action.");
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const body = action.key === "challenge" ? { reason: note.trim() } : { note: note.trim() };
      await api.post(`/models/${id}/workflow/${action.key}`, body);
      toast(`${action.label}: done.`);
      setAction(null);
      await load();
    } catch (err) {
      setActionError(errorMessage(err, "That action isn't allowed right now."));
    } finally {
      setBusy(false);
    }
  };

  const saveTier = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof tierErrors = {};
    if (!tierForm.tier) errs.tier = "Choose a tier.";
    if (!tierForm.rationale.trim()) errs.rationale = "A rationale is required.";
    setTierErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api.patch(`/models/${id}/tier`, { tier: tierForm.tier, rationale: tierForm.rationale.trim() });
      toast(`Tier set to ${tierLabel(tierForm.tier)}.`);
      setTierOpen(false);
      await load();
    } catch (err) {
      setTierErrors({ server: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof editErrors = {};
    if (editForm.name.trim().length < 3) errs.name = "Model name needs at least 3 characters.";
    if (!editForm.purpose.trim()) errs.purpose = "Purpose is required.";
    if (!editForm.methodology.trim()) errs.methodology = "Methodology is required.";
    setEditErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api.patch(`/models/${id}`, {
        name: editForm.name.trim(),
        purpose: editForm.purpose.trim(),
        methodology: editForm.methodology.trim(),
        data_lineage: editForm.data_lineage.trim(),
      });
      toast("Model details saved.");
      setEditOpen(false);
      await load();
    } catch (err) {
      setEditErrors({ server: errorMessage(err, "Couldn't save the changes.") });
    } finally {
      setBusy(false);
    }
  };

  const saveFinding = async (e: FormEvent) => {
    e.preventDefault();
    if (!findingForm.description.trim()) {
      setFindingErrors({ description: "Describe the finding." });
      return;
    }
    setBusy(true);
    try {
      await api.post(`/models/${id}/findings`, {
        description: findingForm.description.trim(),
        assigned_to: findingForm.assigned_to || model.owner_id,
        due_date: findingForm.due_date || null,
      });
      toast("Finding recorded.");
      setFindingOpen(false);
      await load();
    } catch (err) {
      setFindingErrors({ server: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const saveThreshold = async (e: FormEvent) => {
    e.preventDefault();
    const value = Number(thresholdForm.threshold);
    const errs: typeof thresholdErrors = {};
    if (thresholdForm.threshold === "" || Number.isNaN(value) || value < 0 || value > 10) errs.threshold = "Enter a number between 0 and 10.";
    if (!thresholdForm.rationale.trim()) errs.rationale = "A rationale is required.";
    setThresholdErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api.put(`/models/${id}/drift-thresholds`, { metric_type: metric, threshold: value, rationale: thresholdForm.rationale.trim() });
      toast("Threshold saved.");
      setThresholdOpen(false);
      await load();
    } catch (err) {
      setThresholdErrors({ server: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const updateFinding = async (f: Finding, status: Finding["status"]) => {
    try {
      await api.patch(`/findings/${f.id}/status`, { status });
      toast("Finding updated.");
      await load();
    } catch (err) {
      toast(errorMessage(err));
    }
  };

  const downloadPackage = async () => {
    try {
      await downloadFile(`/models/${id}/reports/audit-package`, "audit-package.pdf");
      toast("Audit package downloaded.");
      load();
    } catch (err) {
      toast(errorMessage(err, "Couldn't generate the PDF."));
    }
  };

  // Roving tab focus with arrow keys (WAI-ARIA tabs pattern).
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.indexOf(tab);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]!;
      setTab(next);
      document.getElementById(`t-${next}`)?.focus();
    }
  };

  const stepIndex = STEPS.indexOf(model.status);
  const selected = METRICS.find((m) => m.key === metric)!;
  const series = metrics.filter((m) => m.metric_type === metric).sort((a, b) => a.computed_at.localeCompare(b.computed_at));
  const threshold = thresholds.find((t) => t.metric_type === metric);
  const latest = series[series.length - 1];
  const breached =
    latest && threshold?.threshold != null && (selected.higherIsWorse ? latest.value >= threshold.threshold : latest.value <= threshold.threshold);
  const openFindings = findings.filter((f) => f.status !== "resolved");
  const canCreateFinding = roles.includes("validator") || roles.includes("mrm_committee");
  const canUpload = roles.some((r) => r === "model_owner" || r === "validator" || r === "mrm_committee");
  // FR2 edit window, mirrored from the API (routes/models.py): owner only,
  // while Submitted or in Challenge. The server enforces it; this explains it.
  const editableState = model.status === "submitted" || model.status === "challenge";
  const canEdit = isOwner && editableState;
  const editWhy = !isOwner
    ? "Only the model's owner can edit it."
    : "Details can only be edited while the model is Submitted or in Challenge, so a review always covers what was validated.";

  const tabButton = (key: Tab, label: string) => (
    <button
      className="tab"
      role="tab"
      id={`t-${key}`}
      aria-controls={`p-${key}`}
      aria-selected={tab === key}
      tabIndex={tab === key ? 0 : -1}
      onClick={() => setTab(key)}
      onKeyDown={onTabKey}
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="page-title">
        <div>
          <h1>{model.name}</h1>
          <div className="meta-row">
            <span className="mono muted">{model.id.slice(0, 8)}</span>
            <TierBadge tier={model.tier} />
            <StatusBadge status={model.status} />
          </div>
        </div>
        <div className="actions center-y">
          <button className="btn btn-outline" onClick={downloadPackage}>Audit package (PDF)</button>
          {actions.map((a) => (
            <button
              key={a.key}
              className="btn btn-primary"
              disabled={!a.allowed}
              title={a.allowed ? undefined : a.why}
              aria-describedby={a.allowed ? undefined : `why-${a.key}`}
              onClick={() => openAction(a)}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
      {actions.filter((a) => !a.allowed).map((a) => (
        <p key={a.key} id={`why-${a.key}`} className="note-banner">
          <strong>{a.label}:</strong> {a.why}
        </p>
      ))}

      <section className="panel" aria-label="Validation workflow">
        <span className="eyebrow flat">Validation workflow</span>
        <ol className="stepper">
          {STEPS.map((s, i) => {
            const done = model.status === "sign_off" ? true : i < stepIndex;
            const current = i === stepIndex && model.status !== "sign_off";
            return (
              <li key={s} className={`step${done ? " done" : ""}${current ? " current" : ""}`} aria-current={current ? "step" : undefined}>
                <i>{done ? "✓" : i + 1}</i>
                {STEP_LABELS[i]}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="tabs" role="tablist" aria-label="Model sections">
        {tabButton("overview", "Overview")}
        {tabButton("monitoring", "Monitoring")}
        {tabButton("findings", `Findings (${findings.length})`)}
        {tabButton("documents", "Documents")}
        {tabButton("audit", "Audit trail")}
      </div>

      <div className="detail-grid">
        <div>
          <section className="tab-panel" role="tabpanel" id="p-overview" aria-labelledby="t-overview" hidden={tab !== "overview"}>
            <div className="panel">
              <h2>Overview</h2>
              <dl className="kv">
                <dt>Purpose</dt><dd>{model.purpose}</dd>
                <dt>Methodology</dt><dd>{model.methodology}</dd>
                <dt>Data lineage</dt><dd>{model.data_lineage || "-"}</dd>
                <dt>Tier rationale</dt><dd>{model.tier_rationale || "Not recorded yet"}</dd>
                <dt>Registered</dt><dd className="mono">{formatDate(model.created_at)}</dd>
              </dl>
              {isOwner && (
                <>
                  <button
                    className="btn btn-outline btn-sm mt-14"
                    disabled={!canEdit}
                    aria-describedby={canEdit ? undefined : "edit-why"}
                    onClick={() => {
                      setEditForm({ name: model.name, purpose: model.purpose, methodology: model.methodology, data_lineage: model.data_lineage });
                      setEditErrors({});
                      setEditOpen(true);
                    }}
                  >
                    Edit details
                  </button>
                  {!canEdit && <p id="edit-why" className="muted small mt-8">{editWhy}</p>}
                </>
              )}
            </div>
          </section>

          <section className="tab-panel" role="tabpanel" id="p-monitoring" aria-labelledby="t-monitoring" hidden={tab !== "monitoring"}>
            {breached && (
              <div className="alert alert-warning show" role="alert">
                <span className="bang" aria-hidden="true">!</span>
                <span>
                  <strong>Drift alert.</strong> Latest {selected.label} is {latest!.value.toFixed(3)}, {selected.higherIsWorse ? "above" : "below"} the threshold of {threshold!.threshold}.
                </span>
              </div>
            )}
            <div className="panel">
              <div className="metric-head">
                <div className="pill-row" role="group" aria-label="Choose metric">
                  {METRICS.map((m) => (
                    <button key={m.key} className={`chip${metric === m.key ? " active" : ""}`} aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>
                      {m.label}
                    </button>
                  ))}
                </div>
                <div className="metric-latest">
                  <small className="muted">Latest {selected.label}</small>
                  <div className="value">{latest ? latest.value.toFixed(3) : "-"}</div>
                  <small className="muted">
                    {threshold?.threshold != null
                      ? `Alert ${selected.higherIsWorse ? "above" : "below"} ${threshold.threshold} (${threshold.source === "model_specific" ? "model setting" : "system default"})`
                      : "No threshold set"}
                  </small>
                </div>
              </div>
              <MetricChart points={series} threshold={threshold?.threshold ?? null} higherIsWorse={selected.higherIsWorse} label={selected.label} />
              {roles.includes("mrm_committee") && (
                <button className="btn btn-outline btn-sm mt-14" onClick={() => { setThresholdForm({ threshold: threshold?.threshold?.toString() ?? "", rationale: "" }); setThresholdErrors({}); setThresholdOpen(true); }}>
                  Set {selected.label} threshold for this model
                </button>
              )}
            </div>
          </section>

          <section className="tab-panel" role="tabpanel" id="p-findings" aria-labelledby="t-findings" hidden={tab !== "findings"}>
            <div className="panel">
              <h2>Findings for this model</h2>
              {findings.length === 0 && <p className="muted">No findings recorded.</p>}
              {findings.map((f) => (
                <div className="finding" key={f.id}>
                  <strong>{f.description}</strong>
                  <small>
                    <FindingStatusBadge status={f.status} /> · assigned to {nameOf(f.assigned_to)} · raised by {nameOf(f.created_by)}
                    {f.due_date && <> · <span className={f.status !== "resolved" && isDueSoon(f.due_date) ? "due-soon" : undefined}>due {formatDate(f.due_date)}</span></>}
                  </small>
                  <div className="table-actions mt-8">
                    {f.status === "open" && f.assigned_to === user.id && (
                      <button className="btn btn-outline btn-sm" onClick={() => updateFinding(f, "in_remediation")}>Start remediation</button>
                    )}
                    {f.status !== "resolved" && f.created_by === user.id && (
                      <button className="btn btn-outline btn-sm" onClick={() => updateFinding(f, "resolved")}>Mark resolved</button>
                    )}
                  </div>
                </div>
              ))}
              {canCreateFinding && (
                <button className="btn btn-primary btn-sm mt-8" onClick={() => { setFindingForm({ description: "", due_date: "", assigned_to: model.owner_id }); setFindingErrors({}); setFindingOpen(true); }}>
                  + Record finding
                </button>
              )}
            </div>
          </section>

          <section className="tab-panel" role="tabpanel" id="p-documents" aria-labelledby="t-documents" hidden={tab !== "documents"}>
            <DocumentsSection modelId={id} canUpload={canUpload} nameOf={nameOf} />
          </section>

          <section className="tab-panel" role="tabpanel" id="p-audit" aria-labelledby="t-audit" hidden={tab !== "audit"}>
            <div className="panel">
              <h2>Audit trail</h2>
              <p className="muted small">Append-only. The database rejects edits and deletions, and each entry is hash-chained to the one before.</p>
              <ul className="timeline">
                {history.map((h) => (
                  <li key={h.id}>
                    <time dateTime={h.created_at}>{formatDateTime(h.created_at)}</time>
                    <span>
                      <strong>{h.actor_name ?? "System"}</strong> · {describeAction(h.action)}
                      {typeof h.payload?.note === "string" && h.payload.note && <> · "{h.payload.note}"</>}
                      {typeof h.payload?.rationale === "string" && <> · "{h.payload.rationale}"</>}
                      {!!h.payload?.changes && typeof h.payload.changes === "object" && (
                        <> · changed {Object.keys(h.payload.changes as object).join(", ").replace(/_/g, " ")}</>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
        <aside>
          <div className="panel aside-panel">
            <h2>Details</h2>
            <dl className="kv">
              <dt>Owner</dt><dd>{nameOf(model.owner_id)}</dd>
              <dt>Validator</dt><dd>{nameOf(model.assigned_validator_id)}</dd>
              <dt>Risk tier</dt><dd>{tierLabel(model.tier)}</dd>
              <dt>Last updated</dt><dd className="mono">{formatDate(model.updated_at)}</dd>
            </dl>
            {roles.includes("mrm_committee") && (
              <button className="btn btn-outline btn-sm mt-14" onClick={() => { setTierForm({ tier: model.tier, rationale: "" }); setTierErrors({}); setTierOpen(true); }}>
                Assign tier
              </button>
            )}
          </div>
          <div className="panel">
            <h2>Open findings</h2>
            {openFindings.length === 0 && <p className="muted">None open.</p>}
            {openFindings.slice(0, 3).map((f) => (
              <div className="finding" key={f.id}>
                <strong>{f.description}</strong>
                <small><FindingStatusBadge status={f.status} /></small>
              </div>
            ))}
            <button className="link-btn" onClick={() => setTab("findings")}>View all →</button>
          </div>
        </aside>
      </div>

      <Modal open={!!action} title={action?.title ?? ""} onClose={() => setAction(null)} onSubmit={runAction} busy={busy}>
        <p className="muted">{action?.text}</p>
        {actionError && <div className="alert alert-danger show" role="alert">{actionError}</div>}
        <Field label={action?.noteLabel ?? "Comment"} error={noteError}>
          {(p) => <textarea {...p} rows={3} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setNoteError(null); }} />}
        </Field>
      </Modal>

      <Modal open={editOpen} title="Edit model details" onClose={() => setEditOpen(false)} onSubmit={saveEdit} submitLabel="Save changes" busy={busy}>
        <p className="muted lead-sm">Every changed field is recorded in the audit trail with its old and new value.</p>
        {editErrors.server && <div className="alert alert-danger show" role="alert">{editErrors.server}</div>}
        <Field label="Model name *" error={editErrors.name}>
          {(p) => <input {...p} maxLength={255} value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />}
        </Field>
        <Field label="Business purpose *" error={editErrors.purpose}>
          {(p) => <textarea {...p} rows={2} maxLength={2000} value={editForm.purpose} onChange={(e) => setEditForm({ ...editForm, purpose: e.target.value })} />}
        </Field>
        <Field label="Methodology *" error={editErrors.methodology}>
          {(p) => <textarea {...p} rows={2} maxLength={2000} value={editForm.methodology} onChange={(e) => setEditForm({ ...editForm, methodology: e.target.value })} />}
        </Field>
        <Field label="Data lineage">
          {(p) => <textarea {...p} rows={2} maxLength={2000} value={editForm.data_lineage} onChange={(e) => setEditForm({ ...editForm, data_lineage: e.target.value })} />}
        </Field>
      </Modal>

      <Modal open={tierOpen} title="Assign risk tier" onClose={() => setTierOpen(false)} onSubmit={saveTier} submitLabel="Save tier" busy={busy}>
        <p className="muted lead-sm">Tiering is a manual MRM Committee decision. The rationale is stored with the change in the audit trail.</p>
        {tierErrors.server && <div className="alert alert-danger show" role="alert">{tierErrors.server}</div>}
        <Field label="Tier *" error={tierErrors.tier}>
          {(p) => (
            <select {...p} value={tierForm.tier} onChange={(e) => setTierForm({ ...tierForm, tier: e.target.value })}>
              <option value="">Select tier</option>
              <option value="tier_1">Tier 1 (high materiality)</option>
              <option value="tier_2">Tier 2 (medium)</option>
              <option value="tier_3">Tier 3 (low)</option>
            </select>
          )}
        </Field>
        <Field label="Rationale *" error={tierErrors.rationale}>
          {(p) => <textarea {...p} rows={3} maxLength={2000} placeholder="Why this tier?" value={tierForm.rationale} onChange={(e) => setTierForm({ ...tierForm, rationale: e.target.value })} />}
        </Field>
      </Modal>

      <Modal open={findingOpen} title="Record a finding" onClose={() => setFindingOpen(false)} onSubmit={saveFinding} submitLabel="Record finding" busy={busy}>
        {findingErrors.server && <div className="alert alert-danger show" role="alert">{findingErrors.server}</div>}
        <Field label="Description *" error={findingErrors.description}>
          {(p) => <textarea {...p} rows={3} maxLength={2000} placeholder="What is the issue?" value={findingForm.description} onChange={(e) => setFindingForm({ ...findingForm, description: e.target.value })} />}
        </Field>
        <Field label="Assign to">
          {(p) => (
            <select {...p} value={findingForm.assigned_to} onChange={(e) => setFindingForm({ ...findingForm, assigned_to: e.target.value })}>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name}{u.id === model.owner_id ? " (owner)" : ""}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Due date">
          {(p) => <input {...p} type="date" value={findingForm.due_date} onChange={(e) => setFindingForm({ ...findingForm, due_date: e.target.value })} />}
        </Field>
      </Modal>

      <Modal open={thresholdOpen} title={`${selected.label} alert threshold`} onClose={() => setThresholdOpen(false)} onSubmit={saveThreshold} submitLabel="Save threshold" busy={busy}>
        <p className="muted lead-sm">
          Alerts fire when {selected.label} goes {selected.higherIsWorse ? "above" : "below"} this value. Overrides the system default for this model only.
        </p>
        {thresholdErrors.server && <div className="alert alert-danger show" role="alert">{thresholdErrors.server}</div>}
        <Field label="Threshold *" error={thresholdErrors.threshold}>
          {(p) => <input {...p} type="number" step="0.01" min="0" max="10" value={thresholdForm.threshold} onChange={(e) => setThresholdForm({ ...thresholdForm, threshold: e.target.value })} />}
        </Field>
        <Field label="Rationale *" error={thresholdErrors.rationale}>
          {(p) => <textarea {...p} rows={3} maxLength={2000} value={thresholdForm.rationale} onChange={(e) => setThresholdForm({ ...thresholdForm, rationale: e.target.value })} />}
        </Field>
      </Modal>
    </>
  );
}
