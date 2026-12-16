# SOVERA — Sovereign AI Gateway

**Private AI. Governed by design.**

SOVERA is a private-first LLM gateway for banks, insurers and other regulated enterprises. Applications call **one OpenAI-compatible API**. SOVERA authenticates the calling tenant, classifies how sensitive the request is, applies a versioned routing policy, enforces token budgets atomically, routes to a **private model** (vLLM / SGLang / Ollama) or — only where policy allows — an approved cloud model, and writes an audit record for every decision.

```
App ──► /v1/chat/completions ──► authenticate ─► validate ─► classify (PII) ─► policy (OPA) ─► budget (Redis) ─► route ─► stream & meter ─► audit
                                                                       sensitivity can only go UP          fail closed on any error
```

| | |
|---|---|
| **Data plane** | OpenAI-compatible `/v1/chat/completions` (streaming + non-streaming) and `/v1/models` |
| **Control plane** | Endpoints, tenants & API keys, routing policy with four-eyes approval, FinOps, benchmarks, audit, settings |
| **Console** | React + Tailwind: landing page, role-based console with 10 modules |
| **Policy** | Python reference engine + identical Rego policy for OPA, both unit-tested |
| **Ops** | Prometheus metrics, Grafana dashboard, Docker Compose, Helm chart, CI |

---

## Quick start (Docker, no GPU needed)

```bash
cp .env.example .env
docker compose up -d --build        # or: make up
```

| URL | What |
|---|---|
| http://localhost:3000 | Product site + console (sign in as any demo user) |
| http://localhost:8000/docs | OpenAPI / Swagger for the gateway |
| http://localhost:3001 | Grafana → *SOVERA – Gateway overview* |
| http://localhost:9090 | Prometheus |

Generate demo traffic so the dashboards come alive:

```bash
python3 scripts/traffic_gen.py --rate 3 --minutes 10      # or: make traffic
bash scripts/smoke_test.sh                                  # or: make smoke
```

`mock-llm` emulates four OpenAI-compatible model servers (`/a`, `/b`, `/c`, `/cloud`). Simulate an outage with
`curl -XPOST localhost:9000/a/admin/down` (and `/up` to restore) to watch failover and fail-closed behaviour.

## Local development (without Docker)

```bash
make setup                 # Python venv + npm install
make api                   # gateway on :8000 — SQLite + in-process mock models, no other services needed
make web                   # console on :5173 (proxies /api → :8000)
```

Call the gateway like any OpenAI endpoint (seeded dev keys are `sk-sov-dev-<tenant>`):

```bash
curl localhost:8000/v1/chat/completions \
  -H "Authorization: Bearer sk-sov-dev-mktg" -H "X-Sensitivity: PUBLIC" -H "Content-Type: application/json" \
  -d '{"model":"auto","messages":[{"role":"user","content":"Remind Ravi, PAN ABCPK1234F, about KYC"}]}'
# → served by a PRIVATE pool: the PAN raised the request to RESTRICTED
```

```python
from openai import OpenAI
client = OpenAI(base_url="http://localhost:8000/v1", api_key="sk-sov-dev-retail")
r = client.chat.completions.create(model="auto", messages=[{"role": "user", "content": "Summarise complaints"}],
                                   extra_headers={"X-Sensitivity": "CONFIDENTIAL"})
print(r.choices[0].message.content, r.model_extra["gateway"]["decision"])
```

## Tests

```bash
make test-api       # 28 pytest tests: classifier, policy, quota race, end-to-end API, four-eyes, RBAC
make test-policy    # 7 Rego tests (opa test policies)
make test-web       # TypeScript type-check + production build
```

## Repository layout

```
backend/                FastAPI gateway (data plane + control plane)
  app/core/             classifier · policy (local + OPA) · quota (Redis Lua) · health/circuit breaker
                        providers (OpenAI-compatible + mock) · pipeline · metrics
  app/api/              v1.py (data plane) · admin.py (control plane) · auth.py
  app/services/         benchmark runner · health prober
  app/seed.py           demo workspace (5 tenants, 4 endpoints, policy v1/v2)
  tests/                pytest suite
frontend/               React 18 + Vite + Tailwind + Recharts console
  src/pages/            Landing, Login, Dashboard, Traffic, Playground, Models, Policies,
                        Tenants, FinOps, Benchmarks, Audit, Settings
policies/sovera/        routing.rego + routing_test.rego
mock-llm/               OpenAI-compatible fake model servers for GPU-free dev
deploy/                 prometheus · grafana · keycloak realm · helm chart
scripts/                traffic_gen.py · smoke_test.sh
docs/                   architecture, API, operations, real-GPU deployment, demo script, ADRs
demo/                   standalone single-file click-through demo (no backend)
```

## Demo users (dev auth mode)

| User | Role | Can |
|---|---|---|
| Priya | Platform Administrator | everything except approving policies |
| Rahul, Anita | Security Officer | draft / approve policies (four-eyes: two different officers), failure injection |
| Meera | FinOps Analyst | budgets, usage, chargeback |
| Arjun | Application Developer | playground, models, API keys |

## Moving to production

Read **docs/operations.md** before deploying. At minimum:

1. `SOVERA_AUTH_MODE=oidc` with your Keycloak / Entra ID (realm template in `deploy/keycloak`). The console currently ships the dev login screen; add your OIDC redirect (PKCE) flow in `frontend/src/lib/auth.tsx`.
2. `SOVERA_SEED_DEMO_DATA=false`, `SOVERA_CHAOS_ENABLED=false`, a long random `SOVERA_JWT_SECRET`, secrets from a vault.
3. `SOVERA_POLICY_ENGINE=opa` with the Rego bundle (OPA as a sidecar — see the Helm chart).
4. Point endpoints at real vLLM / SGLang servers (docs/deploy-vllm.md); keep the GPU zone without internet egress.
5. Replace `create_all` with Alembic migrations, add DB partitioning for `requests`, ship logs to your SIEM.
6. Plug Microsoft Presidio into `app/core/classifier.py` (`PresidioDetector`) and tune detectors on your data.

## Status and honesty notes

This repository is a working **reference implementation** and demo platform, not a certified production system.
Performance and cost figures from `mock-llm` are illustrative. Compliance mappings (DPDP, RBI, IRDAI, ISO 27001) are
indicative and must be confirmed by the client's compliance team. Open-model licences must be reviewed by legal.

© 2026 Feuji Software Solutions — Feuji AI Practice. All rights reserved. See LICENSE.
