import { Link } from "react-router-dom";

export function CtaBand({ title, text }: { title: string; text: string }) {
  return (
    <section className="band-accent">
      <div className="container">
        <div className="cta-card">
          <div className="shield">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#F7F2E0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2 4 5v6c0 5 3.4 8.6 8 11 4.6-2.4 8-6 8-11V5l-8-3Z" />
            </svg>
          </div>
          <h2>{title}</h2>
          <p>{text}</p>
          <div className="cta-actions">
            <Link className="btn btn-primary" to="/contact">
              Request a demo
            </Link>
            <Link className="btn btn-outline" to="/login">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
