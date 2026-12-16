"""End-to-end tests through the real FastAPI app with the in-process mock model."""
import json

from tests.conftest import key, token


def test_health(client):
    assert client.get("/healthz").json()["status"] == "ok"


def test_rejects_missing_key(client):
    assert client.post("/v1/chat/completions", json={}).status_code == 401


def test_pii_upgrade_stays_private(client):
    r = client.post("/v1/chat/completions", headers={**key("mktg"), "X-Sensitivity": "PUBLIC"},
                    json={"model": "auto", "messages": [{"role": "user", "content": "Remind Ravi, PAN ABCPK1234F, about KYC"}]})
    g = r.json()["gateway"]
    assert r.status_code == 200
    assert g["final_sensitivity"] == "RESTRICTED" and g["location"] == "private" and g["decision"] == "ALLOW_PRIVATE"


def test_cloud_allowed_for_public(client):
    r = client.post("/v1/chat/completions", headers={**key("mktg"), "X-Sensitivity": "PUBLIC"},
                    json={"model": "cloud-approved", "messages": [{"role": "user", "content": "Write a tagline"}]})
    assert r.json()["gateway"]["decision"] == "ALLOW_CLOUD"


def test_cloud_denied_for_private_tenant(client):
    r = client.post("/v1/chat/completions", headers=key("claims"),
                    json={"model": "cloud-approved", "messages": [{"role": "user", "content": "hello"}]})
    assert r.status_code == 403 and r.json()["error"]["type"] == "DENY_SENSITIVITY"


def test_streaming_has_gateway_event(client):
    with client.stream("POST", "/v1/chat/completions", headers=key("retail"),
                       json={"messages": [{"role": "user", "content": "Summarise complaints"}], "stream": True}) as r:
        events = [line[6:] for line in r.iter_lines() if line.startswith("data: ")]
    assert events[-1] == "[DONE]"
    assert json.loads(events[-2])["gateway"]["decision"].startswith("ALLOW")


def test_fail_closed_when_private_pools_disabled(client):
    sec = token(client, "security")
    for e in ("pool-a", "pool-b", "pool-c"):
        client.post(f"/admin/endpoints/{e}/enabled", headers=sec, json={"enabled": False})
    try:
        r = client.post("/v1/chat/completions", headers=key("retail"),
                        json={"messages": [{"role": "user", "content": "a/c no 123456789012 failed EMI"}]})
        assert r.status_code == 503 and r.json()["error"]["type"] == "DENY_NO_COMPLIANT_ENDPOINT"
        # INTERNAL traffic from a cloud-enabled tenant still falls back to the approved cloud
        r2 = client.post("/v1/chat/completions", headers={**key("itsd"), "X-Sensitivity": "INTERNAL"},
                         json={"messages": [{"role": "user", "content": "VPN steps"}]})
        assert r2.json()["gateway"]["location"] == "cloud"
    finally:
        for e in ("pool-a", "pool-b", "pool-c"):
            client.post(f"/admin/endpoints/{e}/enabled", headers=sec, json={"enabled": True})


def test_quota_denial(client):
    adm = token(client, "admin")
    client.patch("/admin/tenants/wealth", headers=adm, json={"daily_token_budget": 100})
    r = client.post("/v1/chat/completions", headers=key("wealth"),
                    json={"max_tokens": 512, "messages": [{"role": "user", "content": "fund comparison"}]})
    assert r.status_code == 429 and r.json()["error"]["type"] == "DENY_QUOTA"
    client.patch("/admin/tenants/wealth", headers=adm, json={"daily_token_budget": 1_200_000})


def test_four_eyes_policy_flow(client):
    a, b = token(client, "security"), token(client, "security2")
    d = client.post("/admin/policies/drafts", headers=a, json={"cloud_allowed": [True, False, False, False], "note": "t"}).json()
    assert client.post(f"/admin/policies/{d['id']}/dry-run", headers=a).status_code == 200
    client.post(f"/admin/policies/{d['id']}/submit", headers=a)
    assert client.post(f"/admin/policies/{d['id']}/approve", headers=a).status_code == 403  # author cannot approve
    v = client.post(f"/admin/policies/{d['id']}/approve", headers=b).json()
    assert v["status"] == "active" and client.get("/healthz").json()["policy_version"] == v["version"]


def test_role_enforcement(client):
    assert client.post("/admin/tenants", headers=token(client, "finops"),
                       json={"id": "x1", "name": "X"}).status_code == 403


def test_audit_never_stores_restricted_text(client):
    rows = client.get("/admin/requests?level=RESTRICTED&limit=5", headers=token(client, "admin")).json()
    full = client.get(f"/admin/requests/{rows[0]['id']}", headers=token(client, "admin")).json()
    assert full["prompt_stored"].startswith("sha256:")


def test_stats_and_exports(client):
    adm = token(client, "admin")
    assert client.get("/admin/stats", headers=adm).json()["kpis"]["residency_violations_all_time"] == 0
    assert "tenant_id" in client.get("/admin/usage/chargeback.csv", headers=adm).text
    assert "request_id" in client.get("/admin/audit/requests.csv", headers=adm).text
