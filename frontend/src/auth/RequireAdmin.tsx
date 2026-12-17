import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

// Nested inside RequireAuth (see App.tsx), so `user` is already guaranteed
// non-null by the time this renders -- this only adds the role check on
// top. Same caveat as RequireAuth itself: this is UX only, not the actual
// security boundary. Every admin endpoint re-checks the admin role
// server-side (require_roles(RoleName.ADMIN) in app/api/deps.py); this
// just keeps a non-admin from seeing a page full of 403s.
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user?.roles.includes("admin")) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}
