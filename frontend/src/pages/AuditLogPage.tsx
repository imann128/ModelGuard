import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, type AuditEntry } from "../api/client";
import { useBreadcrumb } from "../components/Breadcrumb";
import { describeAction, formatDateTime } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";

const PAGE = 50;

function detailOf(e: AuditEntry): string {
  const p = e.payload ?? {};
  if (typeof p.note === "string" && p.note) return `"${p.note}"`;
  if (typeof p.rationale === "string") return `${String(p.from ?? "")} to ${String(p.to ?? "")}: "${p.rationale}"`;
  if (p.from && p.to) return `${String(p.from)} to ${String(p.to)}`;
  if (e.action === "drift_alert") return `${String(p.model_name)}: ${String(p.metric_type).toUpperCase()} ${Number(p.value).toFixed(3)} vs ${String(p.threshold)}`;
  if (p.changes && typeof p.changes === "object") return `changed: ${Object.keys(p.changes).join(", ").replace(/_/g, " ")}`;
  if (Array.isArray(p.roles)) return `roles: ${p.roles.join(", ") || "none"}`;
  if (Array.isArray(p.metric_types)) return `metrics: ${p.metric_types.join(", ")}`;
  return "";
}

/** FR9: the append-only audit log, read side (GET /api/audit-log). */
export function AuditLogPage() {
  usePageTitle("Audit log");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Audit log" }]);
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQ(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  const fetchPage = (offset: number) =>
    api.get<AuditEntry[]>("/audit-log", { params: { q: q || undefined, category: category || undefined, limit: PAGE, offset } });

  useEffect(() => {
    setRows(null);
    setError(null);
    fetchPage(0)
      .then((res) => {
        setRows(res.data);
        setMore(res.data.length === PAGE);
      })
      .catch((e) => setError(errorMessage(e, "Couldn't load the audit log.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, category]);

  const loadMore = async () => {
    const res = await fetchPage(rows?.length ?? 0);
    setRows([...(rows ?? []), ...res.data]);
    setMore(res.data.length === PAGE);
  };

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Audit log</h1>
          <p className="muted subtitle">Every important write in the system: who, what, which record, when.</p>
        </div>
      </div>
      <p className="note-banner">
        <strong>Append-only.</strong> There is no edit or delete control here, and the database itself rejects updates
        and deletes on this table. Each entry is hash-chained to the one before it.
      </p>
      <div className="filters">
        <label htmlFor="a-q" className="sr-only">Search actor or action</label>
        <input id="a-q" type="search" placeholder="Search actor or action" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label htmlFor="a-type" className="sr-only">Filter by action type</label>
        <select id="a-type" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All actions</option>
          <option value="workflow">Workflow</option>
          <option value="model">Model records</option>
          <option value="finding">Findings</option>
          <option value="document">Documents</option>
          <option value="metric">Metrics and drift</option>
          <option value="report">Reports</option>
          <option value="user">Users and sign-ins</option>
          <option value="settings">Settings</option>
        </select>
        <span className="muted count" aria-live="polite">{rows ? `${rows.length}${more ? "+" : ""} entries` : ""}</span>
      </div>
      {error && <div className="alert alert-danger show" role="alert">{error}</div>}
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Audit log table">
        <table>
          <caption className="sr-only">Audit log entries, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Actor</th>
              <th scope="col">Action</th>
              <th scope="col">Target</th>
              <th scope="col">Detail</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((e) => (
              <tr key={e.id} className="static">
                <td className="num">{formatDateTime(e.created_at)}</td>
                <td>{e.actor_name ?? "System"}</td>
                <td>{describeAction(e.action)}</td>
                <td>
                  {e.target_type === "model" && e.target_id ? (
                    <Link to={`/models/${e.target_id}`}>model {e.target_id.slice(0, 8)}</Link>
                  ) : (
                    <span className="mono">{e.target_type}{e.target_id ? ` ${e.target_id.slice(0, 8)}` : ""}</span>
                  )}
                </td>
                <td>{detailOf(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows === null && !error && <p className="loading" role="status">Loading...</p>}
        {rows?.length === 0 && <div className="empty show">No entries match.</div>}
        {more && (
          <div className="table-foot">
            <span>Showing the newest {rows?.length} entries</span>
            <button className="link-btn" onClick={loadMore}>Load more</button>
          </div>
        )}
      </div>
    </>
  );
}
