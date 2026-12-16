# API reference

Full interactive reference: `http://localhost:8000/docs` (OpenAPI).

## Data plane (tenant API key)

| Method | Path | Notes |
|---|---|---|
| POST | `/v1/chat/completions` | OpenAI-compatible. Header `X-Sensitivity: PUBLIC\|INTERNAL\|CONFIDENTIAL\|RESTRICTED` (default INTERNAL). `model: "auto"` lets policy choose. |
| GET | `/v1/models` | Models visible to the tenant |

Every response carries `X-Request-Id`; non-streaming responses also carry `X-Sovera-Decision` and a `gateway` object.
Streaming responses end with an extra SSE event `{"gateway": {...}}` before `[DONE]`:

```json
{"gateway": {"request_id": "req_…", "decision": "ALLOW_PRIVATE", "final_sensitivity": "RESTRICTED",
  "detected": ["IN_PAN"], "endpoint": "sov-pool-a", "location": "private", "policy_version": 2,
  "input_tokens": 31, "output_tokens": 84, "ttft_ms": 146, "latency_ms": 1730, "estimated_cost_inr": 0.0099,
  "trace": [{"step": "classify", "status": "warn", "detail": "IN_PAN -> RESTRICTED"}, …]}}
```

Errors: `{"error": {"type": "DENY_…", "message": "…", "request_id": "…", "policy_version": n}, "gateway": {…}}`

## Auth

| POST `/auth/dev-token` `{"user": "admin|security|security2|finops|developer"}` | dev mode only |
|---|---|
| GET `/auth/me` | current principal |
| GET `/auth/config` | auth mode and demo users |

## Control plane (JWT)

| Area | Endpoints | Roles |
|---|---|---|
| Dashboard | `GET /admin/stats?minutes=30` | any |
| Requests | `GET /admin/requests?tenant&decision&level&q&limit`, `GET /admin/requests/{id}` | any |
| Endpoints | `GET/POST /admin/endpoints`, `POST /admin/endpoints/{id}/enabled`, `POST /admin/endpoints/{id}/approve` | admin; security for enable/approve |
| Tenants | `GET/POST /admin/tenants`, `PATCH /admin/tenants/{id}`, `POST /admin/tenants/{id}/keys`, `POST /admin/keys/{id}/revoke`, `POST /admin/tenants/{id}/reset-usage` | admin; finops for budgets; developer for keys |
| Policies | `GET /admin/policies`, `POST /admin/policies/drafts`, `PATCH /admin/policies/{id}`, `POST …/{id}/dry-run`, `…/submit`, `…/approve`, `…/reject`, `POST /admin/policies/rollback` | admin/security; approve = security, not the author |
| Playground | `POST /admin/playground/chat` | admin, security, developer |
| FinOps | `GET /admin/usage/summary?days`, `GET /admin/usage/chargeback.csv` | admin, finops |
| Audit | `GET /admin/audit/requests.csv`, `GET /admin/audit/events`, `GET /admin/audit/evidence` | admin, security (+finops for CSV) |
| Benchmarks | `POST/GET /admin/benchmarks` | admin to run |
| Settings | `GET/PUT /admin/settings/retention`, `GET/PUT /admin/chaos` | security/admin |
| Ops | `GET /healthz`, `GET /metrics` | public (protect at the ingress) |
