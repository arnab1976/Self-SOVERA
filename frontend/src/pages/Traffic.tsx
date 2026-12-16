import { useState } from "react";
import { Card, Decision, Level, Modal } from "../components/ui";
import { inr, LEVELS, time } from "../lib/api";
import { usePoll } from "../lib/hooks";

export function TraceModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [r] = usePoll<any>(id ? `/admin/requests/${id}` : null);
  return (
    <Modal open={!!id} onClose={onClose} title="Request trace">
      {!r ? <div className="muted">Loading…</div> : (
        <>
          <div className="mono mb-3 font-mono text-xs text-slate-500">{r.id} · {new Date(r.ts).toLocaleString()}</div>
          {r.trace.map((t: any, i: number) => (
            <div key={i} className="flex gap-3 border-b border-slate-100 py-2 text-sm">
              <span className={`w-6 text-center ${t.status === "ok" ? "text-emerald-600" : t.status === "warn" ? "text-amber-600" : "text-red-600"}`}>{t.status === "ok" ? "✓" : t.status === "warn" ? "!" : "✕"}</span>
              <b className="w-24 capitalize">{t.step}</b><span className="flex-1 text-slate-600">{t.detail}</span>
            </div>))}
          <div className="mt-4 grid grid-cols-[150px_1fr] gap-y-1.5 text-sm">
            <b>Decision</b><span><Decision d={r.decision} /></span>
            <b>Sensitivity</b><span><Level l={r.declared} /> → <Level l={r.final} /></span>
            <b>Tokens</b><span>{r.input_tokens} in / {r.output_tokens} out</span>
            <b>TTFT / latency</b><span>{r.ttft_ms} ms / {r.latency_ms} ms</span>
            <b>Cost</b><span>{inr(r.cost_inr)}</span>
            <b>Stored prompt</b><span className="break-all font-mono text-xs">{r.prompt_stored}</span>
          </div>
          <div className="mt-5 text-right"><button className="btn-ghost" onClick={onClose}>Close</button></div>
        </>)}
    </Modal>
  );
}

export default function Traffic() {
  const [f, setF] = useState({ tenant: "", decision: "", level: "" });
  const qs = new URLSearchParams({ ...f, limit: "150" }).toString();
  const [rows] = usePoll<any[]>(`/admin/requests?${qs}`, 3000);
  const [tenants] = usePoll<any[]>("/admin/tenants");
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Card title="Request stream" action={
      <div className="flex gap-2">
        <select className="input w-auto" value={f.tenant} onChange={(e) => setF({ ...f, tenant: e.target.value })}><option value="">All tenants</option>{tenants?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <select className="input w-auto" value={f.decision} onChange={(e) => setF({ ...f, decision: e.target.value })}><option value="">All decisions</option>{["ALLOW", "FALLBACK", "DENY"].map((d) => <option key={d}>{d}</option>)}</select>
        <select className="input w-auto" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option value="">All levels</option>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
      </div>}>
      <div className="max-h-[65vh] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full"><thead className="sticky top-0"><tr>{["Time", "Request", "Tenant", "Source", "Declared → final", "PII", "Decision", "Endpoint", "TTFT", "Tokens", "Cost"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows?.map((r) => (
            <tr key={r.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => setOpen(r.id)}>
              <td className="td font-mono">{time(r.ts)}</td><td className="td font-mono text-xs">{r.id}</td><td className="td">{r.tenant_id}</td><td className="td">{r.source}</td>
              <td className="td whitespace-nowrap"><Level l={r.declared} /> → <Level l={r.final} /></td><td className="td text-xs">{r.detected.join(", ") || "—"}</td>
              <td className="td"><Decision d={r.decision} /></td><td className="td">{r.endpoint_id ?? "—"}</td><td className="td">{r.ttft_ms ? r.ttft_ms + " ms" : "—"}</td>
              <td className="td">{r.input_tokens + r.output_tokens || "—"}</td><td className="td">{r.cost_inr ? inr(r.cost_inr) : "—"}</td>
            </tr>))}</tbody></table>
        {rows?.length === 0 && <div className="muted p-6 text-center">No requests match.</div>}
      </div>
      <div className="muted mt-2">Click a row for the full trace. Prompts are never displayed — only entity types and the stored form for each sensitivity level.</div>
      <TraceModal id={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
