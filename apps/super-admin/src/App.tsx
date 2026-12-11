import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { LoaderRing } from "./components/ui";
import { useAuth } from "./lib/auth";
import AcceptInvite from "./pages/AcceptInvite";
import AddClient from "./pages/AddClient";
import Analytics from "./pages/Analytics";
import AuditLogs from "./pages/AuditLogs";
import Billing from "./pages/Billing";
import ClientDetails from "./pages/ClientDetails";
import Clients from "./pages/Clients";
import Dashboard from "./pages/Dashboard";
import Features from "./pages/Features";
import Login from "./pages/Login";
import Plans from "./pages/Plans";
import Settings from "./pages/Settings";

export default function App() {
  const { status } = useAuth();

  return (
    <Routes>
      {/* For a new client administrator, who is not a platform user. */}
      <Route path="/accept-invite" element={<AcceptInvite />} />
      <Route
        path="*"
        element={
          status === "loading" ? (
            <div className="grid min-h-screen place-items-center">
              <LoaderRing />
            </div>
          ) : status !== "ready" ? (
            <Login />
          ) : (
            <Layout>
              <Routes>
                <Route index element={<Dashboard />} />
                <Route path="clients" element={<Clients />} />
                <Route path="clients/new" element={<AddClient />} />
                <Route path="clients/:id" element={<ClientDetails />} />
                <Route path="plans" element={<Plans />} />
                <Route path="features" element={<Features />} />
                <Route path="billing" element={<Billing />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="audit" element={<AuditLogs />} />
                <Route path="settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          )
        }
      />
    </Routes>
  );
}
