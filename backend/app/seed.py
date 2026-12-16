"""Seed a demo workspace (Bank of Example). Idempotent.

Dev API keys are deterministic so scripts/traffic_gen.py can use them:
  sk-sov-dev-<tenant_id>
Never run with seed_demo_data=true in production.
"""
import os

from sqlalchemy import select

from app.db import sessionmaker
from app.models import ApiKey, Endpoint, PolicyVersion, Tenant
from app.security import hash_key

TENANTS = [
    ("retail", "Retail Banking Assistant", "Retail Banking", False, 2, 2_400_000),
    ("claims", "Claims Intelligence", "General Insurance", False, 3, 1_600_000),
    ("wealth", "Wealth RM Copilot", "Wealth Management", False, 2, 1_200_000),
    ("mktg", "Marketing Studio", "Marketing", True, 0, 2_000_000),
    ("itsd", "IT Service Desk", "Technology", True, 1, 1_400_000),
]

# When SOVERA_UPSTREAM=mockllm (docker compose) endpoints point at the mock-llm container,
# which speaks the vLLM/OpenAI protocol. Otherwise they use the in-process mock.
def _url(path: str) -> str:
    up = os.getenv("SOVERA_UPSTREAM", "inprocess")
    base = os.getenv("SOVERA_MOCKLLM_URL", "http://mock-llm:9000")
    return f"{base}/{path}/v1" if up == "mockllm" else "mock://local"


def endpoints():
    return [
        dict(id="pool-a", name="sov-pool-a", model_name="qwen2.5-7b-instruct", upstream_model="Qwen/Qwen2.5-7B-Instruct-AWQ",
             family="qwen", engine="vllm" if _url("a").startswith("http") else "mock", base_url=_url("a"), location="private",
             region="DC-Mumbai", quantisation="AWQ INT4", hardware="2x L4 24GB", priority=1,
             cost_in_per_1k=0.05, cost_out_per_1k=0.10, licence="Apache-2.0"),
        dict(id="pool-b", name="sov-pool-b", model_name="llama-3.1-8b-instruct", upstream_model="meta-llama/Llama-3.1-8B-Instruct",
             family="llama", engine="sglang" if _url("b").startswith("http") else "mock", base_url=_url("b"), location="private",
             region="DC-Mumbai", quantisation="FP16", hardware="1x L40S 48GB", priority=2,
             cost_in_per_1k=0.07, cost_out_per_1k=0.14, licence="Llama 3.1 Community"),
        dict(id="pool-c", name="sov-pool-c", model_name="gemma-2-9b-it", upstream_model="google/gemma-2-9b-it",
             family="gemma", engine="vllm" if _url("c").startswith("http") else "mock", base_url=_url("c"), location="private",
             region="DC-Hyderabad", quantisation="FP8", hardware="1x L40S 48GB", priority=3,
             cost_in_per_1k=0.07, cost_out_per_1k=0.15, licence="Gemma terms"),
        dict(id="cloud-1", name="cloud-approved-1", model_name="cloud-approved", upstream_model="provider-model",
             family="cloud", engine="openai" if _url("cloud").startswith("http") else "mock", base_url=_url("cloud"),
             api_key_env="SOVERA_CLOUD_API_KEY", location="cloud", region="India region", quantisation="-",
             hardware="-", priority=9, cost_in_per_1k=0.35, cost_out_per_1k=1.00, licence="Provider terms"),
    ]


async def seed() -> None:
    async with sessionmaker()() as s:
        if (await s.execute(select(Tenant))).first():
            return
        for tid, name, bu, cloud, floor, budget in TENANTS:
            s.add(Tenant(id=tid, name=name, business_unit=bu, cloud_allowed=cloud, min_level=floor,
                         daily_token_budget=budget))
            raw = f"sk-sov-dev-{tid}"
            s.add(ApiKey(tenant_id=tid, prefix=f"sk-sov-dev-{tid}", key_hash=hash_key(raw), created_by="seed"))
        for e in endpoints():
            s.add(Endpoint(**e))
        s.add(PolicyVersion(version=1, status="superseded", cloud_allowed=[True, True, True, False],
                            note="Initial policy", author="seed", approver="seed"))
        s.add(PolicyVersion(version=2, status="active", cloud_allowed=[True, True, False, False],
                            note="Restrict CONFIDENTIAL to private pools", author="rahul.sec", approver="anita.sec"))
        await s.commit()
