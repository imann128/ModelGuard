import { Link } from "react-router-dom";
import cityChart from "../../assets/city-chart.webp";
import { ChartIcon, ListIcon, WorkflowIcon } from "../../components/Icons";
import { usePageTitle } from "../../lib/usePageTitle";
import { CtaBand } from "./CtaBand";

export function HomePage() {
  usePageTitle("");
  return (
    <>
      <section className="hero grid-bg">
        <div className="container">
          <div>
            <span className="tag">
              <span className="dot" />
              Model risk management
            </span>
            <h1>The model risk platform your audit committee actually wants</h1>
            <p className="lead">
              Model inventory, validation workflow, drift monitoring, and an audit trail that is immutable at the
              database layer, not just in a policy document.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary" to="/contact">
                Request a demo
              </Link>
              <Link className="btn btn-outline" to="/platform">
                Explore the platform
              </Link>
            </div>
          </div>
          <figure className="hero-art">
            <div className="polaroid">
              <img src={cityChart} alt="City skyline with a model performance line chart" width="356" height="340" fetchPriority="high" />
              <figcaption>model drift, visualised.</figcaption>
            </div>
            <span className="sticker s1">PSI · KS · AUC · Gini</span>
            <span className="sticker s2">5 RBAC roles</span>
          </figure>
        </div>
      </section>

      <div className="beads" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <section className="band-dark section tight-top">
        <div className="container center">
          <span className="eyebrow">Where the rigor shows up</span>
          <h2>Engineering rigor, not a marketing claim</h2>
          <div className="tickets">
            <div className="ticket"><small>Enforced</small><strong>DB-level</strong><span>append-only audit log</span></div>
            <div className="ticket"><small>Guarded</small><strong>5 roles</strong><span>permissions checked server-side</span></div>
            <div className="ticket"><small>Structured</small><strong>4 stages</strong><span>validation state machine</span></div>
            <div className="ticket"><small>Verified</small><strong>by hand</strong><span>PSI, KS, AUC, Gini ground truth</span></div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container center">
          <span className="eyebrow">The validation workflow</span>
          <h2>A state machine, not a status field</h2>
          <div className="flow" aria-label="Workflow stages">
            <span>Submitted</span>
            <span>Under review</span>
            <span className="hl">Challenge</span>
            <span>Signed off</span>
          </div>
          <p className="muted lead-center">
            No model owner signs off their own model. The conflict-of-interest rule is enforced on the server, not
            just written in a policy.
          </p>
        </div>
      </section>

      <section className="section no-top">
        <div className="container center">
          <span className="eyebrow">What ModelGuard does</span>
          <h2>Everything a model needs, from registration to sign-off</h2>
          <div className="cards-3 text-left">
            <Link className="card" to="/platform#inventory">
              <div className="icon"><ListIcon /></div>
              <h3>Model inventory</h3>
              <p>Every model, owner, tier and status in one searchable register.</p>
              <span className="link-arrow">Learn more →</span>
            </Link>
            <Link className="card" to="/platform#workflow">
              <div className="icon"><WorkflowIcon /></div>
              <h3>Validation workflow</h3>
              <p>Submit, review, challenge and sign off, with every step recorded.</p>
              <span className="link-arrow">Learn more →</span>
            </Link>
            <Link className="card" to="/platform#monitoring">
              <div className="icon"><ChartIcon /></div>
              <h3>Drift monitoring</h3>
              <p>PSI, KS, AUC, Gini and backtesting tracked over time, with alerts on breaches.</p>
              <span className="link-arrow">Learn more →</span>
            </Link>
          </div>
        </div>
      </section>
      <CtaBand
        title="Model risk doesn't wait for Monday."
        text="See how ModelGuard turns model governance from a spreadsheet chore into a workflow your auditors can trust."
      />
    </>
  );
}
