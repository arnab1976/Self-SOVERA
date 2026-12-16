import { useState } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Stat, useToast } from "../components/ui";
import { download, fmt, inr } from "../lib/api";
import { usePoll } from "../lib/hooks";

export default function FinOps() {
  const toast = useToast();
  const [days, setDays] = useState(1);
  const [u] = usePoll<any[]>(`/admin/usage/summary?days=${days}`, 5000);
  const [m, setM] = useState({ gpu: 90, tps: 1200, util: 55 });
  const rows = u ?? [];
  const tot = rows.reduce((a, r) => ({ cost: a.cost + r.cost_inr, tok: a.tok + r.tokens, priv: a.priv + r.private_tokens, cloud: a.cloud + r.cloud_tokens, den: a.den + r.denied }), { cost: 0, tok: 0, priv: 0, cloud: 0, den: 0 });
  const perM = m.tps && m.util ? m.gpu / (m.tps * 3600 * (m.util / 100)) * 1e6 : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><span className="muted">Window</span>{[1, 7, 30].map((d) => <button key={d} className={d === days ? "btn-primary btn-sm" : "btn-ghost btn-sm"} onClick={() => setDays(d)}>{d === 1 ? "Today" : `${d} days`}</button>)}
        <div className="flex-1" /><button className="btn-ghost btn-sm" onClick={() => download(`/admin/usage/chargeback.csv?days=${days}`, "sovera-chargeback.csv").then(() => toast("⬇ Chargeback CSV downloaded")).catch((e) => toast("❌ " + e.message))}>⬇ Chargeback CSV</button></div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Spend" value={inr(tot.cost)} /><Stat label="Tokens served" value={fmt(tot.tok)} />
        <Stat label="Private share of tokens" value={tot.tok ? Math.round((tot.priv / tot.tok) * 100) + "%" : "—"} /><Stat label="Denied requests" value={fmt(tot.den)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Tokens by tenant">
          <div className="h-72"><ResponsiveContainer><BarChart data={rows}><CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" /><XAxis dataKey="tenant_id" fontSize={11} /><YAxis fontSize={11} tickFormatter={fmt} /><Tooltip /><Legend />
            <RBar dataKey="private_tokens" stackId="a" fill="#10b981" name="Private" /><RBar dataKey="cloud_tokens" stackId="a" fill="#60a5fa" name="Cloud" /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Cost by tenant">
          <table className="w-full"><thead><tr>{["Tenant", "Requests", "Tokens", "Cost"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => <tr key={r.tenant_id}><td className="td"><b>{r.name}</b><div className="muted">{r.business_unit}</div></td><td className="td">{fmt(r.requests)}</td><td className="td">{fmt(r.tokens)}</td><td className="td font-semibold">{inr(r.cost_inr)}</td></tr>)}</tbody></table>
          {!rows.length && <div className="muted p-4">No usage in this window.</div>}
        </Card>
      </div>
      <Card title="Self-hosted cost model" action={<span className="muted">Illustrative — use your GPU price and measured throughput</span>}>
        <div className="grid grid-cols-3 gap-3">
          {([["gpu", "GPU cost per hour (₹)"], ["tps", "Sustained output tokens / s"], ["util", "Utilisation %"]] as const).map(([k, l]) => <div key={k}><label className="label">{l}</label><input className="input" type="number" value={m[k]} onChange={(e) => setM({ ...m, [k]: +e.target.value })} /></div>)}
        </div>
        <div className="mt-3 rounded-xl border border-brand-100 bg-brand-50 p-3 text-sm">🧮 Estimated self-hosted cost: <b>₹{perM.toFixed(2)} per 1M output tokens</b> at {m.util}% utilisation. Doubling utilisation halves this — idle GPUs are the main cost driver.</div>
      </Card>
    </div>
  );
}
