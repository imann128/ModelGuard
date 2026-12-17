import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, errorMessage, type ContactRequest, type Role, type User } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useBreadcrumb } from "../components/Breadcrumb";
import { Field } from "../components/Field";
import { useToast } from "../components/Toast";
import { ALL_ROLES, formatDateTime, ROLE_LABELS } from "../lib/format";
import { resetDirectory } from "../lib/useDirectory";
import { usePageTitle } from "../lib/usePageTitle";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_USER = { name: "", email: "", password: "", role: "model_owner" as Role };

/** FR13 administration: accounts and roles, one system setting, and the
 * demo requests submitted from the public Contact page. Admins manage
 * accounts; they get no model-data permissions from this role. */
export function AdminPage() {
  usePageTitle("Administration");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Admin" }]);
  const { user: me, refreshUser } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<User[] | null>(null);
  const [requests, setRequests] = useState<ContactRequest[]>([]);
  const [psi, setPsi] = useState("");
  const [psiError, setPsiError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_USER);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof typeof EMPTY_USER | "server", string>>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get<User[]>("/admin/users").then((r) => setUsers(r.data)).catch(() => setUsers([]));
    api.get<{ value: number }>("/admin/settings/default-drift-threshold").then((r) => setPsi(String(r.data.value))).catch(() => undefined);
    api.get<ContactRequest[]>("/contact-requests").then((r) => setRequests(r.data)).catch(() => undefined);
  }, []);

  useEffect(load, [load]);

  const toggleRole = async (u: User, role: Role) => {
    const roles = u.roles.includes(role) ? u.roles.filter((r) => r !== role) : [...u.roles, role];
    if (u.id === me?.id && role === "admin" && !roles.includes("admin")) {
      toast("You can't remove your own Admin role.");
      return;
    }
    try {
      await api.put(`/admin/users/${u.id}/roles`, { roles });
      toast(`${u.name}: ${u.roles.includes(role) ? "revoked" : "granted"} ${ROLE_LABELS[role]}.`);
      resetDirectory();
      load();
      if (u.id === me?.id) refreshUser();
    } catch (err) {
      toast(errorMessage(err, "Couldn't change roles."));
    }
  };

  const addUser = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof formErrors = {};
    if (form.name.trim().length < 2) errs.name = "Name is required.";
    if (!EMAIL_RE.test(form.email.trim())) errs.email = "Valid email required.";
    if (form.password.length < 8) errs.password = "Use at least 8 characters.";
    setFormErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api.post("/auth/users", { name: form.name.trim(), email: form.email.trim(), password: form.password, roles: [form.role] });
      toast(`${form.name.trim()} added as ${ROLE_LABELS[form.role]}.`);
      setForm(EMPTY_USER);
      resetDirectory();
      load();
    } catch (err) {
      setFormErrors({ server: errorMessage(err, "Couldn't add that user.") });
    } finally {
      setBusy(false);
    }
  };

  const savePsi = async () => {
    const value = Number(psi);
    if (Number.isNaN(value) || value <= 0 || value > 2) {
      setPsiError("Enter a value above 0 and at most 2.");
      return;
    }
    setPsiError(null);
    try {
      await api.put("/admin/settings/default-drift-threshold", { value });
      toast("Default PSI threshold saved.");
    } catch (err) {
      setPsiError(errorMessage(err));
    }
  };

  const markHandled = async (r: ContactRequest) => {
    try {
      await api.patch(`/contact-requests/${r.id}`, { handled: !r.handled });
      load();
    } catch (err) {
      toast(errorMessage(err));
    }
  };

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Administration</h1>
          <p className="muted subtitle">Users, roles and system settings. The Admin role can read records but cannot change model data.</p>
        </div>
      </div>
      <div className="admin-grid">
        <section>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Users table">
            <table>
              <caption className="sr-only">Users and their roles</caption>
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Roles (click to grant or revoke)</th>
                </tr>
              </thead>
              <tbody>
                {users?.map((u) => (
                  <tr key={u.id} className="static">
                    <td>
                      <span className="name">{u.name}</span>
                      <span className="id">{u.email}</span>
                    </td>
                    <td>
                      <div className="role-chips" role="group" aria-label={`Roles for ${u.name}`}>
                        {ALL_ROLES.map((role) => (
                          <button
                            key={role}
                            className={`chip chip-sm${u.roles.includes(role) ? " active" : ""}`}
                            aria-pressed={u.roles.includes(role)}
                            onClick={() => toggleRole(u, role)}
                          >
                            {ROLE_LABELS[role]}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {users === null && <p className="loading" role="status">Loading users...</p>}
            <div className="table-foot">
              <span>Users can hold more than one role. Conflict of interest is checked per model, not by role.</span>
            </div>
          </div>

          <section className="panel mt-22">
            <h2>Demo requests</h2>
            <p className="muted small">Submitted from the public Contact page.</p>
            {requests.length === 0 && <p className="muted">No requests yet.</p>}
            {requests.map((r) => (
              <div className="finding" key={r.id}>
                <strong>
                  {r.name} · {r.organisation}
                </strong>
                <small>
                  {r.email}
                  {r.role && ` · ${r.role}`} · {formatDateTime(r.created_at)} · {r.handled ? "Handled" : "New"}
                </small>
                {r.message && <p className="mt-8 small">{r.message}</p>}
                <button className="btn btn-outline btn-sm mt-8" onClick={() => markHandled(r)}>
                  {r.handled ? "Mark as new" : "Mark handled"}
                </button>
              </div>
            ))}
          </section>
        </section>
        <aside>
          <form className="panel aside-panel" noValidate onSubmit={addUser}>
            <h2>Add user</h2>
            {formErrors.server && <div className="alert alert-danger show" role="alert">{formErrors.server}</div>}
            <Field label="Full name *" error={formErrors.name}>
              {(p) => <input {...p} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
            </Field>
            <Field label="Email *" error={formErrors.email}>
              {(p) => <input {...p} type="email" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
            </Field>
            <Field label="Initial password *" error={formErrors.password} hint="At least 8 characters. Share it privately.">
              {(p) => <input {...p} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
            </Field>
            <Field label="Initial role">
              {(p) => (
                <select {...p} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              )}
            </Field>
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? "Adding..." : "Add user"}
            </button>
          </form>
          <section className="panel">
            <h2>System settings</h2>
            <Field label="Default PSI drift threshold" error={psiError} hint="0.20 is a common rule of thumb. Models without their own PSI threshold use this value.">
              {(p) => <input {...p} type="number" step="0.01" min="0.01" max="2" value={psi} onChange={(e) => setPsi(e.target.value)} />}
            </Field>
            <button className="btn btn-outline btn-block" type="button" onClick={savePsi}>
              Save setting
            </button>
          </section>
        </aside>
      </div>
    </>
  );
}
