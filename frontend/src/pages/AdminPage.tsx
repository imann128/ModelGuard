import { useEffect, useId, useState } from "react";
import { api, type Role, type User } from "../api/client";
import { GlassCard } from "../components/GlassCard";
import { Breadcrumb } from "../components/Breadcrumb";

// FR13: "deliberately minimal admin panel... don't over-build this" (see
// app/api/routes/admin.py's own docstring). Two things, matching the
// backend exactly: user/role management, and the one system setting the
// spec names by example. No user-creation form here -- POST /api/auth/users
// exists on the backend but this page doesn't wrap it, since scope-cuts.md
// frames account creation as an Admin task done today without a UI (and
// adding one wasn't part of what was asked for); this page covers the two
// things that were.
const ALL_ROLES: Role[] = ["model_owner", "validator", "mrm_committee", "auditor", "admin"];

export function AdminPage() {
  // Accessibility fix: this label/input pair had no htmlFor/id
  // association (same issue found and fixed the same way across
  // LoginPage.tsx, ModelListPage.tsx, and SecurityPage.tsx).
  const thresholdInputId = useId();

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingRoles, setPendingRoles] = useState<Record<string, Role[]>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [threshold, setThreshold] = useState("");
  const [savingThreshold, setSavingThreshold] = useState(false);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [thresholdSaved, setThresholdSaved] = useState(false);

  const load = async () => {
    setLoading(true);
    const [usersRes, thresholdRes] = await Promise.all([
      api.get<User[]>("/admin/users"),
      api.get<{ value: number }>("/admin/settings/default-drift-threshold"),
    ]);
    setUsers(usersRes.data);
    setThreshold(String(thresholdRes.data.value));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const rolesFor = (u: User) => pendingRoles[u.id] ?? u.roles;

  const toggleRole = (u: User, role: Role) => {
    const current = rolesFor(u);
    const next = current.includes(role) ? current.filter((r) => r !== role) : [...current, role];
    setPendingRoles((prev) => ({ ...prev, [u.id]: next }));
  };

  const isDirty = (u: User) => {
    const pending = pendingRoles[u.id];
    if (!pending) return false;
    return JSON.stringify([...pending].sort()) !== JSON.stringify([...u.roles].sort());
  };

  const saveRoles = async (u: User) => {
    const roles = pendingRoles[u.id];
    if (!roles) return;
    setSavingUserId(u.id);
    setUsersError(null);
    try {
      await api.put(`/admin/users/${u.id}/roles`, { roles });
      setPendingRoles((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      await load();
    } catch {
      setUsersError("Couldn't update that user's roles. Try again.");
    } finally {
      setSavingUserId(null);
    }
  };

  const saveThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(threshold);
    if (!Number.isFinite(value) || value <= 0 || value > 2) {
      setThresholdError("Must be a number greater than 0 and at most 2.");
      return;
    }
    setSavingThreshold(true);
    setThresholdError(null);
    setThresholdSaved(false);
    try {
      await api.put("/admin/settings/default-drift-threshold", { value });
      setThresholdSaved(true);
    } catch {
      setThresholdError("Couldn't update the threshold. Try again.");
    } finally {
      setSavingThreshold(false);
    }
  };

  return (
    <div className="flex flex-col gap-7">
      <div>
        <Breadcrumb items={[{ label: "Admin" }]} />
        <p className="text-xs text-gold uppercase tracking-[0.08em] m-0 mb-1">Governance</p>
        <h1 className="font-serif text-[22px] sm:text-[26px] font-semibold m-0 text-cream leading-[1.3]">Admin</h1>
      </div>

      <GlassCard className="p-[22px] flex flex-col gap-4">
        <div>
          <h2 className="text-[15px] font-semibold text-cream m-0">Default PSI Drift Threshold</h2>
          <p className="text-sm mt-1" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
            System-wide default for models with no threshold of their own (FR6/FR7). AUC/GINI/KS/BACKTEST only alert
            once a threshold is set manually per model.
          </p>
        </div>
        <form onSubmit={saveThreshold} className="flex items-end gap-3 flex-wrap">
          <div className="flex flex-col gap-[5px]">
            <label htmlFor={thresholdInputId} className="text-[12.5px] font-semibold tracking-wide" style={{ color: "rgba(236, 245, 226, 0.85)" }}>
              PSI threshold
            </label>
            <input
              id={thresholdInputId}
              type="number"
              step="0.01"
              min="0.01"
              max="2"
              value={threshold}
              onChange={(e) => {
                setThreshold(e.target.value);
                setThresholdSaved(false);
              }}
              className="w-32 rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
              style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
            />
          </div>
          <button
            disabled={savingThreshold}
            className="btn-stamped text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2.5 cursor-pointer disabled:opacity-40"
            style={{ background: "#D4C04D", color: "#291100", border: "2px solid #291100", boxShadow: "#291100 4px 4px 0px" }}
          >
            {savingThreshold ? "Saving..." : "Save"}
          </button>
          {thresholdSaved && (
            <span className="text-sm" style={{ color: "var(--color-success)" }}>
              Saved.
            </span>
          )}
        </form>
        {thresholdError && (
          <div
            className="text-sm rounded px-3 py-2 border"
            style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
          >
            {thresholdError}
          </div>
        )}
      </GlassCard>

      <GlassCard className="p-[22px] flex flex-col gap-4">
        <h2 className="text-[15px] font-semibold text-cream m-0">Users &amp; Roles</h2>
        {usersError && (
          <div
            className="text-sm rounded px-3 py-2 border"
            style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
          >
            {usersError}
          </div>
        )}
        {loading ? (
          <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
            Loading...
          </p>
        ) : (
          <ul className="flex flex-col gap-3 list-none m-0 p-0">
            {users.map((u) => (
              <li
                key={u.id}
                className="rounded-md p-[18px] flex flex-col gap-3"
                style={{ background: "rgba(236, 245, 226, 0.06)", border: "1px solid rgba(236, 245, 226, 0.15)" }}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[14px] text-cream">{u.name}</span>{" "}
                    <span className="text-[13px]" style={{ color: "rgba(236, 245, 226, 0.65)" }}>
                      {u.email}
                    </span>
                  </div>
                  {!u.is_active && (
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.04em] rounded-[3px] px-2 py-0.5 text-white" style={{ background: "#C0392B" }}>
                      Inactive
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {ALL_ROLES.map((role) => (
                    <label key={role} className="flex items-center gap-1.5 text-[12.5px] cursor-pointer" style={{ color: "rgba(236, 245, 226, 0.85)" }}>
                      <input
                        type="checkbox"
                        checked={rolesFor(u).includes(role)}
                        onChange={() => toggleRole(u, role)}
                        className="cursor-pointer accent-gold"
                      />
                      {role.replace("_", " ")}
                    </label>
                  ))}
                  {isDirty(u) && (
                    <button
                      onClick={() => saveRoles(u)}
                      disabled={savingUserId === u.id}
                      className="btn-stamped text-[11.5px] font-bold tracking-[0.04em] uppercase border-2 rounded-[2px] px-3 py-1.5 cursor-pointer disabled:opacity-40"
                      style={{ background: "transparent", color: "#ECF5E2", borderColor: "rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 3px 3px 0px" }}
                    >
                      {savingUserId === u.id ? "Saving..." : "Save Roles"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}
