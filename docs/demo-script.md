# 10-minute client demo

Prereq: `make up` and `make traffic` running in a terminal.

1. **Website** (http://localhost:3000) — problem → platform → security → editions.
2. **Sign in as Priya (admin)** → Command center: live KPIs, zero residency violations, decisions, budgets.
3. **Playground → "PII auto-upgrade"**: Marketing sends PUBLIC with a PAN → RESTRICTED → private pool. Point at the
   8-step trace and the `sha256:` stored prompt in *Live traffic → row → trace*.
4. **Playground → "Blocked cloud request"**: Claims asks for the cloud model with Aadhaar → 403 `DENY_SENSITIVITY`.
5. **Models → Take all private pools down** → *Live traffic* shows RESTRICTED requests returning
   `DENY_NO_COMPLIANT_ENDPOINT` while INTERNAL traffic from cloud-enabled tenants falls back to cloud. Restore.
   (With docker: `curl -XPOST localhost:9000/a/admin/down` demonstrates real health-probe failover to pool B.)
6. **Policies**: switch user to **Rahul (security)** → Create draft → toggle a cell → Dry-run → Submit.
   Try to approve as Rahul (blocked: four-eyes). Switch to **Anita** → Approve → version increments everywhere.
7. **FinOps** (Meera): cost by tenant, private share, chargeback CSV.
8. **Benchmark lab** (Priya): run across all endpoints; show config hash and P95 metrics.
9. **Audit** → download the evidence pack.
10. **Grafana** (http://localhost:3001) for the SRE view.
