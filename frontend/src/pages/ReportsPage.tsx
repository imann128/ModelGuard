import { useEffect, useState } from "react";
import { api, downloadFile, errorMessage, type AuditEntry, type ModelRecord } from "../api/client";
import { useBreadcrumb } from "../components/Breadcrumb";
import { FileIcon, ListIcon } from "../components/Icons";
import { useToast } from "../components/Toast";
import { describeAction, formatDateTime } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";

/** Report downloads use responseType "blob", so when the server rejects one
 * (404 "Model not found", 403, ...) the JSON error body also arrives as a
 * Blob. errorMessage() only reads a parsed `detail`, so every failure showed
 * the generic fallback instead of the server's reason. Parse the Blob back
 * into JSON first, when it is JSON. */
async function readBlobError(err: unknown): Promise<unknown> {
  const response = (err as { response?: { data?: unknown } })?.response;
  if (response && response.data instanceof Blob) {
    try {
      response.data = JSON.parse(await response.data.text());
    } catch {
      // Not JSON (e.g. a proxy's HTML error page): keep the fallback message.
    }
  }
  return err;
}

/** FR10 reports. Both exports are generated server-side from stored records
 * and every export is written to the audit log. */
export function ReportsPage() {
  usePageTitle("Reports");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Reports" }]);
  const toast = useToast();
  const [models, setModels] = useState<ModelRecord[]>([]);
  const [modelId, setModelId] = useState("");
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const loadHistory = () =>
    api.get<AuditEntry[]>("/audit-log", { params: { category: "report", limit: 8 } }).then((r) => setHistory(r.data)).catch(() => undefined);

  useEffect(() => {
    api.get<ModelRecord[]>("/models", { params: { limit: 500, sort: "name" } }).then((r) => {
      setModels(r.data);
      setModelId((current) => current || r.data[0]?.id || "");
    }).catch(() => undefined);
    loadHistory();
  }, []);

  const run = async (key: string, url: string, name: string) => {
    setBusy(key);
    try {
      await downloadFile(url, name);
      toast("Report downloaded.");
      loadHistory();
    } catch (err) {
      toast(errorMessage(await readBlobError(err), "Couldn't generate the report."));
    } finally {
      setBusy(null);
    }
  };

  const modelName = (id: string | null) => models.find((m) => m.id === id)?.name;

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Reports and export</h1>
          <p className="muted subtitle">Generated from stored records. Every export is logged.</p>
        </div>
      </div>
      <div className="two-col">
        <section className="card">
          <div className="icon"><FileIcon /></div>
          <h2 className="h3">Model audit package</h2>
          <p>One PDF per model: details, full workflow history, findings, latest monitoring metrics and the audit trail.</p>
          <div className="field">
            <label htmlFor="rep-model">Model</label>
            <select id="rep-model" value={modelId} onChange={(e) => setModelId(e.target.value)}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
          {models.length === 0 && <p className="muted small">No models registered yet, so there is nothing to export.</p>}
          <button className="btn btn-primary" disabled={!modelId || busy === "pdf"} onClick={() => run("pdf", `/models/${modelId}/reports/audit-package`, "audit-package.pdf")}>
            {busy === "pdf" ? "Generating..." : "Generate PDF"}
          </button>
        </section>
        <section className="card">
          <div className="icon"><ListIcon /></div>
          <h2 className="h3">Portfolio summary</h2>
          <p>One Excel row per model: owner, validator, tier, status, open findings, latest PSI and key dates.</p>
          <p className="muted small">Includes every model you are allowed to see.</p>
          <button className="btn btn-primary" disabled={busy === "xlsx"} onClick={() => run("xlsx", "/reports/portfolio-summary", "modelguard-portfolio-summary.xlsx")}>
            {busy === "xlsx" ? "Generating..." : "Export XLSX"}
          </button>
        </section>
      </div>
      <section className="panel mt-22">
        <h2>Recent exports</h2>
        {history.length === 0 && <p className="muted">No exports yet.</p>}
        <ul className="timeline">
          {history.map((h) => (
            <li key={h.id}>
              <time dateTime={h.created_at}>{formatDateTime(h.created_at)}</time>
              <span>
                <strong>{h.actor_name ?? "System"}</strong> · {describeAction(h.action)}
                {modelName(h.target_id) && <> · {modelName(h.target_id)}</>}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="disclaimer mt-14">Every generated report carries a note that regulatory references are illustrative and unverified.</p>
    </>
  );
}
