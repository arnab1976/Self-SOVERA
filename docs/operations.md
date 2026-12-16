# Operations & production checklist

## Configuration (env, prefix `SOVERA_`)

| Variable | Default | Production |
|---|---|---|
| `DATABASE_URL` | SQLite | `postgresql+asyncpg://…` (primary + replica) |
| `REDIS_URL` | empty (in-memory quota) | Redis Sentinel/cluster — **required** with >1 replica |
| `AUTH_MODE` | dev | `oidc` + `OIDC_ISSUER`, `OIDC_AUDIENCE` |
| `JWT_SECRET` | change-me | unused in oidc mode; long random value otherwise |
| `POLICY_ENGINE` | local | `opa` (sidecar) |
| `CHAOS_ENABLED` | true | **false** |
| `SEED_DEMO_DATA` | true | **false** |
| `BREAKER_FAILURES` / `BREAKER_COOLDOWN_S` | 3 / 30 | tune per SLO |

## Go-live checklist

- [ ] VAPT closed; secrets in vault; admin MFA at the IdP
- [ ] Routing matrix approved by CISO; `opa test` and pytest green in CI
- [ ] Fail-closed tests: all private pools down, OPA down, classifier down
- [ ] Soak test at 1.3× peak; quota correctness under concurrency
- [ ] Alembic migrations replace `create_all`; `requests` table partitioned by month
- [ ] Retention job deletes per level (`/admin/settings/retention`) — implement as a scheduled job
- [ ] Logs and `/admin/audit/requests.csv` shipped to SIEM; `/metrics` and `/healthz` restricted at the ingress
- [ ] Runbooks: GPU node failure, residency alert, quota dispute, policy rollback, model upgrade, credential compromise

## Runbook snippets

* **Endpoint failing** — breaker opens after `BREAKER_FAILURES` consecutive errors for `BREAKER_COOLDOWN_S`; check
  *Models & endpoints* and `sovera_upstream_errors_total`.
* **Policy rollback** — *Routing policies* → version history → **Roll back** (audited as `policy.rollback`).
* **Credential compromise** — *Tenants & keys* → revoke key; review `/admin/requests?tenant=…`.
