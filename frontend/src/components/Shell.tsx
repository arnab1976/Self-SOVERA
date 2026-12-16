import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { can, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";
import { Logo } from "./ui";

const NAV: [string, [string, string, string][]][] = [
  ["MONITOR", [["dashboard", "◫", "Command center"], ["traffic", "⇄", "Live traffic"]]],
  ["BUILD", [["playground", "▷", "Playground"], ["models", "▦", "Models & endpoints"]]],
  ["GOVERN", [["policies", "⛨", "Routing policies"], ["tenants", "◎", "Tenants & keys"], ["audit", "☰", "Audit & compliance"]]],
  ["OPTIMISE", [["finops", "₹", "FinOps & chargeback"], ["benchmarks", "⚡", "Benchmark lab"]]],
  ["ADMIN", [["settings", "⚙", "Settings"]]],
];
const TITLES: Record<string, string> = Object.fromEntries(NAV.flatMap(([, items]) => items.map(([k, , n]) => [k, n])));
const ROLE_NAME = { admin: "Platform Administrator", security: "Security Officer", finops: "FinOps Analyst", developer: "Application Developer" };

export default function Shell() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const page = useLocation().pathname.split("/")[2] || "dashboard";
  const [health] = usePoll<any>("/healthz", 15000);
  return (
    <div className="grid min-h-screen grid-cols-[240px_1fr]">
      <aside className="sticky top-0 flex h-screen flex-col bg-night px-3 py-4 text-slate-300">
        <div className="px-2 pb-4"><Logo /></div>
        <nav className="flex-1 overflow-auto">
          {NAV.map(([g, items]) => {
            const vis = items.filter(([k]) => can(user, k));
            if (!vis.length) return null;
            return (
              <div key={g}>
                <div className="mx-2 mb-1 mt-4 text-[10.5px] font-bold tracking-[.14em] text-slate-500">{g}</div>
                {vis.map(([k, ic, n]) => (
                  <NavLink key={k} to={`/console/${k}`}
                    className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] ${isActive ? "bg-gradient-to-r from-brand-500/40 to-brand-500/5 text-white shadow-[inset_2px_0_0_#818cf8]" : "hover:bg-white/5"}`}>
                    <span className="w-4 text-center">{ic}</span>{n}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-white/10 px-2 pt-3 text-xs">
          <div className="font-semibold text-white">Bank of Example</div>
          <div className="text-slate-500">Policy v{health?.policy_version ?? "–"} · API {health?.status ?? "…"}</div>
          <div className="mt-2 flex gap-2">
            <button className="btn-sm btn border border-white/20 bg-white/5 text-white" onClick={() => { logout(); nav("/login"); }}>Switch user</button>
            <button className="btn-sm btn border border-white/20 bg-white/5 text-white" onClick={() => { logout(); nav("/"); }}>Exit</button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-3">
          <h2 className="text-lg font-semibold">{TITLES[page] ?? "SOVERA"}</h2>
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">DEMO WORKSPACE</span>
          <div className="flex-1" />
          <div className="text-right text-xs"><div className="font-semibold">{user?.name}</div><div className="text-slate-500">{user && ROLE_NAME[user.role]}</div></div>
          <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-emerald-400 text-sm font-bold text-white">{user?.name?.[0]}</div>
        </header>
        <main className="max-w-[1500px] p-6"><Outlet /></main>
      </div>
    </div>
  );
}
