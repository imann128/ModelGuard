import { Link } from "react-router-dom";
import { usePageTitle } from "../../lib/usePageTitle";

const TEAM = [
  ["IN", "Iman Naeem", "Backend, data and security: schema, model records, workflow data, authentication, RBAC, audit logging"],
  ["LN", "Laiba Nasir", "Frontend and UX: pages, forms, workflow UI, monitoring charts, notifications"],
  ["AZ", "Ailya Zainab", "Metrics and reporting: metric validation, report generation, regulatory reference, documentation"],
];

const PRINCIPLES = [
  ["01", "Enforced, not documented", "If a rule matters, the database or the server enforces it. A policy document is not a control."],
  ["02", "Verified by hand", "Every risk metric is tested against an answer worked out independently on paper."],
  ["03", "Honest about scope", "What we haven't built is written down, sized and explained, not hidden."],
];

export function AboutPage() {
  usePageTitle("About");
  return (
    <>
      <section className="page-head grid-bg">
        <div className="container">
          <div className="crumbs">
            <Link to="/">Home</Link> / About
          </div>
          <h1>Why we built ModelGuard</h1>
          <p className="muted page-lead">
            Banks rely on statistical models for lending, fraud and provisioning decisions. When those models are
            governed through email threads and spreadsheets, nobody can prove what was reviewed, by whom, or when.
          </p>
        </div>
      </section>
      <section className="section">
        <div className="container two-col">
          <div className="card">
            <span className="eyebrow">The problem</span>
            <h2 className="h3">Governance that can't be proven</h2>
            <p>
              Validation status lives in spreadsheets, findings get lost in comment threads, and anyone with database
              access could quietly change the record. Model drift is noticed late, if at all.
            </p>
          </div>
          <div className="card">
            <span className="eyebrow">Our approach</span>
            <h2 className="h3">Make the rules part of the system</h2>
            <p>
              ModelGuard encodes the validation process as a state machine, checks every permission on the server,
              monitors drift automatically, and stores the audit trail in a hash-chained log that the database refuses to edit.
            </p>
          </div>
        </div>
      </section>
      <section className="section no-top">
        <div className="container center">
          <span className="eyebrow">The team</span>
          <h2>Who's behind it</h2>
          <div className="team team-3">
            {TEAM.map(([ini, name, role]) => (
              <div className="member" key={name}>
                <div className="avatar" aria-hidden="true">{ini}</div>
                <h3>{name}</h3>
                <p>{role}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="section band-dark">
        <div className="container">
          <span className="eyebrow">What we hold ourselves to</span>
          <div className="principles">
            {PRINCIPLES.map(([num, title, text]) => (
              <div key={num}>
                <div className="num">{num}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
