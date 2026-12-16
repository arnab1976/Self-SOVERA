import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Bar, Card, Level, Stat } from "../components/ui";
import { fmt, inr } from "../lib/api";
import { usePoll } from "../lib/hooks";

const DCOL: Record<string, string> = {
  ALLOW_PRIVATE: "#10b981", FALLBACK_PRIVATE: "#34d399", ALLOW_CLOUD: "#60a5fa", FALLBACK_CLOUD: "#93c5fd",
  DENY_SENSITIVITY: "#fb923c", DENY_QUOTA: "#f59e0b", DENY_NO_COMPLIANT_ENDPOINT: "#ef4444", DENY_POLICY_ERROR: "#b91c1c", DENY_VALIDATION: "#94a3b8",
};

export default function Dashboard() {
  const [s] = usePoll<any>("/admin/stats?minutes=30", 4000);
  if (!s) return <div className="muted">Loading…</div>;
  const k = s.kpis;
  const dec = Object.entries(s.decisions as Record<string, number>).map(([name, value]) => ({ name, value }));
  const sens = s.sensitivity as Record<string, number>;
  const maxS = Math.max(1, ...Object.values(sens));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Requests / min (5-min avg)" value={k.requests_per_min} />
        <Stat label="Served on private models" value={k.private_share == null ? "—" : k.private_share + "%"} />
        <Stat label="Residency violations (all time)" value={<span className="text-emerald-600">{k.residency_violations_all_time}</span>} foot={<Badge tone="green">fail-closed active</Badge>} />
        <Stat label="Private TTFT P95" value={k.ttft_p95_private_ms == null ? "—" : k.ttft_p95_private_ms + " ms"} />
        <Stat label="Spend (last 30 min)" value={inr(k.cost_inr)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Traffic by outcome · last 30 minutes" className="lg:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <AreaChart data={s.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="t" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip />
                <Area type="monotone" dataKey="private" stackId="1" stroke="#10b981" fill="#10b981" fillOpacity={0.8} name="Private" />
                <Area type="monotone" dataKey="cloud" stackId="1" stroke="#60a5fa" fill="#60a5fa" fillOpacity={0.8} name="Approved cloud" />
                <Area type="monotone" dataKey="denied" stackId="1" stroke="#f87171" fill="#f87171" fillOpacity={0.8} name="Denied" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Decisions">
          {dec.length ? (<div className="flex items-center gap-3">
            <div className="h-44 w-44 flex-none"><ResponsiveContainer><PieChart><Pie data={dec} dataKey="value" innerRadius={48} outerRadius={78} paddingAngle={1}>
              {dec.map((d) => <Cell key={d.name} fill={DCOL[d.name] ?? "#94a3b8"} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
            <div className="flex-1 space-y-1 text-[11px]">{dec.map((d) => <div key={d.name} className="flex justify-between gap-2"><span className="font-mono"><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: DCOL[d.name] }} />{d.name}</span><b>{d.value}</b></div>)}</div>
          </div>) : <div className="muted">No traffic yet. Run <code>make traffic</code> or use the Playground.</div>}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Sensitivity mix">
          {Object.entries(sens).map(([l, v]) => <div key={l} className="my-2 grid grid-cols-[110px_1fr_40px] items-center gap-2 text-sm"><Level l={l} /><Bar pct={(v / maxS) * 100} tone={["bg-sky-400", "bg-indigo-400", "bg-amber-500", "bg-red-500"][["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"].indexOf(l)]} /><b className="text-right">{v}</b></div>)}
          <div className="muted mt-2">{k.upgrades} requests raised by PII detection or tenant floor</div>
        </Card>
        <Card title="Endpoint health">
          {s.endpoints.map((e: any) => (
            <div key={e.id} className="flex items-center gap-3 border-b border-slate-100 py-2 last:border-0">
              <span className={`h-2 w-2 rounded-full ${e.healthy ? "bg-emerald-500" : "bg-red-500"}`} />
              <div className="flex-1"><b className="text-sm">{e.name}</b><div className="muted">{e.model_name} · {e.location === "cloud" ? "☁️ cloud" : "🔒 private"}</div></div>
              <Badge tone={e.healthy ? "green" : "red"}>{!e.enabled ? "disabled" : e.healthy ? "healthy" : e.breaker_open ? "breaker open" : "down"}</Badge>
            </div>))}
        </Card>
        <Card title="Runtime">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Active policy</span><Badge tone="brand">v{s.policy_version}</Badge></div>
            <div className="flex justify-between"><span>Classifier</span><Badge tone={s.chaos.classifier_down ? "red" : "green"}>{s.chaos.classifier_down ? "unavailable → RESTRICTED" : "healthy"}</Badge></div>
            <div className="flex justify-between"><span>Policy engine</span><Badge tone={s.chaos.opa_down ? "red" : "green"}>{s.chaos.opa_down ? "unavailable → deny" : "healthy"}</Badge></div>
            <div className="flex justify-between"><span>Requests in window</span><b>{fmt(k.requests)}</b></div>
          </div>
        </Card>
      </div>
      <Card title="Tenant budget burn (today)">
        {s.budgets.map((b: any) => (
          <div key={b.tenant_id} className="my-2 grid grid-cols-[220px_1fr_170px] items-center gap-3 text-sm">
            <b>{b.name}</b><Bar pct={(b.used / b.budget) * 100} /><span className="text-right">{fmt(b.used)} / {fmt(b.budget)} <span className="muted">({Math.round((b.used / b.budget) * 100)}%)</span></span>
          </div>))}
      </Card>
    </div>
  );
}
