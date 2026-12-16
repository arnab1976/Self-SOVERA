import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../components/ui";

const PROBLEMS = [
  ["🌐", "Uncontrolled data egress", "Prompts with customer data go straight to public APIs. Nothing checks what leaves."],
  ["💳", "Shadow keys, surprise bills", "API keys on team cards. No budgets, no chargeback, no forecast."],
  ["🧱", "Every app rebuilds guardrails", "Duplicate integrations, inconsistent redaction, slow delivery."],
  ["🕳️", "No audit trail", "Nobody can prove who sent what data to which model, under which rule."],
];
const FEATURES = [
  ["🛡️", "Sovereign routing", "CONFIDENTIAL and RESTRICTED data stays on private models — and fails closed if none is healthy."],
  ["🔎", "Built-in PII intelligence", "Detects PAN, Aadhaar, card and account numbers, IFSC, email and phone. Sensitivity only goes up."],
  ["📜", "Policy-as-code, four-eyes", "Visual routing matrix backed by versioned policies. Dry-run on real traffic, approve, roll back."],
  ["💰", "FinOps & chargeback", "Atomic token budgets per tenant, cost per request and one-click chargeback exports."],
  ["⚡", "Private inference, optimised", "Open models on vLLM or SGLang with AWQ / FP8 — benchmarked on your workload."],
  ["🧾", "Audit-ready by default", "Every request traceable to tenant, sensitivity, policy version, endpoint and decision."],
];
const PLANS = [
  ["SOVERA Launch", "4-week proof of concept", ["Gateway on one GPU node", "2 tenants · 4 sensitivity levels", "2–3 open models + benchmark report", "Signed success criteria & evidence pack"]],
  ["SOVERA Enterprise", "Production platform licence", ["Unlimited tenants and models", "HA GPU pools, DR-ready", "Policy editor with four-eyes approval", "FinOps chargeback & SIEM", "SSO / Entra ID, RBAC, MFA"]],
  ["SOVERA Sovereign+", "Enterprise + managed service", ["24×7 L2/L3 operations", "Model onboarding & upgrades", "Capacity planning & FinOps reviews", "Quarterly risk & compliance reports"]],
] as const;

const NAV_LINKS = [
  ["problem", "Problem"],
  ["platform", "Platform"],
  ["how", "How it works"],
  ["trust", "Security"],
  ["editions", "Editions"],
] as const;

type JourneyTheme = {
  id: string; label: string; kicker: string; blurb: string; accent: string; motion: string;
  pillOn: string; play: string; story: string; ink: string; dot: string; dotDone: string;
  gate: string; live: string; bubble: string; tip: string; frame: string; stroke: string; ring: string; focus: string;
};

const THEMES: Record<string, JourneyTheme> = {
  pan: {
    id: "pan", label: "Stays private", kicker: "Answer stays inside",
    blurb: "A private detail is found, so the answer is written on your own model. It does not leave.",
    accent: "#6ee7b7", motion: "M318 118 C362 118 362 46 396 46",
    pillOn: "border-emerald-300/70 bg-emerald-400/15 text-emerald-100",
    play: "bg-emerald-400 text-emerald-950 hover:bg-emerald-300",
    story: "border-emerald-400/30 bg-emerald-400/10", ink: "text-emerald-200",
    dot: "bg-emerald-300", dotDone: "bg-emerald-700", gate: "border-emerald-400/50", live: "text-emerald-300",
    bubble: "border-emerald-300/70 bg-[#063428] text-emerald-50", tip: "border-emerald-300/70 bg-[#063428]",
    frame: "border-emerald-900/70", stroke: "#6ee7b7",
    ring: "ring-2 ring-emerald-300 shadow-[0_0_26px_rgba(52,211,153,.5)]", focus: "focus-visible:outline-emerald-300",
  },
  cloud: {
    id: "cloud", label: "Cloud backup", kicker: "Only if private is down",
    blurb: "Ordinary internal text may use an approved cloud model, and only after your own models are tried.",
    accent: "#fbbf24", motion: "M318 118 H396",
    pillOn: "border-amber-300/70 bg-amber-400/15 text-amber-100",
    play: "bg-amber-300 text-amber-950 hover:bg-amber-200",
    story: "border-amber-300/40 bg-amber-400/10", ink: "text-amber-100",
    dot: "bg-amber-300", dotDone: "bg-amber-700", gate: "border-amber-300/50", live: "text-amber-300",
    bubble: "border-amber-300/70 bg-[#3a2c0c] text-amber-50", tip: "border-amber-300/70 bg-[#3a2c0c]",
    frame: "border-amber-900/70", stroke: "#fbbf24",
    ring: "ring-2 ring-amber-300 shadow-[0_0_26px_rgba(251,191,36,.45)]", focus: "focus-visible:outline-amber-300",
  },
  closed: {
    id: "closed", label: "Stops closed", kicker: "Nothing leaves",
    blurb: "If every private model is down, restricted text stops. The cloud is not a way out.",
    accent: "#fb7185", motion: "M318 118 C362 118 362 196 396 196",
    pillOn: "border-rose-300/70 bg-rose-400/15 text-rose-100",
    play: "bg-rose-400 text-rose-950 hover:bg-rose-300",
    story: "border-rose-400/40 bg-rose-500/10", ink: "text-rose-200",
    dot: "bg-rose-300", dotDone: "bg-rose-800", gate: "border-rose-400/50", live: "text-rose-300",
    bubble: "border-rose-300/70 bg-[#3b121c] text-rose-50", tip: "border-rose-300/70 bg-[#3b121c]",
    frame: "border-rose-900/70", stroke: "#fb7185",
    ring: "ring-2 ring-rose-400 shadow-[0_0_26px_rgba(251,113,133,.5)]", focus: "focus-visible:outline-rose-300",
  },
};

const JourneyThemeContext = createContext(THEMES.pan);

function HeroScene({ journey, onPick }: { journey: string; onPick: (id: string) => void }) {
  const theme = THEMES[journey] ?? THEMES.pan;
  const lanes = [
    { id: "pan", title: "Private", y: 22 },
    { id: "cloud", title: "Cloud", y: 94 },
    { id: "closed", title: "Stop", y: 166 },
  ];
  return (
    <div className="rounded-2xl border border-white/10 bg-[#071422] p-3 shadow-[0_16px_40px_rgba(0,0,0,.35)]">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[10px] font-bold tracking-[.16em] text-slate-500">HOW A REQUEST MOVES</span>
        <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: theme.accent }}>{theme.kicker}</span>
      </div>
      <svg viewBox="0 0 500 236" className="w-full" role="img" aria-label="A bank request enters SOVERA and follows the theme you pick">
        <rect x="1" y="1" width="498" height="234" rx="16" fill="#0a1830" stroke="rgba(148,163,184,.18)" />
        <text x="16" y="20" fill="#64748b" fontSize="9" fontWeight="700" letterSpacing="1.5">YOUR BOUNDARY</text>
        <line x1="128" y1="118" x2="178" y2="118" stroke={theme.accent} strokeWidth="1.8" strokeDasharray="4 5" className="sovera-dash" />
        <g className="sovera-float">
          <rect x="22" y="86" width="106" height="64" rx="12" fill="#12243f" stroke={theme.accent} />
          <text x="75" y="114" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">Bank app</text>
          <text x="75" y="130" textAnchor="middle" fill="#94a3b8" fontSize="9">sends a question</text>
        </g>
        <circle cx="242" cy="118" r="58" fill={theme.accent} className="sovera-glow" opacity=".2" />
        <rect x="184" y="74" width="116" height="88" rx="16" fill="#0d2748" stroke={theme.accent} strokeWidth="2" />
        <text x="242" y="112" textAnchor="middle" fill="#fff" fontSize="14" fontWeight="800">SOVERA</text>
        <text x="242" y="130" textAnchor="middle" fill="#94a3b8" fontSize="9">check, then route</text>
        {lanes.map((lane) => {
          const on = lane.id === theme.id;
          const d = lane.id === "pan" ? THEMES.pan.motion : lane.id === "cloud" ? THEMES.cloud.motion : THEMES.closed.motion;
          const accent = THEMES[lane.id].accent;
          return (
            <g key={lane.id} className="cursor-pointer" onClick={() => onPick(lane.id)}>
              <path d={d} fill="none" stroke={on ? accent : "#334155"} strokeWidth={on ? 2.4 : 1.4} strokeDasharray="4 5" className={on ? "sovera-dash" : undefined} />
              <rect x="396" y={lane.y} width="90" height="52" rx="10" fill={on ? "#102033" : "#0c1728"} stroke={on ? accent : "#334155"} strokeWidth={on ? 2 : 1} />
              <text x="441" y={lane.y + 30} textAnchor="middle" fill={on ? "#fff" : "#94a3b8"} fontSize="10" fontWeight="700">{lane.title}</text>
            </g>
          );
        })}
        <circle r="4.2" fill={theme.accent} className="sovera-packet">
          <animateMotion dur="2.4s" repeatCount="indefinite" path={theme.motion} />
        </circle>
      </svg>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {Object.values(THEMES).map((item) => (
          <button key={item.id} type="button" onClick={() => onPick(item.id)} aria-pressed={item.id === theme.id}
            className={`rounded-xl border px-2 py-1.5 text-left transition ${item.id === theme.id ? item.pillOn : "border-white/10 text-slate-400 hover:border-white/30 hover:text-white"}`}>
            <span className="block text-[11px] font-bold">{item.label}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12.5px] leading-snug text-slate-300">{theme.blurb}</p>
    </div>
  );
}

export default function Landing() {
  const [journey, setJourney] = useState("pan");
  return (
    <div className="bg-night text-slate-200">
      <nav className="sticky top-0 z-30 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-white/5 bg-night/80 px-[6vw] py-2.5 backdrop-blur">
        <Logo /><div className="flex-1" />
        {NAV_LINKS.map(([id, label]) => <a key={id} href={`#${id}`} className="text-sm text-slate-300 hover:text-white">{label}</a>)}
        <Link to="/login" className="btn-sm btn border border-white/20 text-white">Sign in</Link>
        <Link to="/login" className="btn-primary btn-sm">Launch console →</Link>
      </nav>

      <section className="relative overflow-hidden px-[6vw] pb-6 pt-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(99,102,241,.28),transparent_62%)]" />
        <div className="relative grid items-center gap-6 lg:grid-cols-[1.05fr_.95fr]">
          <div>
            <div className="mb-3 inline-flex rounded-full border border-brand-400/40 bg-brand-500/15 px-3 py-1 text-xs font-semibold text-brand-100">🛡️ Built for banks, insurers & regulated enterprises</div>
            <h1 className="text-3xl font-bold leading-[1.05] tracking-tight text-white lg:text-5xl">Private AI.<br />
              <span className="bg-gradient-to-r from-brand-100 to-emerald-300 bg-clip-text text-transparent">Governed by design.</span></h1>
            <p className="mt-3 max-w-xl text-base text-slate-300"><b className="text-white">SOVERA</b> is the sovereign AI gateway that lets every team use large language models — while customer data stays inside your boundary, every rupee of spend is accounted for, and every decision is provable to your auditors.</p>
            <div className="mt-4 flex gap-3"><Link to="/login" className="btn-primary">▶ Launch the console</Link><a href="#how" className="btn border border-white/20 text-white">See how it works</a></div>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400"><span>🔒 Fail-closed data residency</span><span>📜 Policy-as-code</span><span>🔌 OpenAI-compatible</span><span>🏢 Runs in your data centre</span></div>
          </div>
          <HeroScene journey={journey} onPick={setJourney} />
        </div>
      </section>

      <section id="problem" className="scroll-mt-20 px-[6vw] py-8">
        <div className="text-xs font-bold uppercase tracking-[.16em] text-brand-400">The problem</div>
        <h2 className="mt-2 text-3xl font-bold text-white">GenAI is moving faster than your controls.</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-4">{PROBLEMS.map(([i, t, d]) => (
          <div key={t} className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><div className="text-xl">{i}</div><b className="mt-1 block text-white">{t}</b><p className="mt-1 text-sm text-slate-400">{d}</p></div>))}</div>
      </section>

      <section id="platform" className="scroll-mt-20 bg-white px-[6vw] py-8 text-slate-900">
        <div className="text-xs font-bold uppercase tracking-[.16em] text-brand-600">The platform</div>
        <h2 className="mt-2 text-3xl font-bold">One control plane for every model, every team, every prompt.</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">{FEATURES.map(([i, t, d]) => (
          <div key={t} className="rounded-2xl border border-slate-200 p-4 transition hover:-translate-y-1 hover:shadow-card"><div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-lg">{i}</div><h3 className="mt-2 font-semibold">{t}</h3><p className="mt-1 text-sm text-slate-500">{d}</p></div>))}</div>
      </section>

      <section id="how" className="scroll-mt-20 px-[6vw] py-8">
        <div className="text-xs font-bold uppercase tracking-[.16em] text-brand-400">How it works</div>
        <h2 className="mt-2 max-w-3xl text-3xl font-bold text-white">From prompt to proof, inside your boundary.</h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-300">Apps call one OpenAI-compatible API. The theme you pick here is the same theme as the picture above, and it colours the whole journey. Sensitivity can only go up.</p>
        <Architecture journey={journey} onJourney={setJourney} />
      </section>

      <section id="trust" className="scroll-mt-20 px-[6vw] py-8">
        <div className="grid items-center gap-6 md:grid-cols-2">
          <div><div className="text-xs font-bold uppercase tracking-[.16em] text-brand-400">Security & compliance</div>
            <h2 className="mt-2 text-3xl font-bold text-white">Designed for the questions your regulator will ask.</h2>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-300">{["Fail-closed routing: three independent controls must fail for data to leave", "Supports DPDP Act, RBI IT/outsourcing and IRDAI cyber-security control themes", "RESTRICTED prompts are stored as hashes only", "SSO with Entra ID / AD, MFA and least-privilege roles", "Append-only audit log with SIEM export"].map((x) => <li key={x}>✓ {x}</li>)}</ul></div>
          <div className="rounded-2xl border border-white/10 bg-night-2 p-4">{["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"].map((l, i) => (
            <div key={l} className="flex justify-between border-b border-white/5 py-2 text-sm"><span className="font-mono font-bold">{l}</span><span className="text-slate-300">{i >= 2 ? "🔒 Private models only" : "🔒 Private · ☁️ Approved cloud"}</span></div>))}</div>
        </div>
      </section>

      <section id="editions" className="scroll-mt-20 bg-white px-[6vw] py-8 text-slate-900">
        <div className="text-xs font-bold uppercase tracking-[.16em] text-brand-600">Editions</div>
        <h2 className="mt-2 text-3xl font-bold">Start with a proof. Scale to the enterprise.</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">{PLANS.map(([n, s, items], i) => (
          <div key={n} className={`relative rounded-2xl border p-4 ${i === 1 ? "border-2 border-brand-500 shadow-xl shadow-brand-500/10" : "border-slate-200"}`}>
            {i === 1 && <span className="absolute -top-3 right-5 rounded-full bg-brand-500 px-2.5 py-0.5 text-xs font-bold text-white">Most popular</span>}
            <h3 className="text-lg font-bold">{n}</h3><div className="mb-2 text-sm text-slate-500">{s}</div>
            <ul className="mb-3 space-y-1 text-sm">{items.map((x) => <li key={x}>✓ {x}</li>)}</ul>
            <span className={`${i === 1 ? "btn-primary" : "btn-ghost"} w-full justify-center`}>Talk to your Feuji team</span></div>))}</div>
      </section>
      <footer className="border-t border-white/5 px-[6vw] py-4 text-xs text-slate-500"><Logo sub={false} /><div className="mt-3">SOVERA — Sovereign AI Gateway · A Feuji AI Practice product · © 2026</div></footer>
    </div>
  );
}

type NodeId =
  | "console" | "apps" | "sso" | "edge"
  | "step-0" | "step-1" | "step-2" | "step-3" | "step-4" | "step-5"
  | "pool-a" | "pool-b" | "pool-c" | "cloud"
  | "pg" | "redis" | "metrics";

type Beat = { focus: NodeId[]; say: string; detail: string; trace: string; mode?: "ok" | "warn" | "stop"; edges?: [NodeId, NodeId][] };

const STEPS: [string, string][] = [
  ["Authenticate", "API key · validate"],
  ["Classify", "PII rules · level only rises"],
  ["Policy (OPA)", "Rego · versioned"],
  ["Reserve quota", "Redis Lua"],
  ["Route", "Breaker · failover"],
  ["Stream + meter", "TTFT · tokens · cost"],
];

const SCENARIOS: { id: string; label: string; beats: Beat[] }[] = [
  {
    id: "pan",
    label: "PAN stays private",
    beats: [
      { focus: ["apps"], say: "App calls the gateway", trace: "PUBLIC · inbound", detail: "Marketing Studio sends a PUBLIC prompt that contains a PAN, through the OpenAI-compatible SDK." },
      { focus: ["apps", "edge"], say: "API edge", trace: "POST /v1/chat/completions", edges: [["apps", "edge"]], detail: "The call arrives with bearer key sk-sov-dev-mktg. The console session is not involved." },
      { focus: ["edge", "step-0"], say: "Authenticate", trace: "tenant mktg", edges: [["edge", "step-0"]], detail: "The key resolves to Marketing Studio. The message body and max_tokens pass validation." },
      { focus: ["step-1"], say: "Classify", trace: "PUBLIC → RESTRICTED", edges: [["step-0", "step-1"]], detail: "A PAN is detected. Sensitivity becomes max(declared, detected, tenant floor) and can only go up." },
      { focus: ["step-2"], say: "Policy", trace: "policy v2 · private chain", edges: [["step-1", "step-2"]], detail: "OPA keeps cloud off the chain. CONFIDENTIAL and RESTRICTED stay on private pools, even if this tenant may use cloud for lower levels." },
      { focus: ["step-3", "redis"], say: "Reserve quota", trace: "Redis Lua · reserved", edges: [["step-2", "step-3"]], detail: "One atomic script reserves max_tokens against the daily budget. Over budget would return 429 before any model is called." },
      { focus: ["step-4", "pool-a"], say: "Route", trace: "ALLOW_PRIVATE · pool A", edges: [["step-3", "step-4"], ["step-4", "pool-a"]], detail: "Pool A is healthy, so Qwen 2.5 is selected. Pools B and C stay failover. Approved cloud is not a candidate." },
      { focus: ["step-5", "pool-a"], say: "Stream + meter", trace: "TTFT · tokens · cost", edges: [["step-4", "step-5"]], detail: "vLLM streams the answer. Time to first token, token counts and rupee cost are metered on the way out." },
      { focus: ["pg", "metrics", "step-5"], say: "Audit", trace: "prompt stored as SHA-256", detail: "PostgreSQL records the decision. A RESTRICTED prompt is stored as a hash. Prometheus picks up the request for Grafana." },
    ],
  },
  {
    id: "cloud",
    label: "Cloud failover",
    beats: [
      { focus: ["apps"], say: "Internal request", trace: "INTERNAL · no PII", detail: "IT Service Desk sends an INTERNAL prompt with no customer identifiers. This tenant is allowed to use approved cloud." },
      { focus: ["edge", "step-0"], say: "Authenticate", trace: "tenant itsd", edges: [["apps", "edge"], ["edge", "step-0"]], detail: "The bearer key resolves to IT Service Desk. Validation passes." },
      { focus: ["step-1"], say: "Classify", trace: "stays INTERNAL", edges: [["step-0", "step-1"]], detail: "No PAN, Aadhaar, card or account number. The level stays INTERNAL, which is also this tenant's floor." },
      { focus: ["step-2", "cloud"], say: "Policy", trace: "private first · cloud legal", edges: [["step-1", "step-2"]], detail: "Policy v2 permits cloud for INTERNAL. The chain is still private pools first, then approved cloud." },
      { focus: ["step-3", "redis"], say: "Reserve quota", trace: "Redis Lua · reserved", edges: [["step-2", "step-3"]], detail: "The daily token budget is reserved before a single token is generated." },
      { focus: ["step-4", "pool-a", "pool-b", "pool-c"], say: "Private pools skipped", trace: "breaker open", mode: "warn", edges: [["step-3", "step-4"], ["step-4", "pool-a"], ["step-4", "pool-b"], ["step-4", "pool-c"]], detail: "Pool A, B and C are unhealthy. The circuit breaker skips each one before the first token." },
      { focus: ["step-4", "cloud"], say: "Failover to cloud", trace: "FALLBACK_CLOUD", edges: [["step-4", "cloud"]], detail: "Approved cloud is a legal last resort for this INTERNAL request, so the gateway fails over inside the allow-list." },
      { focus: ["step-5", "cloud", "pg", "metrics"], say: "Stream + audit", trace: "metered · audited", edges: [["step-4", "step-5"]], detail: "Tokens and cost are metered. The audit log records FALLBACK_CLOUD, the endpoint and policy version." },
    ],
  },
  {
    id: "closed",
    label: "Fail closed",
    beats: [
      { focus: ["apps"], say: "Restricted request", trace: "RESTRICTED · claims", detail: "Claims sends a RESTRICTED prompt. This tenant is not allowed to use cloud at all." },
      { focus: ["edge", "step-0"], say: "Authenticate", trace: "tenant claims", edges: [["apps", "edge"], ["edge", "step-0"]], detail: "The key resolves to Claims Intelligence. The body passes validation." },
      { focus: ["step-1"], say: "Classify", trace: "floor RESTRICTED", edges: [["step-0", "step-1"]], detail: "The tenant floor is already RESTRICTED. Detection can raise a level further. It can never lower one." },
      { focus: ["step-2"], say: "Policy", trace: "private pools only", edges: [["step-1", "step-2"]], detail: "OPA and a second check inside the gateway both strip cloud. The chain is pool A, then B, then C." },
      { focus: ["step-3", "redis"], say: "Reserve quota", trace: "reserved · releasable", edges: [["step-2", "step-3"]], detail: "Redis reserves max_tokens. If nothing is served, the full reservation is released." },
      { focus: ["step-4", "pool-a", "pool-b", "pool-c"], say: "No healthy private pool", trace: "each pool skipped", mode: "warn", edges: [["step-3", "step-4"], ["step-4", "pool-a"], ["step-4", "pool-b"], ["step-4", "pool-c"]], detail: "Every private pool is down or its breaker is open. Each is skipped before any prompt is sent." },
      { focus: ["step-4", "cloud"], say: "Cloud refused", trace: "not a candidate", mode: "stop", edges: [["step-4", "cloud"]], detail: "Approved cloud is not a fallback for RESTRICTED data. An outage does not open a path out of the boundary." },
      { focus: ["pg", "metrics", "step-4"], say: "503 fail closed", trace: "DENY_NO_COMPLIANT_ENDPOINT", mode: "stop", detail: "The caller receives 503. The denial is audited, the quota hold is released, and the prompt never leaves." },
    ],
  },
];

type CalloutNote = { anchor: NodeId; title: string; text: string };
type LayerName = "experience" | "access" | "gateway" | "inference" | "store";

function layerOf(id: NodeId): LayerName {
  if (id === "apps" || id === "console") return "experience";
  if (id === "sso" || id === "edge") return "access";
  if (id.startsWith("step")) return "gateway";
  if (id === "pg" || id === "redis" || id === "metrics") return "store";
  return "inference";
}

const CALLOUTS: Record<string, CalloutNote[][]> = {
  pan: [
    [{ anchor: "apps", title: "A bank app asks", text: "A team sends a question the same way it would call ChatGPT. This message is marked Public, but it includes a PAN — a person's tax number." }],
    [{ anchor: "edge", title: "The front door", text: "The app does not sign in like a person. It shows a team key, so SOVERA knows the Marketing team is the one calling." }],
    [{ anchor: "step-0", title: "1 · Who is calling?", text: "SOVERA checks the key and finds Marketing. It also checks that the message is not empty and is not too long. If that check fails, the request stops here." }],
    [{ anchor: "step-1", title: "2 · What is in the message?", text: "SOVERA looks for private details such as a PAN, Aadhaar, card or bank account. It finds a PAN, so this Public message is raised to Restricted. The level can go up. It can never go back down." }],
    [{ anchor: "step-2", title: "3 · Which models are allowed?", text: "A saved rule decides where the message may go. Restricted text must stay on your own models. The public cloud is removed from the list, even if this team may use the cloud for ordinary text." }],
    [
      { anchor: "step-3", title: "4 · Is there budget left?", text: "Before any answer is written, SOVERA sets aside some of this team's daily allowance. If the allowance is already used up, the request stops and no model is called." },
      { anchor: "redis", title: "The counter", text: "Redis keeps that count. The check and the update happen together, so two requests cannot spend the same tokens." },
    ],
    [
      { anchor: "step-4", title: "5 · Pick a healthy model", text: "SOVERA chooses the first private model that is up. If that one is down, it tries the next private model. The cloud is not on this list." },
      { anchor: "pool-a", title: "Your own model", text: "Pool A runs Qwen on your own machines. The message is answered there and does not leave your data centre." },
    ],
    [{ anchor: "step-5", title: "6 · Send the answer back", text: "The model streams the reply. SOVERA times how long the first word takes, counts the tokens, and notes the cost." }],
    [
      { anchor: "pg", title: "Keep the proof", text: "The decision is saved: who called, how sensitive it was, which rule applied, and which model answered. The Restricted words themselves are not stored — only a fingerprint of them." },
      { anchor: "metrics", title: "Show it on the dashboard", text: "The same event is counted for the charts, so you can see that the request stayed inside and what it cost." },
    ],
  ],
  cloud: [
    [{ anchor: "apps", title: "An ordinary question", text: "The IT service desk sends an internal question. There is no customer number in the text. This team is allowed to use an approved cloud model, but only if the private ones cannot answer." }],
    [
      { anchor: "edge", title: "The front door", text: "The app shows the IT team's key. That is how SOVERA knows which team to bill and which rules to use." },
      { anchor: "step-0", title: "1 · Who is calling?", text: "The key matches the IT Service Desk. The message is accepted." },
    ],
    [{ anchor: "step-1", title: "2 · What is in the message?", text: "SOVERA looks for a PAN, Aadhaar, card or account number. It finds none, so the message stays Internal. Nothing is made more sensitive." }],
    [
      { anchor: "step-2", title: "3 · Which models are allowed?", text: "The rule says internal text may use the approved cloud, but your own models are always tried first." },
      { anchor: "cloud", title: "Cloud is only a backup", text: "The approved cloud is on the list as a last resort. It is not the first choice." },
    ],
    [
      { anchor: "step-3", title: "4 · Is there budget left?", text: "SOVERA reserves part of today's allowance before a model starts writing." },
      { anchor: "redis", title: "The counter", text: "Redis records that reservation in one step, so the same tokens cannot be promised twice." },
    ],
    [
      { anchor: "step-4", title: "5 · The private models are down", text: "SOVERA tries pool A, then B, then C. Each one is unhealthy, so each one is skipped. The message has not been sent anywhere yet." },
      { anchor: "pool-a", title: "Skipped", text: "All three private models are down. They are passed over before a single word is sent." },
    ],
    [
      { anchor: "step-4", title: "5 · Use the approved cloud", text: "Because every private model is down, and this message is only Internal, SOVERA may fail over to the approved cloud." },
      { anchor: "cloud", title: "Approved cloud", text: "The answer comes from the cloud on your allow-list. This is a backup path, not the normal one." },
    ],
    [
      { anchor: "step-5", title: "6 · Send the answer back", text: "The reply streams back. Tokens and cost are counted on the way out." },
      { anchor: "pg", title: "Keep the proof", text: "The log records that this was a cloud backup, which model answered, and which rule allowed it." },
    ],
  ],
  closed: [
    [{ anchor: "apps", title: "A sensitive question", text: "The claims team sends a Restricted message. This team is not allowed to use the cloud at all." }],
    [
      { anchor: "edge", title: "The front door", text: "The app shows the claims team's key. SOVERA uses that key to find the team and its rules." },
      { anchor: "step-0", title: "1 · Who is calling?", text: "The key matches Claims. The message is accepted and moves on." },
    ],
    [{ anchor: "step-1", title: "2 · What is in the message?", text: "This team's minimum level is already Restricted. SOVERA can raise a level further if it finds more private details. It can never lower one." }],
    [{ anchor: "step-2", title: "3 · Which models are allowed?", text: "The rule and a second check both remove the cloud. The only choices are your three private models, in order." }],
    [
      { anchor: "step-3", title: "4 · Is there budget left?", text: "SOVERA reserves allowance first. If no model ends up answering, that reservation is given back." },
      { anchor: "redis", title: "The counter", text: "Redis holds the reservation. It is released in full when the request is refused." },
    ],
    [
      { anchor: "step-4", title: "5 · Nowhere private is up", text: "Pool A, B and C are all down. SOVERA skips each one. The message is still inside the gateway. It has not been sent out." },
      { anchor: "pool-a", title: "All private models skipped", text: "None of your own models can take this request right now." },
    ],
    [
      { anchor: "step-4", title: "5 · The cloud is refused", text: "The cloud is not a backup for Restricted data. An outage does not open a door out of your network." },
      { anchor: "cloud", title: "Not allowed", text: "This box stays closed. The message is not sent there." },
    ],
    [
      { anchor: "step-4", title: "The request stops", text: "The caller gets an error. Nothing was generated, and the message never left." },
      { anchor: "pg", title: "Keep the proof", text: "The refusal is saved, and the token hold is released. You can show an auditor that the sensitive text stayed inside." },
    ],
  ],
};

const ASIDE_NOTES: Partial<Record<NodeId, CalloutNote>> = {
  console: { anchor: "console", title: "The console", text: "This is the screen your teams use. They watch traffic, try a prompt, edit the rules, and read the audit log. The console does not send the bank's questions to a model." },
  sso: { anchor: "sso", title: "People sign in here", text: "Staff sign in with the company login. Apps do not use that login. An app shows its own team key instead." },
};

const NOTES: Partial<Record<NodeId, Beat>> = {
  console: { focus: ["console"], say: "Console", trace: "control plane", detail: "The same decision appears in the command center, the playground trace, live traffic and the audit log." },
  sso: { focus: ["sso"], say: "Keycloak OIDC", trace: "console sign-in", detail: "People sign in to the console with enterprise SSO. Applications authenticate separately, with a tenant API key." },
};

const TONE: Record<NodeId, string> = {
  console: "border-sky-400/80 bg-[#0d2748]",
  apps: "border-sky-400/80 bg-[#0d2748]",
  sso: "border-sky-400/80 bg-[#0d2748]",
  edge: "border-sky-400/80 bg-[#0d2748]",
  "step-0": "border-sky-400/70 bg-[#0d2748]",
  "step-1": "border-sky-400/70 bg-[#0d2748]",
  "step-2": "border-sky-400/70 bg-[#0d2748]",
  "step-3": "border-sky-400/70 bg-[#0d2748]",
  "step-4": "border-sky-400/70 bg-[#0d2748]",
  "step-5": "border-sky-400/70 bg-[#0d2748]",
  "pool-a": "border-amber-300/80 bg-[#241a08]",
  "pool-b": "border-slate-600 bg-[#121a28]",
  "pool-c": "border-slate-600 bg-[#121a28]",
  cloud: "border-rose-400/70 bg-[#241018]",
  pg: "border-sky-400/80 bg-[#0d2748]",
  redis: "border-sky-400/80 bg-[#0d2748]",
  metrics: "border-sky-400/80 bg-[#0d2748]",
};

function glow(id: NodeId, mode: Beat["mode"], theme: JourneyTheme) {
  if (mode === "stop" && id !== "pg" && id !== "metrics") return "ring-2 ring-rose-400 shadow-[0_0_26px_rgba(251,113,133,.55)]";
  if (mode === "warn" && (id === "pool-a" || id === "pool-b" || id === "pool-c" || id === "step-4")) return "ring-2 ring-amber-300 shadow-[0_0_22px_rgba(251,191,36,.45)]";
  return theme.ring;
}

type Box = { x: number; y: number; w: number; h: number; cx: number; cy: number };

function edgeStroke(mode: Beat["mode"], theme: JourneyTheme) {
  if (mode === "stop") return "#fb7185";
  if (mode === "warn") return "#fbbf24";
  return theme.stroke;
}

function connector(a: Box, b: Box): string | null {
  const overlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const sameRow = overlap > Math.min(a.h, b.h) * 0.45;
  if (sameRow) {
    const y = (a.cy + b.cy) / 2;
    if (b.cx >= a.cx) return `M ${a.x + a.w + 2} ${y} H ${b.x - 11}`;
    return `M ${a.x - 2} ${y} H ${b.x + b.w + 11}`;
  }
  if (b.cy <= a.cy) return null;
  if (Math.abs(a.cx - b.cx) < 40) return `M ${a.cx} ${a.y + a.h + 3} V ${b.y - 11}`;
  const y1 = a.y + a.h + 3;
  const y2 = b.y - 11;
  const span = y2 - y1;
  if (span > 280 || span < 16) return null;
  const mid = y2 - Math.min(34, span * 0.45);
  return `M ${a.cx} ${y1} V ${mid} H ${b.cx} V ${y2}`;
}

function Node({ id, title, sub, kicker, active, mode, onPick, children }: {
  id: NodeId; title: string; sub: string; kicker?: string; active: boolean; mode: Beat["mode"]; onPick: (id: NodeId) => void; children?: ReactNode;
}) {
  const theme = useContext(JourneyThemeContext);
  const store = id === "pg" || id === "redis" || id === "metrics";
  const stroke = edgeStroke(mode, theme);
  return (
    <button type="button" data-node={id} data-active={active ? "true" : undefined} onClick={() => onPick(id)}
      className={`relative z-[2] flex h-full w-full flex-col justify-center rounded-xl border px-3 py-2 text-center transition duration-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${theme.focus} ${TONE[id]} ${active ? `scale-[1.03] opacity-100 ${glow(id, mode, theme)}` : "opacity-45 saturate-50 hover:opacity-80"}`}>
      {active && store && (
        <svg className="pointer-events-none absolute -top-5 left-1/2 h-5 w-5 -translate-x-1/2 overflow-visible" viewBox="0 0 20 20" aria-hidden>
          <path d="M10 0 V12" fill="none" stroke={stroke} strokeWidth="1.8" strokeDasharray="3 3" className="sovera-dash" />
          <path d="M5.5 10 L10 16 L14.5 10" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {active && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-white shadow-[0_0_10px_#fff] motion-safe:animate-pulse" />}
      {kicker && <div className="text-[10px] font-bold text-sky-300">{kicker}</div>}
      <div className="text-[13px] font-semibold leading-tight text-white">{title}</div>
      <div className="mt-1 text-[10.5px] leading-snug text-slate-400">{sub}</div>
      {children}
    </button>
  );
}

function Architecture({ journey, onJourney }: { journey: string; onJourney: (id: string) => void }) {
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [aside, setAside] = useState<Beat | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Partial<Record<NodeId, Box>>>({});
  const boxSig = useRef("");
  const scenario = SCENARIOS.find((s) => s.id === journey) ?? SCENARIOS[0];
  const theme = THEMES[scenario.id] ?? THEMES.pan;
  const current = scenario.beats[Math.min(beat, scenario.beats.length - 1)];
  const shown = aside ?? current;
  const active = new Set(shown.focus);
  const mode = shown.mode ?? "ok";
  const stepOn = Math.max(-1, ...[...active].filter((id) => id.startsWith("step-")).map((id) => Number(id.slice(5))));

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  useEffect(() => {
    setBeat(0);
    setAside(null);
  }, [journey]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setBeat((b) => (b + 1) % scenario.beats.length), 1900);
    return () => window.clearInterval(id);
  }, [playing, scenario.id, scenario.beats.length]);

  useLayoutEffect(() => {
    const root = boardRef.current;
    if (!root) return;
    const measure = () => {
      const rr = root.getBoundingClientRect();
      const next: Partial<Record<NodeId, Box>> = {};
      root.querySelectorAll<HTMLElement>("[data-node]").forEach((el) => {
        const id = el.dataset.node as NodeId;
        const b = el.getBoundingClientRect();
        next[id] = { x: b.left - rr.left, y: b.top - rr.top, w: b.width, h: b.height, cx: b.left - rr.left + b.width / 2, cy: b.top - rr.top + b.height / 2 };
      });
      const sig = JSON.stringify(next);
      if (sig !== boxSig.current) { boxSig.current = sig; setBoxes(next); }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [beat, journey, aside]);

  function pickScenario(id: string) {
    onJourney(id);
    setBeat(0);
    setAside(null);
  }
  function go(delta: number) {
    setAside(null);
    setBeat((b) => (b + delta + scenario.beats.length) % scenario.beats.length);
  }
  function onPick(id: NodeId) {
    const note = NOTES[id];
    const idx = scenario.beats.findIndex((b) => b.focus.includes(id));
    setPlaying(false);
    if (note && idx < 0) setAside(note);
    else if (idx >= 0) { setAside(null); setBeat(idx); }
  }

  const flow = aside ? [] : scenario.beats.slice(0, beat + 1).flatMap((b, i) => (b.edges ?? []).map(([from, to]) => ({
    key: `${from}>${to}`, from, to, mode: b.mode, live: i === beat,
  }))).reduce<{ key: string; from: NodeId; to: NodeId; mode: Beat["mode"]; live: boolean }[]>((acc, edge) => {
    const prev = acc.findIndex((e) => e.key === edge.key);
    if (prev >= 0) acc[prev] = edge; else acc.push(edge);
    return acc;
  }, []);
  const flowPaths = flow.flatMap((edge) => {
    const a = boxes[edge.from];
    const b = boxes[edge.to];
    if (!a || !b) return [];
    const d = connector(a, b);
    return d ? [{ ...edge, d }] : [];
  });

  const storyTone = mode === "stop" ? "border-rose-400/40 bg-rose-500/10" : mode === "warn" ? "border-amber-300/40 bg-amber-400/10" : theme.story;
  const storyInk = mode === "stop" ? "text-rose-200" : mode === "warn" ? "text-amber-100" : theme.ink;
  const activeNotes: CalloutNote[] = aside
    ? (ASIDE_NOTES[aside.focus[0]] ? [ASIDE_NOTES[aside.focus[0]] as CalloutNote] : [])
    : (CALLOUTS[scenario.id]?.[beat] ?? []);

  function Bubble({ note }: { note: CalloutNote }) {
    const box = boxes[note.anchor];
    const bandEl = boardRef.current?.querySelector<HTMLElement>(`[data-layer="${layerOf(note.anchor)}"]`);
    const root = boardRef.current;
    let shift = 0;
    let tail = 28;
    if (box && bandEl && root) {
      const bandLeft = bandEl.getBoundingClientRect().left - root.getBoundingClientRect().left;
      const contentLeft = bandLeft + 16;
      const contentWidth = bandEl.getBoundingClientRect().width - 32;
      const bubble = Math.min(420, contentWidth);
      const center = box.cx - contentLeft;
      const channel = 36;
      const room = Math.max(0, contentWidth - bubble);
      shift = center > contentWidth / 2
        ? Math.max(0, Math.min(center - bubble - channel, room))
        : Math.max(0, Math.min(center + channel, room));
      tail = Math.max(16, Math.min(center - shift, bubble - 16));
    }
    const skin = mode === "stop"
      ? "border-rose-300/70 bg-[#3b121c] text-rose-50"
      : mode === "warn"
        ? "border-amber-300/70 bg-[#3a2c0c] text-amber-50"
        : theme.bubble;
    const tip = mode === "stop" ? "border-rose-300/70 bg-[#3b121c]" : mode === "warn" ? "border-amber-300/70 bg-[#3a2c0c]" : theme.tip;
    return (
      <div className={`sovera-in relative z-[3] mt-3 max-w-[420px] rounded-2xl border px-4 py-3 shadow-[0_12px_28px_rgba(0,0,0,.28)] ${skin}`} style={{ marginLeft: shift }}>
        <span aria-hidden className={`absolute -top-[7px] h-3.5 w-3.5 rotate-45 border-l border-t ${tip}`} style={{ left: tail - 7 }} />
        <div className="text-[11px] font-bold uppercase tracking-[.14em]">{note.title}</div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-white">{note.text}</p>
      </div>
    );
  }

  function notesFor(layer: LayerName) {
    const list = activeNotes.filter((n) => layerOf(n.anchor) === layer);
    if (!list.length) return null;
    return list.map((n) => <Bubble key={`${scenario.id}-${beat}-${n.anchor}-${n.title}`} note={n} />);
  }

  return (
    <JourneyThemeContext.Provider value={theme}>
    <figure className="mt-4">
      <div className={`rounded-3xl border bg-[#071422] p-3 shadow-[0_18px_40px_rgba(0,0,0,.35)] ${theme.frame}`}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {SCENARIOS.map((s) => (
            <button key={s.id} type="button" onClick={() => pickScenario(s.id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${s.id === scenario.id ? (THEMES[s.id]?.pillOn ?? theme.pillOn) : "border-white/10 text-slate-300 hover:border-white/30 hover:text-white"}`}>
              {s.label}
            </button>
          ))}
          <div className="flex-1" />
          <button type="button" onClick={() => go(-1)} className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-white/40">Prev</button>
          <button type="button" onClick={() => { setAside(null); setPlaying((p) => !p); }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${theme.play}`}>
            {playing ? "Pause" : "Play"}
          </button>
          <button type="button" onClick={() => go(1)} className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-white/40">Next</button>
        </div>

        <div data-beat={beat} className={`mb-3 rounded-2xl border px-4 py-3 ${storyTone}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`h-2 w-2 rounded-full bg-current motion-safe:animate-pulse ${storyInk}`} />
            <span className={`text-[11px] font-bold uppercase tracking-[.14em] ${storyInk}`}>{shown.say}</span>
            <span className="rounded-md bg-black/30 px-2 py-0.5 font-mono text-[10.5px] text-slate-200">{shown.trace}</span>
            <span className="ml-auto text-[10px] text-slate-500">{aside ? "pinned" : `${beat + 1} / ${scenario.beats.length}`}</span>
          </div>
          <div className="mt-3 flex gap-1">
            {scenario.beats.map((b, i) => (
              <button key={b.say + i} type="button" aria-label={`Step ${i + 1}: ${b.say}`}
                onClick={() => { setAside(null); setBeat(i); setPlaying(false); }}
                className={`h-1.5 flex-1 rounded-full transition-all ${i === beat && !aside ? theme.dot : i < beat ? theme.dotDone : "bg-white/15"}`} />
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <div ref={boardRef} className="relative min-w-[960px] space-y-3">
            <div data-layer="experience" className="rounded-2xl border border-white/5 bg-[#0a1a30]/80 px-3 py-2">
              <div className="mb-2 text-[10px] font-bold tracking-[.2em] text-slate-500">EXPERIENCE</div>
              <div className="grid grid-cols-2 gap-4">
                <Node id="console" title="Console" sub="Dashboards · policies · playground · models" active={active.has("console")} mode={mode} onPick={onPick} />
                <Node id="apps" title="Bank apps & agents" sub="OpenAI-compatible SDK" active={active.has("apps")} mode={mode} onPick={onPick} />
              </div>
              {notesFor("experience")}
            </div>

            <div data-layer="access" className="rounded-2xl border border-white/5 bg-[#0a1a30]/80 px-3 py-2">
              <div className="mb-2 text-[10px] font-bold tracking-[.2em] text-slate-500">ACCESS & IDENTITY</div>
              <div className="grid grid-cols-2 gap-4">
                <Node id="sso" title="Keycloak OIDC" sub="Console sign-in · Entra ID / AD" active={active.has("sso")} mode={mode} onPick={onPick} />
                <Node id="edge" title="API edge" sub="/v1/chat/completions · bearer key" active={active.has("edge")} mode={mode} onPick={onPick} />
              </div>
              {notesFor("access")}
            </div>

            <div data-layer="gateway" className={`rounded-2xl border px-4 py-2 transition duration-500 ${stepOn >= 0 ? `${theme.gate} bg-[#08182c]` : "border-white/10 bg-[#08182c]"}`}>
              <div className="relative z-[3] mb-2 flex items-center justify-between gap-3">
                <div className="bg-[#08182c] pr-2 text-[10px] font-bold tracking-[.2em] text-slate-500">GATEWAY DATA PLANE</div>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${theme.live}`}>{playing ? "Live path" : "Paused"}</div>
              </div>
              <div className="flex items-stretch gap-10">
                {STEPS.map(([title, sub], i) => (
                  <div key={title} className="flex min-w-0 flex-1">
                    <Node id={`step-${i}` as NodeId} kicker={String(i + 1)} title={title} sub={sub} active={active.has(`step-${i}` as NodeId)} mode={mode} onPick={onPick}>
                      {i === 1 && (
                        <div className={`mx-auto mt-2 w-fit rounded-md px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white ${scenario.id === "cloud" ? "bg-sky-600" : "bg-rose-600"} ${active.has("step-1") ? "motion-safe:animate-pulse" : "opacity-80"}`}>
                          {scenario.id === "cloud" ? "STAYS INTERNAL" : scenario.id === "closed" ? "RESTRICTED" : "PAN → RESTRICTED"}
                        </div>
                      )}
                    </Node>
                  </div>
                ))}
              </div>
              <div className="relative z-[3] mt-3 h-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-300 transition-all duration-700" style={{ width: stepOn < 0 ? "0%" : `${((stepOn + 1) / STEPS.length) * 100}%` }} />
              </div>
              {notesFor("gateway")}
            </div>

            <div data-layer="inference" className="rounded-2xl border border-white/5 bg-[#120f0c] px-3 py-2">
              <div className="relative z-[3] mb-2 w-fit bg-[#120f0c] pr-2 text-[10px] font-bold tracking-[.2em] text-slate-500">INFERENCE PLANE</div>
              <div className="grid grid-cols-4 gap-3">
                <Node id="pool-a" title="Private pool A" sub="vLLM · Qwen 2.5 7B AWQ" active={active.has("pool-a")} mode={mode} onPick={onPick} />
                <Node id="pool-b" title="Private pool B" sub="SGLang · Llama 3.1 8B" active={active.has("pool-b")} mode={mode} onPick={onPick} />
                <Node id="pool-c" title="Private pool C" sub="vLLM · Gemma 2 9B FP8" active={active.has("pool-c")} mode={mode} onPick={onPick} />
                <Node id="cloud" title="Approved cloud" sub="PUBLIC / INTERNAL · allow-list" active={active.has("cloud")} mode={mode} onPick={onPick} />
              </div>
              {notesFor("inference")}
            </div>

            <div data-layer="store" className="rounded-2xl border border-white/5 bg-[#0a1a30]/80 px-3 py-2">
              <div className="mb-2 text-[10px] font-bold tracking-[.2em] text-slate-500">PERSISTENCE · AUDIT · OBSERVABILITY</div>
              <div className="grid grid-cols-3 gap-3">
                <Node id="pg" title="PostgreSQL" sub="Config · audit · usage ledger" active={active.has("pg")} mode={mode} onPick={onPick} />
                <Node id="redis" title="Redis" sub="Atomic token quota" active={active.has("redis")} mode={mode} onPick={onPick} />
                <Node id="metrics" title="Prometheus → Grafana" sub="Gateway /metrics · SIEM export" active={active.has("metrics")} mode={mode} onPick={onPick} />
              </div>
              {notesFor("store")}
            </div>
            <svg className="pointer-events-none absolute inset-0 z-[1] h-full w-full overflow-visible" aria-hidden>
              <defs>
                <marker id="flow-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M1 1 L8 5 L1 9" fill="none" stroke="context-stroke" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </marker>
              </defs>
              {flowPaths.map((p) => (
                <g key={p.key}>
                  <path d={p.d} fill="none" stroke={edgeStroke(p.mode, theme)} strokeWidth={p.live ? 2.4 : 1.7} strokeLinecap="round" strokeDasharray="4 5" className="sovera-dash" markerEnd="url(#flow-head)" opacity={p.live ? 1 : 0.7} />
                  {p.live && <circle r="3.1" fill={edgeStroke(p.mode, theme)} className="sovera-packet"><animateMotion dur="1.05s" repeatCount="indefinite" path={p.d} /></circle>}
                </g>
              ))}
            </svg>
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-sm text-slate-400">The dotted line is the live request. The theme you pick colours every step of that journey. Click any box to pause. Sensitivity can only go up.</figcaption>
    </figure>
    </JourneyThemeContext.Provider>
  );
}
