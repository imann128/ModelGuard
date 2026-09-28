import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "./Logo";
import { NotificationBell } from "./NotificationBell";

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen relative">
      {/* Fixed background: darkened/blurred finance-chart texture under a
          near-opaque gradient. See index.css for the exact filter values,
          copied from the supplied mockup rather than approximated. */}
      <div className="bg-texture-layer" />
      <div className="bg-gradient-layer" />

      <div className="relative z-10">
        <header
          className="border-b"
          style={{
            background: "rgba(15, 10, 5, 0.4)",
            backdropFilter: "blur(14px)",
            borderColor: "rgba(236, 245, 226, 0.1)",
          }}
        >
          <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-3 sm:py-[18px] flex items-center justify-between gap-3">
            <div className="flex items-center gap-4 sm:gap-8 min-w-0">
              <Link to="/models" className="flex items-center gap-2 sm:gap-3 shrink-0">
                <Logo size={28} />
                <span className="font-serif text-[15px] sm:text-[17px] font-semibold text-cream">ModelGuard</span>
              </Link>
              {/* A real site nav, not just a brand mark: Models is the main
                  functional section this build ships a UI for, shown at
                  every width rather than hidden below a breakpoint. Admin
                  joins it for users with that role (see docs/scope-cuts.md:
                  notifications/reports are still API-only). NavLink's
                  isActive gives each the underline a normal site nav item
                  gets, rather than pretending the brand mark itself is
                  "the nav". */}
              {user && (
                <nav className="flex items-center gap-6 text-[12.5px] sm:text-[13.5px] font-semibold">
                  <NavLink
                    to="/models"
                    className={({ isActive }) =>
                      `pb-1 border-b-2 transition-colors ${
                        isActive ? "text-gold border-gold" : "border-transparent hover:text-gold"
                      }`
                    }
                    style={({ isActive }) => ({ color: isActive ? undefined : "rgba(236, 245, 226, 0.75)" })}
                  >
                    Models
                  </NavLink>
                  {user.roles.includes("admin") && (
                    <NavLink
                      to="/admin"
                      className={({ isActive }) =>
                        `pb-1 border-b-2 transition-colors ${
                          isActive ? "text-gold border-gold" : "border-transparent hover:text-gold"
                        }`
                      }
                      style={({ isActive }) => ({ color: isActive ? undefined : "rgba(236, 245, 226, 0.75)" })}
                    >
                      Admin
                    </NavLink>
                  )}
                  <NavLink
                    to="/security"
                    className={({ isActive }) =>
                      `pb-1 border-b-2 transition-colors ${
                        isActive ? "text-gold border-gold" : "border-transparent hover:text-gold"
                      }`
                    }
                    style={({ isActive }) => ({ color: isActive ? undefined : "rgba(236, 245, 226, 0.75)" })}
                  >
                    Security
                  </NavLink>
                </nav>
              )}
            </div>
            {user && (
              <div
                className="flex items-center gap-3 sm:gap-5 text-[13px] sm:text-[13.5px] shrink-0"
                style={{ color: "rgba(236, 245, 226, 0.85)" }}
              >
                <NotificationBell />
                <span className="flex items-center gap-2">
                  <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-gold text-[12px] font-bold text-void shrink-0">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden md:inline" style={{ color: "rgba(236, 245, 226, 0.78)" }}>
                    {user.name} · {user.roles.join(", ")}
                  </span>
                </span>
                <button onClick={logout} className="shrink-0 cursor-pointer hover:text-gold transition-colors">
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="max-w-[1080px] mx-auto px-4 sm:px-6 py-6 sm:py-9">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
