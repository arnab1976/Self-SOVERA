import { useState } from "react";
import { Badge, Card, useToast } from "../components/ui";
import { post } from "../lib/api";
import { is, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";

const METRICS = [["ttft_p95_ms", "TTFT P95 (ms)", "low"], ["itl_p95_ms", "ITL P95 (ms)", "low"], ["throughput_tok_s", "Throughput (tok/s)", "high"]] as const;

export default function Benchmarks() {
  const { user } = useAuth();
  const toast = useToast();
  const [eps] = usePoll<any[]>("/admin/endpoints");
  const [runs, reload] = usePoll<any[]>("/admin/benchmarks", 2000);
  const [cfg, setCfg] = useState({ endpoint_ids: [] as string[], concurrency: 8, requests: 40, prompt_words: 200, max_tokens: 128 });
  const [metric, setMetric] = useState<(typeof METRICS)[number]>(METRICS[0]);
  const last = runs?.find((r) => r.status === "done");
  const vals = last?.results.map((r: any) => r[metric[0]]) ?? [];
  const best = metric[2] === "low" ? Math.min(...vals) : Math.max(...vals);
  const mx = Math.max(1, ...vals);

  const start = async () => {
    try { await post("/admin/benchmarks", { ...cfg, endpoint_ids: cfg.endpoint_ids.length ? cfg.endpoint_ids : eps!.map((e) => e.id) }); toast("⚡ Benchmark started"); reload(); }
    catch (e: any) { toast("❌ " + e.message); }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Card title="New benchmark run">
          <label className="label">Endpoints (none selected = all)</label>
          <div className="mb-3 space-y-1">{eps?.map((e) => <label key={e.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-500" checked={cfg.endpoint_ids.includes(e.id)}
            onChange={(ev) => setCfg({ ...cfg, endpoint_ids: ev.target.checked ? [...cfg.endpoint_ids, e.id] : cfg.endpoint_ids.filter((x) => x !== e.id) })} />{e.name} <span className="muted">{e.engine} · {e.quantisation}</span></label>)}</div>
          <div className="grid grid-cols-2 gap-2">{(["concurrency", "requests", "prompt_words", "max_tokens"] as const).map((k) => <div key={k}><label className="label">{k}</label><input className="input" type="number" value={cfg[k]} onChange={(e) => setCfg({ ...cfg, [k]: +e.target.value })} /></div>)}</div>
          <button className="btn-primary mt-4 w-full justify-center" disabled={!is(user, "admin")} onClick={start}>⚡ Run benchmark</button>
          <div className="muted mt-2">Identical workload per endpoint. Results are labelled single-node and reproducible from the config hash.</div>
        </Card>
        <Card title="Latest results" action={<div className="flex gap-1 rounded-lg bg-slate-100 p-1">{METRICS.map((m) => <button key={m[0]} onClick={() => setMetric(m)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${metric[0] === m[0] ? "bg-white shadow" : "text-slate-500"}`}>{m[1]}</button>)}</div>}>
          {!last ? <div className="muted">No completed runs yet.</div> : (
            <>
              <div className="muted mb-2">Run {last.id} · concurrency {last.config.concurrency} · {last.config.requests} requests · config {last.config_hash}</div>
              {last.results.map((r: any) => (
                <div key={r.endpoint_id} className="my-2 grid grid-cols-[190px_1fr_110px] items-center gap-3 text-sm">
                  <span><b>{r.endpoint}</b><div className="muted">{r.engine} · {r.quantisation} · {r.hardware}</div></span>
                  <div className="h-5 overflow-hidden rounded-md bg-slate-100"><div className={`h-full rounded-md ${r[metric[0]] === best ? "bg-emerald-500" : "bg-brand-500"}`} style={{ width: `${(r[metric[0]] / mx) * 100}%` }} /></div>
                  <b className="text-right">{r[metric[0]]}</b>
                </div>))}
            </>)}
        </Card>
      </div>
      <Card title="Run history">
        <table className="w-full"><thead><tr>{["Run", "When", "Status", "Endpoints", "Concurrency", "Config hash", "By"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{runs?.map((r) => <tr key={r.id}><td className="td font-mono">{r.id}</td><td className="td">{new Date(r.ts).toLocaleString()}</td>
            <td className="td"><Badge tone={r.status === "done" ? "green" : r.status === "failed" ? "red" : "amber"}>{r.status}</Badge></td><td className="td">{r.config.endpoint_ids.length}</td>
            <td className="td">{r.config.concurrency}</td><td className="td font-mono">{r.config_hash}</td><td className="td">{r.created_by}</td></tr>)}</tbody></table>
      </Card>
    </div>
  );
}
