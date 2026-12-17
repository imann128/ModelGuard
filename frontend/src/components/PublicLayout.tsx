import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "./Logo";

const LINKS = [
  { to: "/", label: "Home" },
  { to: "/platform", label: "Platform" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

/** Shared frame for the four public pages: sticky nav, footer, skip link. */
export function PublicLayout() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  // Close the mobile menu and jump to the top (or to a #section) on navigation.
  useEffect(() => {
    setMenuOpen(false);
    if (location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  return (
    <>
      <a className="btn btn-primary btn-sm skip-link" href="#main">
        Skip to content
      </a>
      <header className={`site-nav${menuOpen ? " open" : ""}`}>
        <div className="container">
          <nav className="nav-links" aria-label="Main" id="main-nav">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <Logo />
          <button
            className="nav-toggle"
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
          <div className="nav-cta">
            {user ? (
              <Link className="btn btn-primary btn-sm" to="/dashboard">
                Open app
              </Link>
            ) : (
              <>
                <Link className="btn btn-outline btn-sm" to="/login">
                  Sign in
                </Link>
                <Link className="btn btn-primary btn-sm" to="/contact">
                  Request a demo
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <Logo />
            <p className="muted footer-blurb">
              Model inventory, validation workflow, drift monitoring and an audit trail you can defend.
            </p>
          </div>
          <div>
            <h2 className="h4">Product</h2>
            <ul>
              <li><Link to="/platform">Platform</Link></li>
              <li><Link to="/platform#workflow">Workflow</Link></li>
              <li><Link to="/login">Sign in</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="h4">Company</h2>
            <ul>
              <li><Link to="/about">About</Link></li>
              <li><Link to="/contact">Contact</Link></li>
            </ul>
          </div>
          <div>
            <p className="disclaimer">
              Regulatory mappings shown in-product are illustrative theme-level references, not legal or compliance
              advice. CS344 Web Engineering project, sample data only.
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
