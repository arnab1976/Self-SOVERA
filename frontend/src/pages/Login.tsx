import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Logo } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

const ICON: Record<string, string> = { admin: "🛠️", security: "🔐", finops: "💰", developer: "👩‍💻" };

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [cfg, setCfg] = useState<any>(null);
  const [sel, setSel] = useState("admin");
  const [err, setErr] = useState("");
  useEffect(() => { api("/auth/config").then(setCfg).catch((e) => setErr("Cannot reach the SOVERA API: " + e.message)); }, []);

  const go = async () => {
    try { await login(sel); nav("/console/dashboard"); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="relative flex flex-col justify-between overflow-hidden bg-night p-14 text-slate-300">
        <Logo />
        <div><h2 className="text-4xl font-bold text-white">Private AI.<br />Governed by design.</h2>
          <p className="mt-3 max-w-md text-slate-400">Sign in to the SOVERA console for <b className="text-white">Bank of Example</b>.</p></div>
        <div className="text-xs text-slate-500">SOVERA by Feuji</div>
      </div>
      <div className="flex max-w-xl flex-col justify-center p-14">
        {cfg?.mode === "oidc" ? (
          <>
            <h2 className="text-2xl font-bold">Sign in with your organisation</h2>
            <p className="muted mt-1">Single sign-on via {cfg.issuer}. Configure the OIDC redirect flow in <code>src/lib/auth.tsx</code>.</p>
          </>
        ) : (
          <>
            <h2 className="text-2xl font-bold">Choose a demo user</h2>
            <p className="muted mt-1">Development mode. In production SOVERA uses your enterprise SSO (Keycloak / Entra ID) with MFA.</p>
            <div className="my-5 grid grid-cols-2 gap-3">
              {(cfg?.demo_users ?? []).map((u: any) => (
                <button key={u.key} onClick={() => setSel(u.key)}
                  className={`rounded-2xl border-2 p-4 text-left transition ${sel === u.key ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:border-brand-400"}`}>
                  <div className="text-2xl">{ICON[u.role]}</div><b className="block text-sm">{u.name}</b><span className="muted">{u.sub}</span>
                </button>))}
            </div>
            <button className="btn-primary justify-center py-3" onClick={go} disabled={!cfg}>Enter console →</button>
            <p className="muted mt-3">Tip: use two different Security Officers to demonstrate four-eyes policy approval.</p>
          </>
        )}
        {err && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <Link to="/" className="btn-ghost btn-sm mt-6 w-max">← Back to website</Link>
      </div>
    </div>
  );
}
