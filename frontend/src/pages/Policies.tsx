import { useState } from "react";
import { Badge, Card, Level, Locked, useToast } from "../components/ui";
import { patch, post } from "../lib/api";
import { is, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";

const STORAGE = ["Full text", "Redacted text", "Redacted text", "SHA-256 hash only"];

function rego(levels: string[], cloud: boolean[]) {
  return `package sovera.routing

default decision := {"result": "DENY_NO_COMPLIANT_ENDPOINT", "chain": []}

cloud_allowed_levels := {${levels.filter((_, i) => cloud[i]).map((l) => `"${l}"`).join(", ")}}

allowed(e) { e.location == "private" }
allowed(e) {
    e.location == "cloud"
    input.sensitivity in cloud_allowed_levels
    input.tenant.cloud_allowed
}
# full bundle: policies/sovera/routing.rego`;
}

export default function Policies() {
  const { user } = useAuth();
  const toast = useToast();
  const [p, reload] = usePoll<any>("/admin/policies");
  const [dry, setDry] = useState<any>(null);
  if (!p) return <div className="muted">Loading…</div>;
  const d = p.open_draft;
  const matrix: boolean[] = d ? d.cloud_allowed : p.active.cloud_allowed;
  const canEdit = is(user, "admin", "security");
  const act = async (fn: () => Promise<any>, ok: string) => { try { await fn(); toast(ok); setDry(null); reload(); } catch (e: any) { toast("❌ " + e.message); } };

  const flip = (i: number) => {
    if (!d || d.status !== "draft") return;
    const m = [...d.cloud_allowed]; m[i] = !m[i];
    act(() => patch(`/admin/policies/${d.id}`, { cloud_allowed: m, note: d.note }), m[i] && i >= 2 ? `⚠️ Cloud allowed for ${p.levels[i]} — justify before submitting` : "Draft updated");
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card title={<>Sensitivity routing matrix {d ? <Badge tone="amber">Draft · {d.status}</Badge> : <Badge tone="green">Active v{p.active.version}</Badge>}</>}
          action={!d && canEdit && <button className="btn-primary btn-sm" onClick={() => act(() => post("/admin/policies/drafts", { cloud_allowed: p.active.cloud_allowed, note: "Proposed change" }), "Draft created — click a cloud cell to change it")}>✎ Create draft</button>}>
          {!canEdit && <Locked />}
          <table className="w-full border-separate border-spacing-y-1.5 text-sm">
            <thead><tr>{["Level", "🔒 Private models", "☁️ Approved cloud", "Fallback", "Prompt logging"].map((h) => <th key={h} className="px-2 text-left text-xs font-semibold text-slate-500">{h}</th>)}</tr></thead>
            <tbody>{p.levels.map((l: string, i: number) => {
              const changed = d && d.cloud_allowed[i] !== p.active.cloud_allowed[i];
              return (
                <tr key={l} className="bg-slate-50">
                  <td className="rounded-l-xl p-2.5"><Level l={l} /></td>
                  <td className="p-2.5"><span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Always</span></td>
                  <td className="p-2.5"><button disabled={!d || d.status !== "draft" || !canEdit} onClick={() => flip(i)}
                    className={`rounded-lg px-3 py-1 text-xs font-bold ${matrix[i] ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"} ${changed ? "outline-dashed outline-2 outline-brand-500" : ""}`}>{matrix[i] ? "Allowed" : "Blocked"}</button></td>
                  <td className="p-2.5 text-slate-500">{matrix[i] ? "private → cloud" : "private only · fail closed"}</td>
                  <td className="rounded-r-xl p-2.5 text-slate-500">{STORAGE[i]}</td>
                </tr>);
            })}</tbody>
          </table>
          <div className="muted mt-1">Cloud is used only when the tenant is also cloud-enabled. Sensitivity = max(declared, detected PII, tenant floor).</div>
          {d && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button className="btn-ghost btn-sm" onClick={async () => setDry(await post(`/admin/policies/${d.id}/dry-run`))}>⟲ Dry-run on last 500 requests</button>
              {d.status === "draft" && canEdit && <>
                <button className="btn-primary btn-sm" onClick={() => act(() => post(`/admin/policies/${d.id}/submit`), "📨 Submitted for four-eyes approval")}>Submit for approval</button>
                <button className="btn-ghost btn-sm" onClick={() => act(() => post(`/admin/policies/${d.id}/reject`), "Draft discarded")} disabled={!is(user, "security")}>Discard</button></>}
              {d.status === "pending" && (is(user, "security") && user!.sub !== d.author
                ? <><button className="btn-ok btn-sm" onClick={() => act(() => post(`/admin/policies/${d.id}/approve`), "✅ Policy published")}>✓ Approve & publish</button>
                  <button className="btn-danger btn-sm" onClick={() => act(() => post(`/admin/policies/${d.id}/reject`), "Rejected")}>Reject</button></>
                : <Locked>Awaiting approval by a Security Officer other than the author ({d.author})</Locked>)}
            </div>)}
          {dry && <div className={`mt-3 rounded-xl border p-3 text-sm ${dry.changed ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
            <b>{dry.changed} of {dry.sampled}</b> recent requests would get a different decision.
            {Object.entries(dry.changes).map(([k, v]) => <div key={k} className="font-mono text-xs">{v as number} × {k}</div>)}
            {dry.warning && <div className="mt-1 font-semibold text-red-700">⚠️ {dry.warning}</div>}</div>}
        </Card>
        <Card title="Version history">
          {p.versions.filter((v: any) => v.version > 0).map((v: any) => (
            <div key={v.id} className="border-b border-slate-100 py-2.5 last:border-0">
              <div className="flex items-center justify-between"><b>v{v.version}</b>
                {v.status === "active" ? <Badge tone="green">active</Badge> : canEdit && <button className="btn-ghost btn-sm" onClick={() => act(() => post("/admin/policies/rollback", { to_version: v.version }), `↩ Rolled back to v${v.version} configuration`)}>Roll back</button>}</div>
              <div className="muted">{v.note}</div><div className="muted">author {v.author} · approver {v.approver}</div>
            </div>))}
        </Card>
      </div>
      <Card title="Policy as code" action={<span className="muted">Evaluated by OPA when SOVERA_POLICY_ENGINE=opa</span>}>
        <pre className="term">{rego(p.levels, matrix)}</pre>
      </Card>
    </div>
  );
}
