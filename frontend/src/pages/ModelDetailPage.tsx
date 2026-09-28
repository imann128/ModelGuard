import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, downloadFile, type Finding, type ModelRecord } from "../api/client";
import { MonitoringDashboard } from "../components/MonitoringDashboard";
import { StatusBadge } from "../components/StatusBadge";
import { GlassCard } from "../components/GlassCard";
import { Breadcrumb } from "../components/Breadcrumb";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "../auth/AuthContext";

const STATUS_LABELS: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  challenge: "Challenge",
  sign_off: "Signed Off",
};

export function ModelDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [model, setModel] = useState<ModelRecord | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const downloadAuditPackage = async () => {
    if (!id || !model) return;
    setDownloadError(null);
    setDownloadingReport(true);
    try {
      await downloadFile(
        `/models/${id}/reports/audit-package`,
        `modelguard-audit-package-${model.name.replace(/ /g, "_")}.pdf`,
      );
    } catch {
      setDownloadError("Couldn't download the audit package. Try again.");
    } finally {
      setDownloadingReport(false);
    }
  };

  const load = async () => {
    if (!id) return;
    const [modelRes, findingsRes] = await Promise.all([
      api.get<ModelRecord>(`/models/${id}`),
      api.get<Finding[]>(`/models/${id}/findings`),
    ]);
    setModel(modelRes.data);
    setFindings(findingsRes.data);
  };

  useEffect(() => {
    load();
  }, [id]);

  const runTransition = async (action: string, body: Record<string, string>) => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/models/${id}/workflow/${action}`, body);
      setNote("");
      await load();
    } catch (e) {
      const msg =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (e as any)?.response?.data?.detail ?? "That action isn't allowed right now.";
      setError(typeof msg === "string" ? msg : "That action isn't allowed right now.");
    } finally {
      setBusy(false);
    }
  };

  // Raise Challenge and Sign Off are the two irreversible workflow actions
  // (docs/scope-cuts.md: "no confirmation dialog... a misclick still fires
  // a real transition"). The audit trail records everything after the
  // fact, but that's cold comfort for the misclick itself, so both route
  // through a confirm step instead of calling runTransition directly.
  const [pendingAction, setPendingAction] = useState<null | {
    action: string;
    body: Record<string, string>;
    title: string;
    message: string;
    confirmLabel: string;
    variant?: "default" | "danger";
  }>(null);

  const confirmPendingAction = async () => {
    if (!pendingAction) return;
    await runTransition(pendingAction.action, pendingAction.body);
    setPendingAction(null);
  };

  // FR8 findings tracker: scope-cuts.md flagged the frontend as read-only
  // despite the backend already supporting create/status-update. The
  // create endpoint (POST /api/models/{id}/findings) requires an
  // assigned_to user id, but the only user-directory endpoint is
  // admin-only (app/api/routes/admin.py's GET /users) -- a Validator
  // logging a finding has no way to look up a user id to type in. Rather
  // than build a user-search feature just for this, findings assign to
  // the model's own owner by default: that's who would remediate it in
  // the normal FR8 flow (a challenge's auto-created finding already works
  // this way per app/services/workflow.py), so it's the correct default,
  // not just the easy one.
  const [showFindingForm, setShowFindingForm] = useState(false);
  const [findingDescription, setFindingDescription] = useState("");
  const [findingBusy, setFindingBusy] = useState(false);
  const [findingError, setFindingError] = useState<string | null>(null);
  const [findingStatusBusy, setFindingStatusBusy] = useState<string | null>(null);

  const submitFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !model || !findingDescription.trim()) return;
    setFindingBusy(true);
    setFindingError(null);
    try {
      await api.post(`/models/${id}/findings`, {
        description: findingDescription,
        assigned_to: model.owner_id,
      });
      setFindingDescription("");
      setShowFindingForm(false);
      await load();
    } catch (e) {
      const msg =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (e as any)?.response?.data?.detail ?? "Couldn't log that finding.";
      setFindingError(typeof msg === "string" ? msg : "Couldn't log that finding.");
    } finally {
      setFindingBusy(false);
    }
  };

  const updateFindingStatus = async (findingId: string, status: string) => {
    setFindingStatusBusy(findingId);
    try {
      await api.patch(`/findings/${findingId}/status`, { status });
      await load();
    } catch {
      setFindingError("Couldn't update that finding's status.");
    } finally {
      setFindingStatusBusy(null);
    }
  };

  if (!model)
    return (
      <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
        Loading...
      </p>
    );

  const roles = user?.roles ?? [];
  const isAssignedValidator = user?.id === model.assigned_validator_id;
  const isOwner = user?.id === model.owner_id;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Breadcrumb items={[{ label: "Models", to: "/models" }, { label: model.name }]} />
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-gold uppercase tracking-[0.08em] m-0 mb-1">
              {model.tier.replace("_", " ")} &middot; {STATUS_LABELS[model.status]}
            </p>
            <h1 className="font-serif text-[22px] sm:text-2xl font-semibold m-0 text-cream">{model.name}</h1>
            <p className="text-sm mt-1.5" style={{ color: "rgba(236, 245, 226, 0.82)" }}>
              {model.purpose}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={downloadAuditPackage}
              disabled={downloadingReport}
              className="btn-stamped text-[12.5px] font-bold tracking-[0.04em] uppercase border-2 rounded-[2px] px-3.5 py-2 cursor-pointer disabled:opacity-40"
              style={{ background: "transparent", color: "#ECF5E2", borderColor: "rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 4px 4px 0px" }}
            >
              {downloadingReport ? "Preparing..." : "Audit Package (.pdf)"}
            </button>
            <StatusBadge status={model.status} size="lg" />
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

      {error && (
        <div
          className="text-sm rounded px-3 py-2 border"
          style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
        >
          {error}
        </div>
      )}

      {/* Two-column layout on larger screens: model facts (methodology,
          lineage, tier) live in a side rail since they're reference
          material, not the thing a returning visitor is here to act on.
          The workflow/monitoring/findings stay in the main column because
          that's where the actual work happens. Below lg it collapses to
          one column, and DOM order (no `order-*` overrides needed) keeps
          the actionable content first on a phone too, with the reference
          card following rather than pushing the actions down the page. */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start">
        <div className="flex flex-col gap-6">
          {/* Workflow actions: the backend re-checks every one of these
              server-side (app/api/deps.py); showing/hiding here is
              convenience only, never the actual security boundary. */}
          <GlassCard className="p-[22px] flex flex-col gap-3.5">
            <h2 className="text-[15px] font-semibold text-cream m-0">Workflow</h2>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note / reason (required for challenges and responses)"
              className="w-full rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
              style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
              rows={2}
            />
            <div className="flex flex-wrap gap-2.5">
              {model.status === "submitted" && roles.includes("validator") && (
                <ActionButton busy={busy} onClick={() => runTransition("submit-to-review", { note })} label="Move to Under Review" />
              )}

              {model.status === "under_review" && isAssignedValidator && (
                <ActionButton
                  busy={busy}
                  variant="danger"
                  onClick={() =>
                    setPendingAction({
                      action: "challenge",
                      body: { reason: note },
                      title: "Raise a challenge?",
                      message: "This sends the model back to its owner for a response and is recorded in the audit trail. Are you sure?",
                      confirmLabel: "Raise Challenge",
                      variant: "danger",
                    })
                  }
                  label="Raise Challenge"
                  disabled={!note.trim()}
                />
              )}

              {model.status === "under_review" && roles.includes("mrm_committee") && (
                <ActionButton
                  busy={busy}
                  variant="primary"
                  onClick={() =>
                    setPendingAction({
                      action: "sign-off",
                      body: { note },
                      title: "Sign off this model?",
                      message: "This completes validation for this model. The decision is permanent and recorded in the audit trail. Are you sure?",
                      confirmLabel: "Sign Off",
                    })
                  }
                  label="Sign Off"
                />
              )}

              {model.status === "challenge" && isOwner && (
                <ActionButton
                  busy={busy}
                  onClick={() => runTransition("respond", { note })}
                  label="Respond to Challenge"
                  disabled={!note.trim()}
                />
              )}

              {model.status === "sign_off" && (
                <span className="flex items-center gap-2 text-sm" style={{ color: "var(--color-success)" }}>
                  <span
                    className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-void"
                    style={{ background: "var(--color-success)" }}
                  >
                    ✓
                  </span>
                  This model has completed validation and is signed off.
                </span>
              )}
            </div>
          </GlassCard>

          <MonitoringDashboard modelId={model.id} />

          <GlassCard className="p-[22px] flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-cream m-0">Findings</h2>
              {(roles.includes("validator") || roles.includes("mrm_committee")) && (
                <button
                  onClick={() => setShowFindingForm((s) => !s)}
                  className="btn-stamped text-[12px] font-bold tracking-[0.04em] uppercase border-2 rounded-[2px] px-3 py-1.5 cursor-pointer"
                  style={{ background: "transparent", color: "#ECF5E2", borderColor: "rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 3px 3px 0px" }}
                >
                  {showFindingForm ? "Cancel" : "+ Log Finding"}
                </button>
              )}
            </div>

            {findingError && (
              <div
                className="text-sm rounded px-3 py-2 border"
                style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
              >
                {findingError}
              </div>
            )}

            {showFindingForm && (
              <form onSubmit={submitFinding} className="flex flex-col gap-2.5">
                <textarea
                  value={findingDescription}
                  onChange={(e) => setFindingDescription(e.target.value)}
                  placeholder="Describe the finding (assigned to the model owner to remediate)"
                  required
                  className="w-full rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
                  style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
                  rows={2}
                />
                <button
                  disabled={findingBusy || !findingDescription.trim()}
                  className="btn-stamped self-start text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer disabled:opacity-40"
                  style={{ background: "#D4C04D", color: "#291100", border: "2px solid #291100", boxShadow: "#291100 4px 4px 0px" }}
                >
                  {findingBusy ? "Logging..." : "Log Finding"}
                </button>
              </form>
            )}

            {findings.length === 0 ? (
              <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
                No findings logged.
              </p>
            ) : (
              <ul className="flex flex-col gap-2.5 list-none m-0 p-0">
                {findings.map((f) => {
                  const canChangeStatus = user?.id === f.assigned_to || user?.id === f.created_by;
                  return (
                    <li
                      key={f.id}
                      className="rounded-md p-[18px]"
                      style={{ background: "rgba(236, 245, 226, 0.1)", border: "1px solid rgba(236, 245, 226, 0.2)" }}
                    >
                      <div className="flex items-start justify-between gap-3 mb-1.5">
                        <p
                          className="text-[13px] font-bold uppercase tracking-[0.04em] m-0 min-w-0 flex-1"
                          style={{ color: "rgba(236, 245, 226, 0.85)" }}
                        >
                          {f.description}
                        </p>
                        <FindingStatusTag status={f.status} />
                      </div>
                      {canChangeStatus && f.status !== "resolved" && (
                        <div className="flex flex-wrap gap-2 mt-2.5">
                          {f.status !== "in_remediation" && (
                            <FindingStatusButton
                              label="Mark In Remediation"
                              busy={findingStatusBusy === f.id}
                              onClick={() => updateFindingStatus(f.id, "in_remediation")}
                            />
                          )}
                          <FindingStatusButton
                            label="Mark Resolved"
                            busy={findingStatusBusy === f.id}
                            onClick={() => updateFindingStatus(f.id, "resolved")}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </GlassCard>
        </div>

        <GlassCard className="p-[22px] flex flex-col gap-4 text-sm lg:sticky lg:top-6">
          <h2 className="text-[13px] font-bold uppercase tracking-[0.05em] m-0" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
            Model Record
          </h2>
          <Detail label="Methodology" value={model.methodology} />
          <Detail label="Data lineage" value={model.data_lineage || "N/A"} />
          <Detail label="Tier" value={model.tier.replace("_", " ").toUpperCase()} />
          <Detail label="Tier rationale" value={model.tier_rationale || "N/A"} />
        </GlassCard>
      </div>

      {pendingAction && (
        <ConfirmDialog
          open
          title={pendingAction.title}
          message={pendingAction.message}
          confirmLabel={pendingAction.confirmLabel}
          variant={pendingAction.variant}
          busy={busy}
          onConfirm={confirmPendingAction}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </div>
  );
}

function FindingStatusTag({ status }: { status: string }) {
  if (status === "open") {
    return (
      <span
        className="text-[10.5px] font-bold uppercase tracking-[0.04em] rounded-[3px] px-2 py-0.5 text-white shrink-0"
        style={{ background: "#C0392B" }}
      >
        Open
      </span>
    );
  }
  if (status === "resolved") {
    return (
      <span className="text-[11px] font-bold uppercase tracking-[0.04em] shrink-0" style={{ color: "var(--color-success)" }}>
        Resolved
      </span>
    );
  }
  return (
    <span className="text-[11px] font-bold uppercase tracking-[0.04em] shrink-0" style={{ color: "rgba(236, 245, 226, 0.78)" }}>
      In Remediation
    </span>
  );
}

function FindingStatusButton({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="btn-stamped text-[11px] font-bold tracking-[0.04em] uppercase border rounded-[2px] px-2.5 py-1 cursor-pointer disabled:opacity-40"
      style={{ background: "transparent", color: "rgba(236, 245, 226, 0.85)", borderColor: "rgba(236, 245, 226, 0.35)" }}
    >
      {busy ? "..." : label}
    </button>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.05em] mb-1" style={{ color: "rgba(236, 245, 226, 0.78)" }}>
        {label}
      </div>
      <div className="text-cream">{value}</div>
    </div>
  );
}

function ActionButton({
  label,
  onClick,
  busy,
  disabled,
  variant = "default",
}: {
  label: string;
  onClick: () => void;
  busy: boolean;
  disabled?: boolean;
  variant?: "default" | "primary" | "danger";
}) {
  const styles = {
    default: { background: "transparent", color: "#ECF5E2", border: "2px solid rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 4px 4px 0px" },
    primary: { background: "#D4C04D", color: "#291100", border: "2px solid #291100", boxShadow: "#291100 4px 4px 0px" },
    danger: { background: "transparent", color: "#FF8A8A", border: "2px solid #FF8A8A", boxShadow: "#FF8A8A 4px 4px 0px" },
  }[variant];

  return (
    <button
      onClick={onClick}
      disabled={busy || disabled}
      className="btn-stamped text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer disabled:opacity-40"
      style={styles}
    >
      {label}
    </button>
  );
}
