import { useState } from "react";
import { Badge, Bar, Card, Level, Modal, useToast } from "../components/ui";
import { fmt, LEVELS, patch, post } from "../lib/api";
import { is, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";

export default function Tenants() {
  const { user } = useAuth();
  const toast = useToast();
  const [ts, reload] = usePoll<any[]>("/admin/tenants", 5000);
  const [newKey, setNewKey] = useState<any>(null);
  const [budget, setBudget] = useState<any>(null);
  const [create, setCreate] = useState(false);
  const [n, setN] = useState({ id: "collections", name: "Collections Assistant", business_unit: "Retail Collections", min_level: "CONFIDENTIAL", cloud_allowed: false, daily_token_budget: 500000 });
  const err = (e: any) => toast("❌ " + e.message);

  return (
    <Card title="Tenants" action={is(user, "admin") && <button className="btn-primary btn-sm" onClick={() => setCreate(true)}>+ New tenant</button>}>
      <div className="overflow-auto rounded-xl border border-slate-200"><table className="w-full">
        <thead><tr>{["Tenant", "Business unit", "Floor", "Cloud", "Daily budget", "Used today", "API keys", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{ts?.map((t) => (
          <tr key={t.id}>
            <td className="td"><b>{t.name}</b><div className="muted font-mono">{t.id}</div></td><td className="td">{t.business_unit}</td><td className="td"><Level l={t.min_level} /></td>
            <td className="td">{t.cloud_allowed ? <Badge tone="sky">enabled</Badge> : <Badge>private only</Badge>}</td><td className="td">{fmt(t.daily_token_budget)}</td>
            <td className="td min-w-[140px]"><Bar pct={(t.used_today / t.daily_token_budget) * 100} /><div className="muted">{fmt(t.used_today)}</div></td>
            <td className="td font-mono text-xs">{t.keys.map((k: any) => <div key={k.id} className={k.revoked ? "line-through opacity-50" : ""}>{k.prefix}
              {!k.revoked && is(user, "admin", "security") && <button className="ml-2 text-red-600 hover:underline" onClick={() => post(`/admin/keys/${k.id}/revoke`).then(() => { toast("Key revoked"); reload(); }).catch(err)}>revoke</button>}</div>)}</td>
            <td className="td whitespace-nowrap">
              {is(user, "admin", "developer") && <button className="btn-ghost btn-sm mr-1" onClick={() => post(`/admin/tenants/${t.id}/keys`).then((r) => { setNewKey(r); reload(); }).catch(err)}>+ Key</button>}
              {is(user, "admin", "finops") && <button className="btn-ghost btn-sm" onClick={() => setBudget({ ...t })}>Budget</button>}
            </td>
          </tr>))}</tbody></table></div>

      <Modal open={!!newKey} onClose={() => setNewKey(null)} title="New API key">
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">⚠️ Copy this key now — it is stored only as a hash and cannot be shown again.</div>
        <pre className="term break-all">{newKey?.api_key}</pre>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-ghost" onClick={() => navigator.clipboard?.writeText(newKey.api_key).then(() => toast("Copied"))}>Copy</button><button className="btn-primary" onClick={() => setNewKey(null)}>Done</button></div>
      </Modal>
      <Modal open={!!budget} onClose={() => setBudget(null)} title={`Daily budget — ${budget?.name}`}>
        <label className="label">Tokens per day</label><input className="input" type="number" step={10000} value={budget?.daily_token_budget ?? 0} onChange={(e) => setBudget({ ...budget, daily_token_budget: +e.target.value })} />
        <div className="mt-5 flex justify-between">
          <button className="btn-ghost btn-sm" onClick={() => post(`/admin/tenants/${budget.id}/reset-usage`).then(() => { toast("Usage reset"); reload(); }).catch(err)}>Reset today's usage</button>
          <div className="flex gap-2"><button className="btn-ghost" onClick={() => setBudget(null)}>Cancel</button>
            <button className="btn-primary" onClick={() => patch(`/admin/tenants/${budget.id}`, { daily_token_budget: budget.daily_token_budget }).then(() => { setBudget(null); toast("✅ Budget updated"); reload(); }).catch(err)}>Save</button></div>
        </div>
      </Modal>
      <Modal open={create} onClose={() => setCreate(false)} title="New tenant">
        <div className="grid grid-cols-2 gap-3">
          {(["id", "name", "business_unit"] as const).map((k) => <div key={k}><label className="label">{k}</label><input className="input" value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} /></div>)}
          <div><label className="label">Daily budget</label><input className="input" type="number" value={n.daily_token_budget} onChange={(e) => setN({ ...n, daily_token_budget: +e.target.value })} /></div>
          <div><label className="label">Sensitivity floor</label><select className="input" value={n.min_level} onChange={(e) => setN({ ...n, min_level: e.target.value })}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></div>
          <div><label className="label">Cloud access</label><select className="input" value={String(n.cloud_allowed)} onChange={(e) => setN({ ...n, cloud_allowed: e.target.value === "true" })}><option value="false">Private only</option><option value="true">Enabled (per policy)</option></select></div>
        </div>
        <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setCreate(false)}>Cancel</button>
          <button className="btn-primary" onClick={() => post("/admin/tenants", n).then(() => { setCreate(false); toast("✅ Tenant created"); reload(); }).catch(err)}>Create</button></div>
      </Modal>
    </Card>
  );
}
