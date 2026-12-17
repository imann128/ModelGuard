import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../../api/client";
import { Field } from "../../components/Field";
import { usePageTitle } from "../../lib/usePageTitle";

const ROLES = ["Model owner / developer", "Model validator", "Risk committee", "Internal audit", "Other"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Form = { name: string; email: string; organisation: string; role: string; message: string; acknowledged: boolean };
const EMPTY: Form = { name: "", email: "", organisation: "", role: "", message: "", acknowledged: false };

/** Public "Request a demo" form. Submissions are stored in the database
 * (POST /api/contact-requests) and listed for Admins on the Admin page.
 * The browser checks the same rules as the server for quick feedback, but
 * the server's validation is the one that counts. */
export function ContactPage() {
  usePageTitle("Contact");
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (form.name.trim().length < 2) next.name = "Please enter your name.";
    if (!EMAIL_RE.test(form.email.trim())) next.email = "Please enter a valid email address.";
    if (form.organisation.trim().length < 2) next.organisation = "Please enter your organisation.";
    if (form.message.length > 2000) next.message = "Please keep the message under 2000 characters.";
    if (!form.acknowledged) next.acknowledged = "Please tick this box to continue.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      await api.post("/contact-requests", { ...form, email: form.email.trim() });
      setSentTo(form.name.trim().split(" ")[0] ?? form.name);
      setForm(EMPTY);
    } catch (err) {
      setServerError(errorMessage(err, "We couldn't send your request. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container contact-grid">
      <div>
        <div className="crumbs">
          <Link to="/">Home</Link> / Contact
        </div>
        <h1>Request a demo</h1>
        <p className="muted contact-intro">
          Tell us a little about your team and we'll walk you through the full workflow with sample models.
        </p>
        <dl className="facts">
          <dt>Email</dt>
          <dd>team@modelguard.example</dd>
          <dt>Location</dt>
          <dd>NUST SEECS, Islamabad</dd>
          <dt>Response time</dt>
          <dd>Within 2 working days</dd>
        </dl>
        <h2 className="h3 mt-44">FAQ</h2>
        <details className="faq">
          <summary>Is this connected to real bank data?</summary>
          <p>No. ModelGuard runs on PostgreSQL with seeded sample models only.</p>
        </details>
        <details className="faq">
          <summary>Which regulations does ModelGuard map to?</summary>
          <p>Mappings are illustrative, theme-level references (for example, SR 11-7 themes). They are not legal or compliance advice.</p>
        </details>
        <details className="faq">
          <summary>Can a validator approve their own model?</summary>
          <p>No. The conflict-of-interest rule is checked on the server for every workflow action.</p>
        </details>
      </div>
      <div>
        <div className="form-card">
          {sentTo ? (
            <div className="success show" role="status">
              <div className="tick" aria-hidden="true">✓</div>
              <h2>Thanks, {sentTo}.</h2>
              <p className="muted">Your request has been received. We'll be in touch within 2 working days.</p>
              <div className="cta-actions">
                <Link className="btn btn-primary" to="/platform">
                  Explore the platform
                </Link>
                <button className="btn btn-outline" type="button" onClick={() => setSentTo(null)}>
                  Send another
                </button>
              </div>
            </div>
          ) : (
            <form noValidate onSubmit={submit} aria-labelledby="demo-form-title">
              <h2 id="demo-form-title">Tell us about your team</h2>
              {serverError && (
                <div className="alert alert-danger show" role="alert">
                  {serverError}
                </div>
              )}
              <div className="form-row">
                <Field label="Full name *" error={errors.name}>
                  {(p) => <input {...p} autoComplete="name" placeholder="Your name" value={form.name} onChange={(e) => set("name", e.target.value)} />}
                </Field>
                <Field label="Work email *" error={errors.email}>
                  {(p) => <input {...p} type="email" autoComplete="email" placeholder="you@bank.com" value={form.email} onChange={(e) => set("email", e.target.value)} />}
                </Field>
              </div>
              <Field label="Organisation *" error={errors.organisation}>
                {(p) => <input {...p} autoComplete="organization" placeholder="Company name" value={form.organisation} onChange={(e) => set("organisation", e.target.value)} />}
              </Field>
              <Field label="Your role">
                {(p) => (
                  <select {...p} value={form.role} onChange={(e) => set("role", e.target.value)}>
                    <option value="">Select a role</option>
                    {ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Message" error={errors.message}>
                {(p) => <textarea {...p} rows={4} maxLength={2000} placeholder="How many models do you govern today?" value={form.message} onChange={(e) => set("message", e.target.value)} />}
              </Field>
              <div className={`consent${errors.acknowledged ? " invalid" : ""}`}>
                <label className="check">
                  <input type="checkbox" checked={form.acknowledged} aria-invalid={!!errors.acknowledged} aria-describedby="consent-err" onChange={(e) => set("acknowledged", e.target.checked)} />
                  I understand this is a student project and no real demo will be scheduled.
                </label>
                <div className="err" id="consent-err">{errors.acknowledged}</div>
              </div>
              <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
                {busy ? "Sending..." : "Send request"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
