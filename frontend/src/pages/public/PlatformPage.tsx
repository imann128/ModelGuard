import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePageTitle } from "../../lib/usePageTitle";
import { CtaBand } from "./CtaBand";

const SECTIONS = [
  { id: "inventory", label: "Inventory" },
  { id: "workflow", label: "Workflow" },
  { id: "monitoring", label: "Monitoring" },
  { id: "reporting", label: "Reporting" },
];

const ROLES = [
  ["Model Owner", "Registers models, uploads documentation, responds to challenges."],
  ["Validator", "Independently reviews models, records findings and raises challenges. Never on their own models."],
  ["MRM Committee", "Assigns risk tiers with a written rationale and gives final sign-off."],
  ["Auditor", "Read-only access to everything, including the full audit trail."],
  ["Admin", "Manages user accounts and roles. No model decisions."],
];

function MockBar() {
  return (
    <div className="mock-bar" aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
}

export function PlatformPage() {
  usePageTitle("Platform");
  const [active, setActive] = useState("inventory");

  // Sub-navigation highlights the section currently on screen (A02 interaction).
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <section className="page-head grid-bg">
        <div className="container">
          <div className="crumbs">
            <Link to="/">Home</Link> / Platform
          </div>
          <h1>One platform for the whole model lifecycle</h1>
          <p className="muted page-lead">
            From the day a model is registered to the day it is signed off, and every month it is monitored after that.
          </p>
        </div>
      </section>
      <nav className="subnav" aria-label="Platform sections">
        <div className="container pill-row">
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              className={`chip${active === s.id ? " active" : ""}`}
              href={`#${s.id}`}
              aria-current={active === s.id ? "true" : undefined}
            >
              {s.label}
            </a>
          ))}
        </div>
      </nav>
      <div className="container">
        <article className="feature-row" id="inventory">
          <div>
            <span className="eyebrow">Inventory</span>
            <h2>One register for every model</h2>
            <p className="muted">
              Stop chasing spreadsheets. Each model has an owner, a risk tier, a purpose and a status, all searchable
              and filterable.
            </p>
            <ul>
              <li>Register a model in under a minute</li>
              <li>Tier 1 to 3 risk classification with written rationale</li>
              <li>Search, filter and sort, run as database queries</li>
            </ul>
          </div>
          <div className="feature-media">
            <div className="mock">
              <MockBar />
              <table>
                <thead>
                  <tr><th scope="col">Model</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  <tr className="static"><td><span className="name">Credit scorecard v3</span></td><td><span className="status st-under_review">Under review</span></td></tr>
                  <tr className="static"><td><span className="name">Card fraud detector</span></td><td><span className="status st-challenge">Challenge</span></td></tr>
                  <tr className="static"><td><span className="name">IFRS 9 PD model</span></td><td><span className="status st-sign_off">Signed off</span></td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>
        <article className="feature-row" id="workflow">
          <div>
            <span className="eyebrow">Workflow</span>
            <h2>Validation as a state machine</h2>
            <p className="muted">
              Models move through four defined states. Each transition has its own permission check and is written to
              the audit trail in the same database transaction.
            </p>
            <ul>
              <li>Submitted, Under review, Challenge, Signed off</li>
              <li>Owners can never validate their own model</li>
              <li>Challenges must loop back through review</li>
            </ul>
          </div>
          <div className="feature-media">
            <div className="mock">
              <MockBar />
              <div className="stepper">
                <div className="step done"><i>✓</i>Submitted</div>
                <div className="step done"><i>✓</i>Review</div>
                <div className="step current"><i>3</i>Challenge</div>
                <div className="step"><i>4</i>Sign-off</div>
              </div>
              <div className="finding">
                <strong>Challenge raised by Validator</strong>
                <small>PSI drift above threshold · awaiting owner response</small>
              </div>
            </div>
          </div>
        </article>
        <article className="feature-row" id="monitoring">
          <div>
            <span className="eyebrow">Monitoring</span>
            <h2>Drift monitoring with real thresholds</h2>
            <p className="muted">
              Population Stability Index, KS, AUC, Gini and a backtest score are tracked over time. Breaching a
              threshold notifies the owner and the validator.
            </p>
            <ul>
              <li>Metrics tested against hand-computed answers</li>
              <li>Per-model, per-metric thresholds</li>
              <li>Correct direction for each metric (PSI higher is worse, AUC lower is worse)</li>
            </ul>
          </div>
          <div className="feature-media">
            <div className="mock">
              <MockBar />
              <div className="pill-row" aria-hidden="true">
                <span className="chip active">PSI</span>
                <span className="chip">KS</span>
                <span className="chip">AUC</span>
              </div>
              <svg viewBox="0 0 390 170" aria-hidden="true">
                <line x1="10" x2="385" y1="90" y2="90" stroke="#a3243b" strokeDasharray="6 5" />
                <polyline points="20,150 70,145 120,140 170,128 220,118 270,104 320,92 370,70" fill="none" stroke="#5b0015" strokeWidth="2.5" />
                <circle cx="370" cy="70" r="5" fill="#a3243b" />
              </svg>
            </div>
          </div>
        </article>
        <article className="feature-row" id="reporting">
          <div>
            <span className="eyebrow">Reporting</span>
            <h2>Audit-ready, by design</h2>
            <p className="muted">
              Generate the documents an auditor asks for, straight from the record. The database rejects edits to the
              audit log, and a hash chain exposes tampering.
            </p>
            <ul>
              <li>Per-model audit package (PDF)</li>
              <li>Portfolio summary (Excel)</li>
              <li>Hash-chained, append-only audit log</li>
            </ul>
          </div>
          <div className="feature-media">
            <div className="mock">
              <MockBar />
              <div className="mock-grid">
                <div className="panel">
                  <strong>Audit package</strong>
                  <p className="muted">PDF · workflow, findings, metrics, audit trail</p>
                </div>
                <div className="panel">
                  <strong>Portfolio summary</strong>
                  <p className="muted">XLSX · one row per model</p>
                </div>
              </div>
              <p className="mono muted hash">entry_hash = sha256(prev_hash + row)</p>
            </div>
          </div>
        </article>
      </div>
      <section className="section">
        <div className="container center">
          <span className="eyebrow">Separation of duties</span>
          <h2>Built around five roles</h2>
          <div className="roles text-left">
            {ROLES.map(([title, text]) => (
              <div className="role" key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <CtaBand title="See it with your own models." text="Book a walkthrough of the full validation workflow, from registration to sign-off." />
    </>
  );
}
