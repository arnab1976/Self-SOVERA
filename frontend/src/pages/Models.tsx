import { useState } from "react";
import { Badge, Card, Locked, Modal, Switch, useToast } from "../components/ui";
import { inr, post, put } from "../lib/api";
import { is, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";

export default function Models() {
  const { user } = useAuth();
  const toast = useToast();
  const [eps, reload] = usePoll<any[]>("/admin/endpoints", 5000);
  const [chaos, reloadChaos] = usePoll<any>("/admin/chaos");
  const [open, setOpen] = useState(false);
  const [n, setN] = useState({ id: "pool-d", name: "sov-pool-d", model_name: "qwen2.5-14b-instruct", engine: "vllm", base_url: "http://vllm-d:8000/v1", location: "private", quantisation: "AWQ INT4", hardware: "1x L40S 48GB", priority: 4, cost_in_per_1k: 0.08, cost_out_per_1k: 0.16 });
  const canOps = is(user, "admin", "security");

  const toggle = async (e: any) => { await post(`/admin/endpoints/${e.id}/enabled`, { enabled: !e.enabled }); toast(`${e.name} ${e.enabled ? "disabled — traffic re-routes" : "enabled"}`); reload(); };
  const setChaos = async (k: string, v: boolean) => { await put("/admin/chaos", { ...chaos, [k]: v }); reloadChaos(); toast(v ? `⚠️ ${k} injected` : "Restored"); };
  const allPrivate = async (enabled: boolean) => { for (const e of (eps ?? []).filter((x) => x.location === "private")) await post(`/admin/endpoints/${e.id}/enabled`, { enabled }); reload(); toast(enabled ? "✅ Private pools restored" : "⚠️ All private pools disabled — RESTRICTED traffic now fails closed"); };
  const create = async () => { try { await post("/admin/endpoints", n); setOpen(false); reload(); toast("Endpoint registered — pending security approval"); } catch (e: any) { toast("❌ " + e.message); } };
  const approve = async (id: string) => { try { await post(`/admin/endpoints/${id}/approve`); reload(); toast("✅ Approved"); } catch (e: any) { toast("❌ " + e.message); } };

  return (
    <div className="space-y-4">
      <Card title="Endpoints" action={is(user, "admin") && <button className="btn-primary btn-sm" onClick={() => setOpen(true)}>+ Register endpoint</button>}>
        {!canOps && <Locked />}
        <div className="overflow-auto rounded-xl border border-slate-200"><table className="w-full">
          <thead><tr>{["Endpoint", "Model", "Engine · precision", "Hardware", "Location", "Cost / 1K out", "Status", "Approval", canOps ? "Enabled" : ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{eps?.map((e) => (
            <tr key={e.id}>
              <td className="td"><b>{e.name}</b><div className="muted">{e.region} · {e.base_url}</div></td><td className="td">{e.model_name}</td><td className="td">{e.engine} · {e.quantisation}</td><td className="td">{e.hardware}</td>
              <td className="td">{e.location === "cloud" ? <Badge tone="sky">☁️ approved cloud</Badge> : <Badge tone="brand">🔒 private</Badge>}</td><td className="td">{inr(e.cost_out_per_1k)}</td>
              <td className="td"><Badge tone={e.healthy ? "green" : "red"}>{!e.enabled ? "disabled" : e.healthy ? "healthy" : e.breaker_open ? "breaker open" : "probe failing"}</Badge></td>
              <td className="td">{e.approval_status === "approved" ? <Badge tone="green">approved</Badge> : is(user, "security") ? <button className="btn-ok btn-sm" onClick={() => approve(e.id)}>Approve</button> : <Badge tone="amber">pending</Badge>}</td>
              <td className="td">{canOps && <Switch on={e.enabled} onChange={() => toggle(e)} />}</td>
            </tr>))}</tbody></table></div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Failure injection">
          <p className="muted mb-3">Prove fail-closed behaviour (POC success criteria S1 and S4). Disabled automatically when <code>SOVERA_CHAOS_ENABLED=false</code>.</p>
          {[["classifier_down", "Classifier unavailable", "All traffic is treated as RESTRICTED"], ["opa_down", "Policy engine unavailable", "Gateway denies every request"]].map(([k, t, d]) => (
            <div key={k} className="flex items-center justify-between border-b border-slate-100 py-2.5"><div><b className="text-sm">{t}</b><div className="muted">{d}</div></div><Switch on={!!chaos?.[k]} disabled={!canOps || !chaos?.enabled} onChange={(v) => setChaos(k, v)} /></div>))}
          <div className="mt-3 flex gap-2"><button className="btn-ghost btn-sm" disabled={!canOps} onClick={() => allPrivate(false)}>Take all private pools down</button><button className="btn-ghost btn-sm" disabled={!canOps} onClick={() => allPrivate(true)}>Restore private pools</button></div>
        </Card>
        <Card title="Model governance">
          {eps?.map((e) => <div key={e.id} className="flex items-center justify-between border-b border-slate-100 py-2 last:border-0"><div><b className="text-sm">{e.model_name}</b><div className="muted">Licence: {e.licence || "—"}</div></div><Badge tone={e.approval_status === "approved" ? "green" : "amber"}>{e.approval_status}</Badge></div>)}
          <div className="muted mt-2">Licence terms must be confirmed by legal. New endpoints receive no traffic until a Security Officer approves them.</div>
        </Card>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Register a model endpoint">
        <div className="grid grid-cols-2 gap-3">{Object.entries(n).map(([k, v]) => (
          <div key={k}><label className="label">{k}</label>
            {k === "location" ? <select className="input" value={v as string} onChange={(e) => setN({ ...n, location: e.target.value })}><option>private</option><option>cloud</option></select>
              : k === "engine" ? <select className="input" value={v as string} onChange={(e) => setN({ ...n, engine: e.target.value })}>{["vllm", "sglang", "ollama", "openai", "mock"].map((x) => <option key={x}>{x}</option>)}</select>
              : <input className="input" value={v as any} onChange={(e) => setN({ ...n, [k]: typeof v === "number" ? +e.target.value : e.target.value })} />}</div>))}</div>
        <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn-primary" onClick={create}>Register</button></div>
      </Modal>
    </div>
  );
}
