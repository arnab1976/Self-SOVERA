import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export const Logo = ({ sub = true, light = true }: { sub?: boolean; light?: boolean }) => (
  <div className="flex items-center gap-2.5">
    <svg viewBox="0 0 40 40" className="h-8 w-8">
      <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#818cf8" /><stop offset="1" stopColor="#34d399" /></linearGradient></defs>
      <path d="M20 3 L35 9 V20 C35 29 28.5 35 20 37 C11.5 35 5 29 5 20 V9 Z" fill="url(#lg)" />
      <path d="M13 21 l5 5 l9 -11" stroke="#0b1020" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <div className={`font-extrabold tracking-[.14em] ${light ? "text-white" : "text-slate-900"}`}>
      SOVERA{sub && <div className="text-[10px] font-medium tracking-[.08em] text-slate-400">SOVEREIGN AI GATEWAY</div>}
    </div>
  </div>
);

const LV = ["bg-sky-100 text-sky-800", "bg-indigo-100 text-indigo-800", "bg-amber-100 text-amber-800", "bg-red-100 text-red-800"];
const LVN = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
export const Level = ({ l }: { l: string }) => (
  <span className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${LV[LVN.indexOf(l)] ?? ""}`}>{l}</span>
);

export const Decision = ({ d }: { d: string }) => {
  const c = !d ? "bg-slate-100 text-slate-600" : d.startsWith("DENY") ? "bg-red-50 text-red-700" : d.startsWith("FALLBACK") ? "bg-amber-50 text-amber-700"
    : d.includes("CLOUD") ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700";
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold ${c}`}>{d || "—"}</span>;
};

export const Badge = ({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "red" | "amber" | "brand" | "sky" }) => {
  const t = { slate: "bg-slate-100 text-slate-700", green: "bg-emerald-50 text-emerald-700", red: "bg-red-50 text-red-700",
    amber: "bg-amber-50 text-amber-700", brand: "bg-brand-50 text-brand-700", sky: "bg-sky-50 text-sky-700" }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${t}`}>{children}</span>;
};

export const Card = ({ title, action, children, className = "" }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <div className={`card min-w-0 ${className}`}>
    {(title || action) && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-[15px] font-semibold">{title}</h3>{action}</div>}
    {children}
  </div>
);

export const Stat = ({ label, value, foot }: { label: string; value: ReactNode; foot?: ReactNode }) => (
  <div className="card p-4"><div className="text-xs font-semibold text-slate-500">{label}</div><div className="mt-1 text-[26px] font-bold tracking-tight">{value}</div>{foot && <div className="mt-1">{foot}</div>}</div>
);

export const Switch = ({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
  <button disabled={disabled} onClick={() => onChange(!on)}
    className={`relative h-[22px] w-[38px] flex-none rounded-full transition disabled:opacity-40 ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
    <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[19px]" : "left-[3px]"}`} />
  </button>
);

export const Bar = ({ pct, tone }: { pct: number; tone?: string }) => (
  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
    <div className={`h-full rounded-full transition-all ${tone ?? (pct > 90 ? "bg-red-500" : pct > 70 ? "bg-amber-500" : "bg-brand-500")}`} style={{ width: `${Math.min(pct, 100)}%` }} />
  </div>
);

export const Modal = ({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) =>
  !open ? null : (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-3 text-lg font-semibold">{title}</h3>{children}
      </div>
    </div>
  );

export const Locked = ({ children = "Read-only for your role" }: { children?: ReactNode }) => (
  <div className="mb-3 inline-block rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-700">🔒 {children}</div>
);

const ToastCtx = createContext<(m: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; m: string }[]>([]);
  const push = useCallback((m: string) => {
    const id = Math.random();
    setItems((x) => [...x, { id, m }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2">
        {items.map((i) => <div key={i.id} className="max-w-sm rounded-xl bg-night px-4 py-2.5 text-sm text-white shadow-xl">{i.m}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
