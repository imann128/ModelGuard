import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type AuditEntry, type ContactRequest, type FindingRow, type ModelRecord } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useBreadcrumb } from "../components/Breadcrumb";
import { describeAction, formatDate, formatDateTime, hasRole, isDueSoon, ROLE_LABELS, tierLabel } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";

interface Task {
  key: string;
  title: string;
  detail: string;
  to: string;
  action: string;
}

/** Role-aware landing page: portfolio counts, your tasks, alerts, findings. */
export function DashboardPage() {
  usePageTitle("Dashboard");
  useBreadcrumb([{ label: "Dashboard" }]);
  const { user } = useAuth();
  const [models, setModels] = useState<ModelRecord[] | null>(null);
  const [findings, setFindings] = useState<FindingRow[]>([]);
  const [activity, setActivity] = useState<AuditEntry[]>([]);
  const [alerts, setAlerts] = useState<AuditEntry[]>([]);
  const [contacts, setContacts] = useState<ContactRequest[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const isAdmin = !!user?.roles.includes("admin");
    Promise.all([
      api.get<ModelRecord[]>("/models", { params: { limit: 500 } }),
      api.get<FindingRow[]>("/findings", { params: { limit: 200 } }),
      api.get<AuditEntry[]>("/audit-log", { params: { limit: 6 } }),
      api.get<AuditEntry[]>("/audit-log", { params: { category: "metric", q: "drift_alert", limit: 5 } }),
      isAdmin ? api.get<ContactRequest[]>("/contact-requests", { params: { handled: false } }) : Promise.resolve({ data: [] }),
    ])
      .then(([m, f, a, d, c]) => {
        setModels(m.data);
        setFindings(f.data);
        setActivity(a.data);
        setAlerts(d.data);
        setContacts(c.data);
      })
      .catch(() => setError("Couldn't load the dashboard. Refresh to try again."));
  }, [user]);

  if (!user) return null;
  if (error) return <div className="alert alert-danger show" role="alert">{error}</div>;
  if (!models) return <p className="loading" role="status">Loading dashboard...</p>;

  const count = (s: ModelRecord["status"]) => models.filter((m) => m.status === s).length;
  const open = findings.filter((f) => f.status !== "resolved");
  const tasks: Task[] = [];
  const r = user.roles;

  if (hasRole(r, "validator")) {
    models
      .filter((m) => m.status === "submitted" && m.owner_id !== user.id)
      .forEach((m) => tasks.push({ key: `rv-${m.id}`, title: m.name, detail: "Submitted, waiting for a validator", to: `/models/${m.id}`, action: "Start review" }));
    models
      .filter((m) => m.status === "under_review" && m.assigned_validator_id === user.id)
      .forEach((m) => tasks.push({ key: `ur-${m.id}`, title: m.name, detail: "Under your review", to: `/models/${m.id}`, action: "Review" }));
    open
      .filter((f) => f.created_by === user.id && f.status === "in_remediation")
      .forEach((f) => tasks.push({ key: `fr-${f.id}`, title: f.description, detail: `${f.model_name} · owner has responded`, to: "/findings", action: "Resolve" }));
  }
  if (hasRole(r, "model_owner")) {
    models
      .filter((m) => m.status === "challenge" && m.owner_id === user.id)
      .forEach((m) => tasks.push({ key: `ch-${m.id}`, title: m.name, detail: "Challenged by the validator", to: `/models/${m.id}`, action: "Respond" }));
    open
      .filter((f) => f.assigned_to === user.id && f.status === "open")
      .forEach((f) => tasks.push({ key: `fo-${f.id}`, title: f.description, detail: `${f.model_name} · due ${formatDate(f.due_date)}`, to: "/findings", action: "Remediate" }));
  }
  if (hasRole(r, "mrm_committee")) {
    models
      .filter((m) => m.status === "under_review")
      .forEach((m) => tasks.push({ key: `so-${m.id}`, title: m.name, detail: "Under review, sign-off decision pending", to: `/models/${m.id}`, action: "Decide" }));
  }
  if (hasRole(r, "admin") && contacts.length) {
    tasks.push({ key: "contacts", title: `${contacts.length} new demo request${contacts.length > 1 ? "s" : ""}`, detail: "From the public Contact page", to: "/admin", action: "Open" });
  }

  const dueSoonest = [...open].filter((f) => f.due_date).slice(0, 5);
  const tiers = ["tier_1", "tier_2", "tier_3"].map((t) => ({ t, n: models.filter((m) => m.tier === t).length }));
  const maxTier = Math.max(1, ...tiers.map((x) => x.n));

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Good to see you, {user.name.split(" ")[0]}.</h1>
          <p className="muted subtitle">Portfolio status, your tasks and anything that needs attention.</p>
        </div>
        <div className="actions">
          <Link className="btn btn-outline" to="/reports">Reports</Link>
          <Link className="btn btn-primary" to="/models">Model inventory</Link>
        </div>
      </div>
      <div className="stats">
        <Link className="stat info" to="/models"><small>Total models</small><strong>{models.length}</strong></Link>
        <Link className="stat ok" to="/models?status=sign_off"><small>Signed off</small><strong>{count("sign_off")}</strong></Link>
        <Link className="stat info" to="/models?status=under_review"><small>In validation</small><strong>{count("under_review") + count("submitted")}</strong></Link>
        <Link className="stat bad" to="/models?status=challenge"><small>In challenge</small><strong>{count("challenge")}</strong></Link>
      </div>
      <div className="dash-grid">
        <div>
          <section className="panel">
            <h2>
              Your tasks <span className="role-badge">{r.map((x) => ROLE_LABELS[x]).join(", ")}</span>
            </h2>
            {tasks.length === 0 && (
              <p className="muted">
                {hasRole(r, "auditor") ? "Read-only role: nothing to action. The audit log has the full history." : "Nothing needs your action right now."}
              </p>
            )}
            {tasks.slice(0, 8).map((t) => (
              <Link className="task" key={t.key} to={t.to}>
                <span>
                  <strong>{t.title}</strong>
                  <small>{t.detail}</small>
                </span>
                <span className="task-act">{t.action} →</span>
              </Link>
            ))}
          </section>
          <section className="panel">
            <h2>Recent activity</h2>
            <ul className="timeline">
              {activity.map((e) => (
                <li key={e.id}>
                  <time dateTime={e.created_at}>{formatDateTime(e.created_at)}</time>
                  <span>
                    <strong>{e.actor_name ?? "System"}</strong> · {describeAction(e.action)}
                  </span>
                </li>
              ))}
            </ul>
            <Link className="link-arrow" to="/audit-log">Full audit log →</Link>
          </section>
        </div>
        <div>
          <section className="panel">
            <h2>Drift alerts</h2>
            {alerts.length === 0 && <p className="muted">No threshold breaches recorded.</p>}
            {alerts.map((a) => (
              <Link className="task" key={a.id} to={a.target_id ? `/models/${a.target_id}` : "/models"}>
                <span>
                  <strong>{String(a.payload?.model_name ?? "Model")}</strong>
                  <small>
                    {String(a.payload?.metric_type ?? "").toUpperCase()} {Number(a.payload?.value).toFixed(3)} breached {String(a.payload?.threshold)} · {formatDate(a.created_at)}
                  </small>
                </span>
                <span className="task-act">View →</span>
              </Link>
            ))}
          </section>
          <section className="panel">
            <h2>Findings due soonest</h2>
            {dueSoonest.length === 0 && <p className="muted">No open findings with a due date.</p>}
            {dueSoonest.map((f) => (
              <div className="finding" key={f.id}>
                <strong>{f.description}</strong>
                <small>
                  {f.model_name} · {f.assignee_name} · <span className={isDueSoon(f.due_date) ? "due-soon" : undefined}>due {formatDate(f.due_date)}</span>
                </small>
              </div>
            ))}
            <Link className="link-arrow" to="/findings">All findings →</Link>
          </section>
          <section className="panel">
            <h2>Portfolio by risk tier</h2>
            {tiers.map(({ t, n }) => (
              <div className="bar-row" key={t}>
                <span>{tierLabel(t)}</span>
                <span className="bar" role="img" aria-label={`${tierLabel(t)}: ${n} models`}>
                  <i style={{ width: `${(n / maxTier) * 100}%` }} />
                </span>
                <span className="num">{n}</span>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
