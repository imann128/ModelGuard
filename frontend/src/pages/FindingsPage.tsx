import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, type FindingRow, type ModelRecord } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useBreadcrumb } from "../components/Breadcrumb";
import { Field } from "../components/Field";
import { Modal } from "../components/Modal";
import { FindingStatusBadge } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import { formatDate, isDueSoon } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";

/** FR8 findings tracker across the whole portfolio (GET /api/findings). */
export function FindingsPage() {
  usePageTitle("Findings");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Findings" }]);
  const { user } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState<FindingRow[] | null>(null);
  const [allRows, setAllRows] = useState<FindingRow[]>([]);
  const [models, setModels] = useState<ModelRecord[]>([]);
  const [modelFilter, setModelFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [mine, setMine] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ model_id: "", description: "", due_date: "" });
  const [formErrors, setFormErrors] = useState<{ model_id?: string; description?: string; server?: string }>({});
  const [busy, setBusy] = useState(false);

  const canCreate = !!user && (user.roles.includes("validator") || user.roles.includes("mrm_committee"));

  const load = useCallback(() => {
    setError(null);
    api
      .get<FindingRow[]>("/findings", {
        params: { model_id: modelFilter || undefined, status: statusFilter || undefined, mine: mine || undefined, limit: 500 },
      })
      .then((res) => setRows(res.data))
      .catch((e) => setError(errorMessage(e, "Couldn't load findings.")));
    api.get<FindingRow[]>("/findings", { params: { limit: 500 } }).then((res) => setAllRows(res.data)).catch(() => undefined);
  }, [modelFilter, statusFilter, mine]);

  useEffect(load, [load]);
  useEffect(() => {
    api.get<ModelRecord[]>("/models", { params: { limit: 500, sort: "name" } }).then((res) => setModels(res.data)).catch(() => undefined);
  }, []);

  const update = async (f: FindingRow, status: FindingRow["status"]) => {
    try {
      await api.patch(`/findings/${f.id}/status`, { status });
      toast(status === "resolved" ? "Finding resolved." : "Remediation started.");
      load();
    } catch (err) {
      toast(errorMessage(err));
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof formErrors = {};
    if (!form.model_id) errs.model_id = "Choose a model.";
    if (!form.description.trim()) errs.description = "Describe the finding.";
    setFormErrors(errs);
    if (Object.keys(errs).length) return;
    const model = models.find((m) => m.id === form.model_id)!;
    setBusy(true);
    try {
      await api.post(`/models/${form.model_id}/findings`, {
        description: form.description.trim(),
        assigned_to: model.owner_id,
        due_date: form.due_date || null,
      });
      toast("Finding recorded and assigned to the model owner.");
      setOpen(false);
      load();
    } catch (err) {
      setFormErrors({ server: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const countOf = (s: FindingRow["status"]) => allRows.filter((r) => r.status === s).length;

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Findings tracker</h1>
          <p className="muted subtitle">Every validation finding, who owns it, and when it is due.</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" disabled={!canCreate} title={canCreate ? undefined : "Only Validators and the MRM Committee record findings."} onClick={() => { setForm({ model_id: "", description: "", due_date: "" }); setFormErrors({}); setOpen(true); }}>
            + Record finding
          </button>
        </div>
      </div>
      <div className="stats stats-3">
        <div className="stat bad"><small>Open</small><strong>{countOf("open")}</strong></div>
        <div className="stat info"><small>In remediation</small><strong>{countOf("in_remediation")}</strong></div>
        <div className="stat ok"><small>Resolved</small><strong>{countOf("resolved")}</strong></div>
      </div>
      <div className="filters">
        <label htmlFor="ff-model" className="sr-only">Filter by model</label>
        <select id="ff-model" value={modelFilter} onChange={(e) => setModelFilter(e.target.value)}>
          <option value="">All models</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
        <label htmlFor="ff-status" className="sr-only">Filter by status</label>
        <select id="ff-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="in_remediation">In remediation</option>
          <option value="resolved">Resolved</option>
        </select>
        <label className="check no-margin">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only mine
        </label>
      </div>
      {error && <div className="alert alert-danger show" role="alert">{error}</div>}
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Findings table">
        <table>
          <caption className="sr-only">Findings</caption>
          <thead>
            <tr>
              <th scope="col">Finding</th>
              <th scope="col">Model</th>
              <th scope="col">Assignee</th>
              <th scope="col">Status</th>
              <th scope="col">Due</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((f) => (
              <tr key={f.id} className="static">
                <td><span className="name">{f.description}</span></td>
                <td><Link to={`/models/${f.model_id}`}>{f.model_name}</Link></td>
                <td>{f.assignee_name}</td>
                <td><FindingStatusBadge status={f.status} /></td>
                <td className={`num${f.status !== "resolved" && isDueSoon(f.due_date) ? " bad" : ""}`}>{formatDate(f.due_date)}</td>
                <td>
                  <div className="table-actions">
                    {f.status === "open" && f.assigned_to === user?.id && (
                      <button className="btn btn-outline btn-sm" onClick={() => update(f, "in_remediation")}>Start remediation</button>
                    )}
                    {f.status !== "resolved" && f.created_by === user?.id && (
                      <button className="btn btn-outline btn-sm" onClick={() => update(f, "resolved")}>Resolve</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows === null && !error && <p className="loading" role="status">Loading findings...</p>}
        {rows?.length === 0 && <div className="empty show">No findings match these filters.</div>}
        <div className="table-foot">
          <span>The assignee starts remediation; the person who raised it resolves it.</span>
          <span>Red dates are due within a week</span>
        </div>
      </div>

      <Modal open={open} title="Record a finding" onClose={() => setOpen(false)} onSubmit={create} submitLabel="Record finding" busy={busy}>
        {formErrors.server && <div className="alert alert-danger show" role="alert">{formErrors.server}</div>}
        <Field label="Model *" error={formErrors.model_id}>
          {(p) => (
            <select {...p} value={form.model_id} onChange={(e) => setForm({ ...form, model_id: e.target.value })}>
              <option value="">Choose a model</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Description *" error={formErrors.description}>
          {(p) => <input {...p} maxLength={2000} placeholder="What is the issue?" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
        </Field>
        <Field label="Due date">
          {(p) => <input {...p} type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />}
        </Field>
        <p className="muted modal-note">The finding is assigned to the model's owner automatically.</p>
      </Modal>
    </>
  );
}
