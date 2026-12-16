import { useEffect, useState } from "react";
import { Badge, Card, Level, useToast } from "../components/ui";
import { put } from "../lib/api";
import { is, useAuth } from "../lib/auth";
import { usePoll } from "../lib/hooks";

export default function Settings() {
  const { user } = useAuth();
  const toast = useToast();
  const [r] = usePoll<any>("/admin/settings/retention");
  const [days, setDays] = useState<number[]>([]);
  useEffect(() => { if (r) setDays(r.days); }, [r]);
  const save = () => put("/admin/settings/retention", { days }).then(() => toast("✅ Retention saved")).catch((e) => toast("❌ " + e.message));

  return (
    <div className="space-y-4">
      <Card title="Data retention by sensitivity" action={is(user, "admin", "security") && <button className="btn-primary btn-sm" onClick={save}>Save</button>}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{r?.levels.map((l: string, i: number) => (
          <div key={l}><Level l={l} /><input className="input mt-2" type="number" disabled={!is(user, "admin", "security")} value={days[i] ?? 0} onChange={(e) => setDays(days.map((d, j) => (j === i ? +e.target.value : d)))} /><div className="muted">days</div></div>))}</div>
        <div className="muted mt-2">Retention for RESTRICTED follows regulatory requirements — confirm with compliance. Enforced by the retention job (see docs/operations.md).</div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Identity">
          {[["Authentication mode", "SOVERA_AUTH_MODE = dev | oidc"], ["Identity provider", "Keycloak realm federated to Entra ID / AD"], ["Role mapping", "Keycloak realm roles sovera-admin, sovera-security, sovera-finops, sovera-developer"], ["MFA", "Enforced by the IdP for administrator roles"]].map(([a, b]) =>
            <div key={a} className="border-b border-slate-100 py-2.5 last:border-0"><b className="text-sm">{a}</b><div className="muted">{b}</div></div>)}
        </Card>
        <Card title="Integrations">
          {[["Prometheus", "/metrics on the gateway", "Connected"], ["Grafana", "Dashboards in deploy/grafana", "Connected"], ["OPA", "SOVERA_POLICY_ENGINE=opa", "Optional"], ["SIEM", "Export audit CSV / syslog shipper", "Configure"]].map(([a, b, s]) =>
            <div key={a} className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-0"><div><b className="text-sm">{a}</b><div className="muted">{b}</div></div><Badge tone={s === "Connected" ? "green" : "slate"}>{s}</Badge></div>)}
        </Card>
      </div>
    </div>
  );
}
