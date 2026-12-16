import { useState } from "react";
import { Badge, Card, Decision, Level, useToast } from "../components/ui";
import { download, time } from "../lib/api";
import { is, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";
import { TraceModal } from "./Traffic";

const CONTROLS = [
  ["Data residency", "CONFIDENTIAL / RESTRICTED served only by private models", "DPDP · RBI outsourcing"],
  ["Fail-closed routing", "Deny when classifier, policy or compliant endpoint is unavailable", "RBI cyber-security"],
  ["Four-eyes change control", "Policy changes need a second Security Officer", "ISO 27001 A.8.32"],
  ["Least privilege", "Role-based console and scoped, hashed API keys", "ISO 27001 A.5.15"],
  ["Audit logging", "Every request with policy version and decision", "IRDAI · SOC 2 CC7"],
  ["Data minimisation", "Prompt storage by sensitivity; hashes for RESTRICTED", "DPDP"],
];

export default function Audit() {
  const { user } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [rows] = usePoll<any[]>(`/admin/requests?limit=200&q=${encodeURIComponent(q)}`, 4000);
  const [events] = usePoll<any[]>(is(user, "admin", "security") ? "/admin/audit/events?limit=50" : null, 6000);
  const [open, setOpen] = useState<string | null>(null);
  const dl = (p: string, f: string) => download(p, f).then(() => toast(`⬇ ${f}`)).catch((e) => toast("❌ " + e.message));

  return (
    <div className="space-y-4">
      <Card title="Request audit log" action={<div className="flex gap-2">
        <input className="input w-64" placeholder="Search id, tenant, decision…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn-ghost btn-sm" onClick={() => dl("/admin/audit/requests.csv", "sovera-audit.csv")}>⬇ CSV</button>
        {is(user, "admin", "security") && <button className="btn-primary btn-sm" onClick={() => dl("/admin/audit/evidence", "sovera-evidence.md")}>📦 Evidence pack</button>}</div>}>
        <div className="max-h-[50vh] overflow-auto rounded-xl border border-slate-200"><table className="w-full">
          <thead className="sticky top-0"><tr>{["Time", "Request", "Tenant", "Final level", "Entities", "Decision", "Endpoint", "Policy", "Stored"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows?.map((r) => <tr key={r.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => setOpen(r.id)}>
            <td className="td font-mono">{time(r.ts)}</td><td className="td font-mono text-xs">{r.id}</td><td className="td">{r.tenant_id}</td><td className="td"><Level l={r.final} /></td>
            <td className="td text-xs">{r.detected.join(", ") || "—"}</td><td className="td"><Decision d={r.decision} /></td><td className="td">{r.endpoint_id ?? "—"}</td>
            <td className="td font-mono">v{r.policy_version}</td><td className="td muted">{r.prompt_storage}</td></tr>)}</tbody></table></div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Compliance controls">
          <div className="grid gap-3 sm:grid-cols-2">{CONTROLS.map(([a, b, c]) => <div key={a} className="rounded-xl border border-slate-200 p-3"><div className="flex justify-between gap-2"><b className="text-sm">{a}</b><Badge tone="green">✓ enforced</Badge></div><div className="muted my-1">{b}</div><Badge>{c}</Badge></div>)}</div>
          <div className="muted mt-3">Control mappings are indicative; the client's compliance team confirms the final interpretation.</div>
        </Card>
        <Card title="Control-plane change log">
          {!events ? <div className="muted">Visible to administrators and security officers.</div> :
            <div className="max-h-[420px] overflow-auto">{events.map((e) => <div key={e.id} className="border-b border-slate-100 py-2 text-sm last:border-0">
              <div className="flex justify-between"><b className="font-mono text-xs">{e.action}</b><span className="muted">{new Date(e.ts).toLocaleString()}</span></div>
              <div className="muted">{e.actor} ({e.role}) → {e.target}</div></div>)}</div>}
        </Card>
      </div>
      <TraceModal id={open} onClose={() => setOpen(null)} />
    </div>
  );
}
