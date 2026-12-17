import { Link } from "react-router-dom";
import { usePageTitle } from "../lib/usePageTitle";

export function NotFoundPage() {
  usePageTitle("Page not found");
  return (
    <main id="main" className="not-found grid-bg">
      <div>
        <span className="eyebrow">404</span>
        <h1>That page doesn't exist</h1>
        <p className="muted">The link may be out of date, or the page may have moved.</p>
        <div className="cta-actions">
          <Link className="btn btn-primary" to="/">
            Go to the home page
          </Link>
          <Link className="btn btn-outline" to="/dashboard">
            Open the app
          </Link>
        </div>
      </div>
    </main>
  );
}
