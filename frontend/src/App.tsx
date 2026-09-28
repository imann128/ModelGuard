import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAuth } from "./auth/RequireAuth";
import { RequireAdmin } from "./auth/RequireAdmin";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { ModelDetailPage } from "./pages/ModelDetailPage";
import { ModelListPage } from "./pages/ModelListPage";
import { AdminPage } from "./pages/AdminPage";
import { SecurityPage } from "./pages/SecurityPage";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/models" element={<ModelListPage />} />
          <Route path="/models/:id" element={<ModelDetailPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <AdminPage />
              </RequireAdmin>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/models" replace />} />
      </Routes>
    </AuthProvider>
  );
}
