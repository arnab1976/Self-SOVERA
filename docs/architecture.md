# Architecture

## Request path

| # | Step | Module | Failure behaviour |
|---|---|---|---|
| 1 | Authenticate tenant (hashed API key) | `security.tenant_from_key` | 401 |
| 2 | Validate body, `max_tokens` range | `pipeline.prepare` | 400 `DENY_VALIDATION` |
| 3 | Classify: level = max(declared, detected PII, tenant floor) | `core/classifier.py` | detector error → RESTRICTED |
| 4 | Policy decision + ordered candidate chain | `core/policy.py` or OPA (`policies/`) | engine error → 503 `DENY_POLICY_ERROR` |
| 5 | Atomic budget reservation of `max_tokens` | `core/quota.py` (Redis Lua) | 429 `DENY_QUOTA` |
| 6 | Route: skip unhealthy, circuit breaker, failover before first token | `pipeline.execute`, `core/health.py` | none healthy → 503 `DENY_NO_COMPLIANT_ENDPOINT` |
| 7 | Stream SSE, capture TTFT, tokens, cost | `pipeline.execute` | client disconnect → upstream cancelled |
| 8 | Reconcile budget, write `RequestLog` with trace | `pipeline.finalise` | — |

### Three independent controls keep sensitive data private

1. The policy (Python or Rego) never puts a cloud endpoint into a chain when cloud is not allowed for the level/tenant.
2. `pipeline.prepare` strips cloud endpoints again ("defence in depth") regardless of the policy result.
3. In production the GPU zone has no internet route; only an egress proxy with an allow-list can reach cloud providers.

## Decisions

`ALLOW_PRIVATE`, `FALLBACK_PRIVATE`, `ALLOW_CLOUD`, `FALLBACK_CLOUD`, `DENY_SENSITIVITY` (403), `DENY_QUOTA` (429),
`DENY_NO_COMPLIANT_ENDPOINT` (503), `DENY_POLICY_ERROR` (503), `DENY_VALIDATION` (400).

## Data model

`tenants`, `api_keys` (SHA-256 hashes only), `endpoints`, `policy_versions` (draft → pending → active → superseded),
`requests` (audit; prompt stored as full / redacted / SHA-256 by level), `audit_events` (control-plane changes),
`benchmark_runs`, `settings`.

## Policy life cycle (four-eyes)

Draft (security or admin) → dry-run against recent traffic → submit → **approve by a different Security Officer** →
active. Rollback creates a new active version with an earlier configuration and is audited.

## Observability

`/metrics` exposes `sovera_requests_total{tenant,decision,level}`, `sovera_ttft_seconds`, `sovera_gateway_overhead_seconds`,
`sovera_tokens_total`, `sovera_cost_inr_total`, `sovera_upstream_errors_total`, `sovera_sensitivity_upgrades_total`.
Scrape vLLM `/metrics` and NVIDIA DCGM alongside (see `deploy/prometheus/prometheus.yml`).
