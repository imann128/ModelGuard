import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { errorMessage } from "../api/client";
import dollars from "../assets/dollars.webp";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "../components/Logo";
import { usePageTitle } from "../lib/usePageTitle";

/** Sign in, with a second step for accounts that have TOTP MFA enabled. */
export function LoginPage() {
  usePageTitle("Sign in");
  const { user, login, verifyMfa } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={from} replace />;

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const errs: typeof fieldErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Enter your password.";
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setSubmitting(true);
    try {
      const outcome = await login(email, password);
      if (outcome.mfaRequired) {
        setMfaToken(outcome.mfaToken);
      } else {
        navigate(from, { replace: true });
      }
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError(status === 401 ? "Invalid email or password." : errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!mfaToken || !code.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaToken, code.trim());
      navigate(from, { replace: true });
    } catch {
      setError("Invalid or expired code. You can also use a recovery code.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main id="main" className="login">
      <section className="login-brand">
        <Logo />
        <img src={dollars} alt="Abstract collage of currency" width="480" height="300" decoding="async" />
        <div>
          <blockquote>
            "Every write is logged, every validation is state-checked, and no finding disappears into a comment thread."
          </blockquote>
          <p className="back-wrap">
            <Link to="/" className="back-link">
              ← Back to website
            </Link>
          </p>
        </div>
      </section>
      <section className="login-form">
        {mfaToken ? (
          <form noValidate onSubmit={submitCode}>
            <h1>Two-step check</h1>
            <p className="muted">Enter the 6-digit code from your authenticator app, or one of your recovery codes.</p>
            {error && (
              <div className="alert alert-danger show" role="alert">
                {error}
              </div>
            )}
            <div className="field">
              <label htmlFor="l-code">Code</label>
              <input
                id="l-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <button className="btn btn-primary btn-block btn-tall" type="submit" disabled={submitting}>
              {submitting ? "Verifying..." : "Verify code"}
            </button>
            <p className="hint">
              <button type="button" className="link-btn" onClick={() => { setMfaToken(null); setCode(""); setError(null); }}>
                Use a different account
              </button>
            </p>
          </form>
        ) : (
          <form noValidate onSubmit={submitPassword}>
            <Link to="/" className="crumbs">
              ← Back to website
            </Link>
            <h1>Sign in</h1>
            <p className="muted">Access your organisation's model inventory.</p>
            {error && (
              <div className="alert alert-danger show" role="alert">
                {error}
              </div>
            )}
            <div className={`field${fieldErrors.email ? " invalid" : ""}`}>
              <label htmlFor="l-email">Email</label>
              <input
                id="l-email"
                type="email"
                autoComplete="username"
                placeholder="name@organisation.com"
                value={email}
                aria-invalid={!!fieldErrors.email}
                aria-describedby="l-email-err"
                onChange={(e) => setEmail(e.target.value)}
              />
              <div className="err" id="l-email-err">{fieldErrors.email}</div>
            </div>
            <div className={`field${fieldErrors.password ? " invalid" : ""}`}>
              <label htmlFor="l-pass">Password</label>
              <div className="pw-wrap">
                <input
                  id="l-pass"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  aria-invalid={!!fieldErrors.password}
                  aria-describedby="l-pass-err"
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <div className="err" id="l-pass-err">{fieldErrors.password}</div>
            </div>
            <button className="btn btn-primary btn-block btn-tall" type="submit" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign in"}
            </button>
            <p className="hint">
              Accounts are created by an Admin. Your role decides what you can do: Validators review and challenge,
              Model Owners register and respond, the MRM Committee assigns tiers and signs off.
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
