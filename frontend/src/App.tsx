import { Navigate, Route, Routes } from "react-router-dom";
import Shell from "./components/Shell";
import { can, useAuth } from "./lib/auth";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Traffic from "./pages/Traffic";
import Playground from "./pages/Playground";
import Models from "./pages/Models";
import Policies from "./pages/Policies";
import Tenants from "./pages/Tenants";
import FinOps from "./pages/FinOps";
import Benchmarks from "./pages/Benchmarks";
import Audit from "./pages/Audit";
import Settings from "./pages/Settings";

const PAGES: Record<string, () => JSX.Element> = {
  dashboard: Dashboard, traffic: Traffic, playground: Playground, models: Models, policies: Policies,
  tenants: Tenants, finops: FinOps, benchmarks: Benchmarks, audit: Audit, settings: Settings,
};

function Guard({ page }: { page: string }) {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (!can(user, page)) return <div className="card">🔒 Your role does not have access to this module.</div>;
  const P = PAGES[page];
  return <P />;
}

export default function App() {
  const { user, ready } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/console" element={ready && !user ? <Navigate to="/login" replace /> : <Shell />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        {Object.keys(PAGES).map((p) => <Route key={p} path={p} element={<Guard page={p} />} />)}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
