import { useState, type FormEvent } from "react";
import { api, errorMessage, type MfaEnrollResult } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { useBreadcrumb } from "../components/Breadcrumb";
import { Field } from "../components/Field";
import { useToast } from "../components/Toast";
import { usePageTitle } from "../lib/usePageTitle";

type Stage = "idle" | "enrolling" | "showing-codes";

/** Self-service TOTP two-factor authentication for the signed-in user:
 * enroll -> confirm with a code -> (later) disable with password + code. */
export function SecurityPage() {
  usePageTitle("Security");
  useBreadcrumb([{ label: "Dashboard", to: "/dashboard" }, { label: "Security" }]);
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [stage, setStage] = useState<Stage>("idle");
  const [enrollment, setEnrollment] = useState<MfaEnrollResult | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const startEnroll = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<MfaEnrollResult>("/auth/mfa/enroll");
      setEnrollment(res.data);
      setStage("enrolling");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(confirmCode.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/mfa/confirm", { code: confirmCode.trim() });
      await refreshUser();
      setStage("showing-codes");
      toast("Two-factor authentication is on.");
    } catch (err) {
      setError(errorMessage(err, "That code didn't match. Check your app's clock and try again."));
    } finally {
      setBusy(false);
    }
  };

  const disable = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/mfa/disable", { password: disablePassword, code: disableCode.trim() });
      await refreshUser();
      setDisablePassword("");
      setDisableCode("");
      setStage("idle");
      toast("Two-factor authentication is off.");
    } catch (err) {
      setError(errorMessage(err, "Password or code was wrong."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-title">
        <div>
          <h1>Security</h1>
          <p className="muted subtitle">Protect your account with a one-time code from an authenticator app.</p>
        </div>
      </div>
      {error && <div className="alert alert-danger show" role="alert">{error}</div>}

      {stage === "showing-codes" && enrollment ? (
        <section className="panel">
          <h2>Save your recovery codes</h2>
          <p className="muted">Each code works once if you lose your phone. They will not be shown again.</p>
          <ul className="codes">
            {enrollment.recovery_codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <button className="btn btn-primary" onClick={() => { setStage("idle"); setEnrollment(null); }}>
            I've saved them
          </button>
        </section>
      ) : stage === "enrolling" && enrollment ? (
        <section className="panel">
          <h2>Scan this code</h2>
          <p className="muted">Scan with Google Authenticator, Microsoft Authenticator or similar, then enter the 6-digit code it shows.</p>
          <img className="qr" src={`data:image/png;base64,${enrollment.qr_code_png_base64}`} alt="QR code for your authenticator app" />
          <p className="small mt-14">Can't scan? Enter this key manually:</p>
          <p className="secret">{enrollment.secret}</p>
          <form noValidate onSubmit={confirm} className="mt-14">
            <Field label="6-digit code">
              {(p) => <input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={confirmCode} onChange={(e) => setConfirmCode(e.target.value)} />}
            </Field>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Checking..." : "Turn on two-factor"}
            </button>
          </form>
        </section>
      ) : user.mfa_enabled ? (
        <section className="panel">
          <h2>Two-factor authentication is on</h2>
          <p className="muted">To turn it off, confirm your password and a current code.</p>
          <form noValidate onSubmit={disable}>
            <Field label="Password">
              {(p) => <input {...p} type="password" autoComplete="current-password" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} />}
            </Field>
            <Field label="Code or recovery code">
              {(p) => <input {...p} autoComplete="one-time-code" value={disableCode} onChange={(e) => setDisableCode(e.target.value)} />}
            </Field>
            <button className="btn btn-outline" type="submit" disabled={busy}>
              Turn off two-factor
            </button>
          </form>
        </section>
      ) : (
        <section className="panel">
          <h2>Two-factor authentication is off</h2>
          <p className="muted">With it on, signing in needs your password and a code from your phone, so a stolen password alone is not enough.</p>
          <button className="btn btn-primary" onClick={startEnroll} disabled={busy}>
            Set up two-factor
          </button>
        </section>
      )}
    </>
  );
}
