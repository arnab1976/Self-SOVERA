import { useState } from "react";
import { Card, Decision, Level } from "../components/ui";
import { inr, LEVELS, streamChat } from "../lib/api";
import { usePoll } from "../lib/hooks";

const PRESETS = [
  ["PII auto-upgrade", "mktg", "PUBLIC", "auto", "Draft a reminder for Ravi Kumar, PAN ABCPK1234F, about his pending KYC update."],
  ["Approved cloud", "mktg", "PUBLIC", "cloud-approved", "Write three taglines for our new zero-fee savings account campaign."],
  ["Blocked cloud request", "claims", "RESTRICTED", "cloud-approved", "Summarise this claim: patient Aadhaar 2345 6789 0123 admitted for 4 days."],
  ["Account number", "retail", "INTERNAL", "auto", "Explain the failed EMI debit on a/c no 123456789012 to the customer."],
];
const STEPS = ["authenticate", "validate", "classify", "policy", "budget", "route", "stream", "audit"];

const SNIPPETS: Record<string, string> = {
  python: `from openai import OpenAI

client = OpenAI(base_url="https://sovera.bank.internal/v1", api_key=SOVERA_KEY)
stream = client.chat.completions.create(
    model="qwen2.5-7b-instruct",
    messages=[{"role": "user", "content": prompt}],
    extra_headers={"X-Sensitivity": "CONFIDENTIAL"},
    stream=True)
for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="")`,
  curl: `curl https://sovera.bank.internal/v1/chat/completions \\
  -H "Authorization: Bearer $SOVERA_KEY" \\
  -H "X-Sensitivity: CONFIDENTIAL" -H "Content-Type: application/json" \\
  -d '{"model":"auto","messages":[{"role":"user","content":"..."}],"stream":true}'`,
};

export default function Playground() {
  const [tenants] = usePoll<any[]>("/admin/tenants");
  const [eps] = usePoll<any[]>("/admin/endpoints");
  const [f, setF] = useState({ tenant_id: "retail", sensitivity: "INTERNAL", model: "auto", prompt: "Summarise the customer's last three complaints about card declines.", max_tokens: 512 });
  const [out, setOut] = useState("");
  const [g, setG] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState("python");
  const models = Array.from(new Set((eps ?? []).filter((e) => e.approval_status === "approved").map((e) => e.model_name)));

  const run = async (o = f) => {
    setBusy(true); setOut(""); setG(null);
    try {
      await streamChat("/admin/playground/chat", { tenant_id: o.tenant_id, sensitivity: o.sensitivity, model: o.model, max_tokens: o.max_tokens, stream: true, messages: [{ role: "user", content: o.prompt }] },
        { onDelta: (t) => setOut((x) => x + t), onJson: (j) => setG(j) });
    } catch (e: any) { setG({ error: { type: "CLIENT", message: e.message } }); }
    setBusy(false);
  };
  const preset = (p: string[]) => { const o = { ...f, tenant_id: p[1], sensitivity: p[2], model: p[3], prompt: p[4] }; setF(o); run(o); };
  const gw = g?.gateway;
  const traceBy = Object.fromEntries((gw?.trace ?? []).map((t: any) => [t.step, t]));

  return (
    <div className="space-y-4">
      <Card title="Try a scenario" action={<span className="muted">or compose your own request</span>}>
        <div className="flex flex-wrap gap-2">{PRESETS.map((p) => <button key={p[0]} className="btn-ghost btn-sm" onClick={() => preset(p)}>{p[0]}</button>)}</div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <Card>
          <label className="label">Tenant</label>
          <select className="input mb-3" value={f.tenant_id} onChange={(e) => setF({ ...f, tenant_id: e.target.value })}>{tenants?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div><label className="label">X-Sensitivity</label><select className="input" value={f.sensitivity} onChange={(e) => setF({ ...f, sensitivity: e.target.value })}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></div>
            <div><label className="label">Model</label><select className="input" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })}><option value="auto">auto (policy decides)</option>{models.map((m) => <option key={m}>{m}</option>)}</select></div>
          </div>
          <label className="label">Prompt</label>
          <textarea className="input mb-3 min-h-[110px]" value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} />
          <label className="label">max_tokens: {f.max_tokens}</label>
          <input type="range" min={64} max={4096} step={64} value={f.max_tokens} onChange={(e) => setF({ ...f, max_tokens: +e.target.value })} className="mb-3 w-full accent-brand-500" />
          <button className="btn-primary w-full justify-center" disabled={busy} onClick={() => run()}>{busy ? "Running…" : "▶ Send request"}</button>
          <div className="mt-4 flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">{Object.keys(SNIPPETS).map((k) => <button key={k} onClick={() => setLang(k)} className={`flex-1 rounded-md py-1 ${lang === k ? "bg-white shadow" : "text-slate-500"}`}>{k}</button>)}</div>
          <pre className="term mt-2 max-h-56 whitespace-pre-wrap">{SNIPPETS[lang]}</pre>
        </Card>
        <div className="space-y-4">
          <Card>
            <div className="mb-3 grid grid-cols-4 gap-2 lg:grid-cols-8">{STEPS.map((s, i) => {
              const t = traceBy[s];
              const tone = !t ? (busy ? "border-brand-300 animate-pulse" : "") : t.status === "ok" ? "border-emerald-200 bg-emerald-50" : t.status === "warn" ? "border-amber-200 bg-amber-50" : "border-red-200 bg-red-50";
              return <div key={s} className={`min-h-[70px] rounded-xl border border-slate-200 p-2 text-center ${tone}`}><b className="block text-xs capitalize">{i + 1}. {s}</b><div className="mt-1 break-words text-[10.5px] text-slate-500">{t?.detail ?? "—"}</div></div>;
            })}</div>
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">{[["Final level", gw && <Level l={gw.final_sensitivity} />], ["Decision", gw && <Decision d={gw.decision} />], ["Endpoint", gw?.endpoint ?? (gw && "—")],
              ["TTFT", gw?.ttft_ms ? gw.ttft_ms + " ms" : gw && "—"], ["Tokens", gw && gw.input_tokens + gw.output_tokens], ["Cost", gw && inr(gw.estimated_cost_inr)]].map(([k, v]: any) =>
              <div key={k} className="rounded-xl border border-slate-200 p-2.5"><div className="muted">{k}</div><div className="mt-1 text-sm font-semibold">{v ?? "—"}</div></div>)}</div>
          </Card>
          <Card title="Response">
            <div className="min-h-[140px] whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-sm">
              {out || (g?.error ? <span className="font-semibold text-red-700">{g.status} · {g.error.type}: {g.error.message}</span> : <span className="muted">The model response streams here.</span>)}
            </div>
            {gw && <div className="muted mt-2 font-mono">request_id {gw.request_id} · policy v{gw.policy_version}</div>}
          </Card>
        </div>
      </div>
    </div>
  );
}
