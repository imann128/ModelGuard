import { useId, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { api, type MfaEnrollResult } from "../api/client";
import { GlassCard } from "../components/GlassCard";

// Self-service TOTP enrollment/management (punch-list item 2). Deliberately
// its own page rather than a modal off AdminPage: this is account security
// for the signed-in user themselves, not an admin action on someone else's
// account -- AdminPage's user management stays about roles/thresholds, this
// is "/security" for "my own login."
type Stage = "idle" | "enrolling" | "showing-codes";

export function SecurityPage() {
  // Accessibility fix: this label/input pair had no htmlFor/id
  // association (same issue found and fixed the same way across
  // LoginPage.tsx, ModelListPage.tsx, and AdminPage.tsx).
  const confirmCodeInputId = useId();

  const { user, refreshUser } = useAuth();
  const [stage, setStage] = useState<Stage>("idle");
  const [enrollment, setEnrollment] = useState<MfaEnrollResult | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);

  if (!user) return null;

  const startEnroll = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.post<MfaEnrollResult>("/auth/mfa/enroll");
      setEnrollment(res.data);
      setStage("enrolling");
    } catch {
      setError("Could not start MFA setup. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const confirmEnroll = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.post("/auth/mfa/confirm", { code: confirmCode });
      setConfirmCode("");
      setStage("showing-codes");
      await refreshUser();
    } catch {
      setError("That code didn't match. Check your authenticator app and try again.");
    } finally {
      setBusy(false);
    }
  };

  const disableMfa = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.post("/auth/mfa/disable", { password: disablePassword, code: disableCode });
      setDisablePassword("");
      setDisableCode("");
      setShowDisableForm(false);
      await refreshUser();
    } catch {
      setError("Could not disable MFA. Check your password and code.");
    } finally {
      setBusy(false);
    }
  };

  const finishSetup = () => {
    setStage("idle");
    setEnrollment(null);
  };

  return (
    <div className="flex flex-col gap-6 max-w-[560px]">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-cream m-0">Security</h1>
        <p className="text-sm mt-1" style={{ color: "rgba(236, 245, 226, 0.7)" }}>
          Two-factor login for your own account.
        </p>
      </div>

      {error && (
        <div
          className="text-sm rounded px-3 py-2 border"
          style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
        >
          {error}
        </div>
      )}

      <GlassCard className="p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-cream m-0">Authenticator app (TOTP)</h2>
            <p className="text-[13px] mt-1" style={{ color: "rgba(236, 245, 226, 0.72)" }}>
              {user.mfa_enabled
                ? "Enabled. A code from your authenticator app is required at every login."
                : "Not enabled. Anyone with your password alone can sign in."}
            </p>
          </div>
          <span
            className="shrink-0 text-[11px] font-bold uppercase tracking-wide rounded-full px-2.5 py-1"
            style={
              user.mfa_enabled
                ? { color: "#5FE0A0", background: "rgba(95, 224, 160, 0.14)" }
                : { color: "rgba(236, 245, 226, 0.6)", background: "rgba(236, 245, 226, 0.08)" }
            }
          >
            {user.mfa_enabled ? "On" : "Off"}
          </span>
        </div>

        {stage === "idle" && !user.mfa_enabled && (
          <button
            onClick={startEnroll}
            disabled={busy}
            className="btn-stamped self-start bg-gold text-void border-2 border-void rounded-[2px] px-5 py-2.5 text-sm font-bold tracking-[0.04em] uppercase cursor-pointer disabled:opacity-50"
            style={{ boxShadow: "#291100 4px 4px 0px" }}
          >
            {busy ? "Starting..." : "Set up MFA"}
          </button>
        )}

        {stage === "enrolling" && enrollment && (
          <div className="flex flex-col gap-4">
            <p className="text-[13px]" style={{ color: "rgba(236, 245, 226, 0.78)" }}>
              Scan this with Google Authenticator, 1Password, Authy, or any TOTP app, then enter the
              6-digit code it shows to confirm setup.
            </p>
            <img
              src={`data:image/png;base64,${enrollment.qr_code_png_base64}`}
              alt="MFA QR code"
              width={180}
              height={180}
              className="rounded border self-start"
              style={{ borderColor: "rgba(236, 245, 226, 0.25)", background: "#fff", padding: 8 }}
            />
            <p className="text-[12px] font-mono break-all" style={{ color: "rgba(236, 245, 226, 0.6)" }}>
              Can't scan? Enter this key manually: {enrollment.secret}
            </p>
            <div className="flex flex-col gap-[5px]">
              <label htmlFor={confirmCodeInputId} className="text-[12.5px] font-semibold tracking-wide" style={{ color: "rgba(236, 245, 226, 0.85)" }}>
                6-digit code
              </label>
              <input
                id={confirmCodeInputId}
                type="text"
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value)}
                className="w-full max-w-[200px] rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
                style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
              />
            </div>
            <button
              onClick={confirmEnroll}
              disabled={busy || confirmCode.length === 0}
              className="btn-stamped self-start bg-gold text-void border-2 border-void rounded-[2px] px-5 py-2.5 text-sm font-bold tracking-[0.04em] uppercase cursor-pointer disabled:opacity-50"
              style={{ boxShadow: "#291100 4px 4px 0px" }}
            >
              {busy ? "Confirming..." : "Confirm and enable"}
            </button>
          </div>
        )}

        {stage === "showing-codes" && enrollment && (
          <div className="flex flex-col gap-3">
            <p className="text-[13px] font-semibold" style={{ color: "#5FE0A0" }}>
              MFA is now enabled. Save these recovery codes somewhere safe.
            </p>
            <p className="text-[12.5px]" style={{ color: "rgba(236, 245, 226, 0.72)" }}>
              Each code works once, and gets you back in if you lose access to your authenticator app.
              They will not be shown again.
            </p>
            <div
              className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded border p-3 font-mono text-[13px]"
              style={{ borderColor: "rgba(236, 245, 226, 0.25)", background: "rgba(255, 255, 255, 0.04)", color: "#ECF5E2" }}
            >
              {enrollment.recovery_codes.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
            <button
              onClick={finishSetup}
              className="btn-stamped self-start bg-gold text-void border-2 border-void rounded-[2px] px-5 py-2.5 text-sm font-bold tracking-[0.04em] uppercase cursor-pointer"
              style={{ boxShadow: "#291100 4px 4px 0px" }}
            >
              I've saved these
            </button>
          </div>
        )}

        {user.mfa_enabled && stage === "idle" && (
          <div className="flex flex-col gap-3 pt-1">
            {!showDisableForm ? (
              <button
                onClick={() => setShowDisableForm(true)}
                className="btn-stamped self-start text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer"
                style={{ background: "transparent", color: "#FF8A8A", border: "2px solid #FF8A8A", boxShadow: "#FF8A8A 4px 4px 0px" }}
              >
                Disable MFA
              </button>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-[12.5px]" style={{ color: "rgba(236, 245, 226, 0.72)" }}>
                  Confirm your password and a current code (or a recovery code) to disable MFA.
                </p>
                {/* Accessibility fix: placeholder text disappears the
                    moment someone starts typing and isn't a reliable
                    accessible name for every assistive technology --
                    aria-label gives these a real one without changing the
                    compact placeholder-only visual design. */}
                <input
                  type="password"
                  placeholder="Password"
                  aria-label="Password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  className="w-full max-w-[260px] rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
                  style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
                />
                <input
                  type="text"
                  placeholder="Code"
                  aria-label="Code"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  className="w-full max-w-[200px] rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
                  style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
                />
                <div className="flex gap-2.5">
                  <button
                    onClick={disableMfa}
                    disabled={busy || !disablePassword || !disableCode}
                    className="btn-stamped text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer disabled:opacity-40"
                    style={{ background: "transparent", color: "#FF8A8A", border: "2px solid #FF8A8A", boxShadow: "#FF8A8A 4px 4px 0px" }}
                  >
                    {busy ? "Disabling..." : "Confirm disable"}
                  </button>
                  <button
                    onClick={() => setShowDisableForm(false)}
                    disabled={busy}
                    className="btn-stamped text-[13px] font-bold tracking-[0.04em] uppercase rounded-[2px] px-4 py-2 cursor-pointer disabled:opacity-40"
                    style={{ background: "transparent", color: "#ECF5E2", border: "2px solid rgba(236, 245, 226, 0.4)", boxShadow: "rgba(236, 245, 226, 0.4) 4px 4px 0px" }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
