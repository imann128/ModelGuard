import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type LoginResult, type User } from "../api/client";

// What `login` resolves to: either the session is fully established
// (token already stored, `user` already refreshed), or the account has
// TOTP enabled and a second step is needed -- the caller (LoginPage) is
// handed the short-lived mfa_token to pass to `verifyMfa`.
type LoginOutcome = { mfaRequired: false } | { mfaRequired: true; mfaToken: string };

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<LoginOutcome>;
  verifyMfa: (mfaToken: string, code: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

// This context exists purely to drive the UI (show/hide buttons,
// route guards for a nicer UX). It is not a security boundary: every
// permission that actually matters is re-checked server-side in
// backend/app/api/deps.py, per Section 9 risk #4. Never add a check here
// and assume that's sufficient.
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = async () => {
    try {
      const res = await api.get<User>("/auth/me");
      setUser(res.data);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (localStorage.getItem("mg_token")) {
      fetchMe();
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string): Promise<LoginOutcome> => {
    const res = await api.post<LoginResult>("/auth/login", { email, password });
    if (res.data.mfa_required) {
      // No token to store yet -- password alone never establishes a
      // session on an MFA-enabled account (see backend app/api/routes/
      // auth.py's login()).
      return { mfaRequired: true, mfaToken: res.data.mfa_token! };
    }
    localStorage.setItem("mg_token", res.data.access_token!);
    await fetchMe();
    return { mfaRequired: false };
  };

  const verifyMfa = async (mfaToken: string, code: string) => {
    const res = await api.post("/auth/mfa/verify", { mfa_token: mfaToken, code });
    localStorage.setItem("mg_token", res.data.access_token);
    await fetchMe();
  };

  // Sign out = drop the token and do a full page load to /login. The user
  // state is deliberately not reset first: that would re-render the current
  // page's route guard, which redirects to sign-in remembering the page, so
  // the next sign-in (possibly by someone else on a shared computer) would
  // land on the previous user's page. The reload also clears everything the
  // previous user had loaded into memory.
  const logout = () => {
    localStorage.removeItem("mg_token");
    window.location.replace("/login");
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, verifyMfa, refreshUser: fetchMe, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
