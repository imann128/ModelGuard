import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "../components/Logo";
import { GlassCard } from "../components/GlassCard";

export function LoginPage() {
  const { login, verifyMfa } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Set once login() reports mfa_required -- switches the form to the
  // second step (code entry) without losing the pending mfa_token. Kept
  // as local component state, not AuthContext state: nothing about this
  // is a real session yet, so there's nothing for the rest of the app to
  // see until verifyMfa succeeds.
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const outcome = await login(email, password);
      if (outcome.mfaRequired) {
        setMfaToken(outcome.mfaToken);
      } else {
        navigate("/models");
      }
    } catch {
      setError("Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  const onVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(mfaToken!, code);
      navigate("/models");
    } catch {
      setError("Invalid or expired code. You can also use a recovery code.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative">
      <div className="bg-texture-layer" />
      <div className="bg-gradient-layer" />
      <div
        className="relative z-10 flex items-center justify-center"
        style={{ minHeight: "calc(100vh - 45px)" }}
      >
        <GlassCard
          as="form"
          onSubmit={mfaToken ? onVerifyMfa : onSubmit}
          className="flex flex-col gap-5 p-10 w-full max-w-[400px]"
        >
          <div className="flex items-center gap-3.5">
            <Logo size={40} />
            <div>
              <h1 className="font-serif text-[21px] font-semibold leading-[1.1] text-cream m-0">ModelGuard</h1>
              <p className="text-[12.5px] mt-0.5 tracking-wide uppercase" style={{ color: "rgba(236, 245, 226, 0.8)" }}>
                Model Risk Management
              </p>
            </div>
          </div>

          <div className="h-px" style={{ background: "rgba(236, 245, 226, 0.18)" }} />

          {error && (
            <div
              className="text-sm rounded px-3 py-2 border"
              style={{ color: "var(--color-danger)", background: "rgba(255, 138, 138, 0.12)", borderColor: "rgba(255, 138, 138, 0.4)" }}
            >
              {error}
            </div>
          )}

          {mfaToken ? (
            <>
              <p className="text-sm" style={{ color: "rgba(236, 245, 226, 0.78)" }}>
                Enter the 6-digit code from your authenticator app, or one of your recovery codes.
              </p>
              <Field label="Code" type="text" value={code} onChange={setCode} autoFocus />
              <button
                type="button"
                onClick={() => {
                  setMfaToken(null);
                  setCode("");
                  setError(null);
                }}
                className="text-left text-[12.5px] cursor-pointer hover:text-gold transition-colors"
                style={{ color: "rgba(236, 245, 226, 0.6)" }}
              >
                &larr; Back to email/password
              </button>
            </>
          ) : (
            <>
              <Field label="Email" type="email" value={email} onChange={setEmail} />
              <Field label="Password" type="password" value={password} onChange={setPassword} />
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-stamped w-full bg-gold text-void border-2 border-void rounded-[2px] py-2.5 text-sm font-bold tracking-[0.04em] uppercase cursor-pointer disabled:opacity-50"
            style={{ boxShadow: "#291100 4px 4px 0px" }}
          >
            {submitting ? "Verifying..." : mfaToken ? "Verify Code" : "Sign In"}
          </button>
        </GlassCard>
      </div>
    </div>
  );
}

function Field({
  label,
  type,
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  // Accessibility fix (found while writing this page's test suite, not by
  // inspection -- Testing Library's getByLabelText, which mirrors how a
  // screen reader resolves a label, failed outright here): a <label> next
  // to an <input> with no `htmlFor`/`id` pairing has no programmatic
  // association at all, despite looking correctly labeled visually.
  // useId() gives each Field instance its own stable id without the
  // caller having to invent and pass one.
  const id = useId();
  return (
    <div className="flex flex-col gap-[5px]">
      <label htmlFor={id} className="text-[12.5px] font-semibold tracking-wide" style={{ color: "rgba(236, 245, 226, 0.85)" }}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        required
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded text-sm text-cream px-3 py-2.5 border focus:outline-none focus:border-gold"
        style={{ background: "rgba(255, 255, 255, 0.06)", borderColor: "rgba(236, 245, 226, 0.25)" }}
      />
    </div>
  );
}
