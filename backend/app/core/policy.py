"""Routing policy.

Two interchangeable engines with identical semantics:
* LocalPolicyEngine - pure Python, used in dev/tests and as the reference implementation.
* OpaPolicyEngine   - evaluates policies/sovera/routing.rego in Open Policy Agent.

Both FAIL CLOSED: any error becomes DENY_POLICY_ERROR.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import httpx

from app.core.levels import Level

ALLOW_PRIVATE = "ALLOW_PRIVATE"
FALLBACK_PRIVATE = "FALLBACK_PRIVATE"
ALLOW_CLOUD = "ALLOW_CLOUD"
FALLBACK_CLOUD = "FALLBACK_CLOUD"
DENY_SENSITIVITY = "DENY_SENSITIVITY"
DENY_QUOTA = "DENY_QUOTA"
DENY_NO_COMPLIANT_ENDPOINT = "DENY_NO_COMPLIANT_ENDPOINT"
DENY_POLICY_ERROR = "DENY_POLICY_ERROR"
DENY_VALIDATION = "DENY_VALIDATION"

DENY_STATUS = {
    DENY_SENSITIVITY: 403,
    DENY_QUOTA: 429,
    DENY_NO_COMPLIANT_ENDPOINT: 503,
    DENY_POLICY_ERROR: 503,
    DENY_VALIDATION: 400,
}


@dataclass
class EndpointView:
    id: str
    model_name: str
    location: str
    priority: int
    healthy: bool


@dataclass
class PolicyInput:
    tenant_id: str
    tenant_cloud_allowed: bool
    level: Level
    model_hint: str | None
    cloud_allowed_by_level: list[bool]          # active policy matrix
    endpoints: list[EndpointView]


@dataclass
class PolicyDecision:
    result: str                                  # ALLOW or a DENY_* code
    chain: list[str] = field(default_factory=list)
    reason: str = ""

    @property
    def allowed(self) -> bool:
        return self.result == "ALLOW"


def evaluate(inp: PolicyInput) -> PolicyDecision:
    """Reference semantics (mirrored by routing.rego)."""
    cloud_ok = bool(inp.cloud_allowed_by_level[int(inp.level)]) and inp.tenant_cloud_allowed

    hinted = [e for e in inp.endpoints if inp.model_hint and e.model_name == inp.model_hint]
    if inp.model_hint and inp.model_hint != "auto" and not hinted:
        return PolicyDecision(DENY_VALIDATION, reason=f"unknown model '{inp.model_hint}'")
    if hinted and all(e.location == "cloud" for e in hinted) and not cloud_ok:
        why = "tenant is not permitted to use cloud models" if not inp.tenant_cloud_allowed else \
              f"cloud models are not permitted for {inp.level.name} data"
        return PolicyDecision(DENY_SENSITIVITY, reason=why)

    allowed = [e for e in inp.endpoints if e.location == "private" or (e.location == "cloud" and cloud_ok)]
    # hinted model first, then private before cloud, then priority
    allowed.sort(key=lambda e: (0 if e.model_name == inp.model_hint else 1,
                                0 if e.location == "private" else 1, e.priority))
    chain = [e.id for e in allowed]
    if not chain:
        return PolicyDecision(DENY_NO_COMPLIANT_ENDPOINT, reason="no endpoint satisfies policy")
    return PolicyDecision("ALLOW", chain=chain)


class LocalPolicyEngine:
    name = "local"

    async def decide(self, inp: PolicyInput) -> PolicyDecision:
        try:
            return evaluate(inp)
        except Exception as exc:  # fail closed
            return PolicyDecision(DENY_POLICY_ERROR, reason=f"policy error: {exc}")


class OpaPolicyEngine:
    name = "opa"

    def __init__(self, url: str, timeout: float = 0.5):
        self.url = url.rstrip("/") + "/v1/data/sovera/routing/decision"
        self.timeout = timeout

    async def decide(self, inp: PolicyInput) -> PolicyDecision:
        payload = {"input": {
            "tenant": {"id": inp.tenant_id, "cloud_allowed": inp.tenant_cloud_allowed},
            "sensitivity": inp.level.name,
            "model_hint": inp.model_hint or "auto",
            "cloud_allowed_levels": [Level(i).name for i, ok in enumerate(inp.cloud_allowed_by_level) if ok],
            "endpoints": [e.__dict__ for e in inp.endpoints],
        }}
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as c:
                r = await c.post(self.url, json=payload)
                r.raise_for_status()
                res = r.json().get("result")
            if not res:
                return PolicyDecision(DENY_POLICY_ERROR, reason="OPA returned no decision")
            return PolicyDecision(res.get("result", DENY_POLICY_ERROR), chain=res.get("chain", []),
                                  reason=res.get("reason", ""))
        except Exception as exc:
            return PolicyDecision(DENY_POLICY_ERROR, reason=f"OPA unavailable: {exc.__class__.__name__}")


def get_engine(name: str, opa_url: str, timeout: float):
    return OpaPolicyEngine(opa_url, timeout) if name == "opa" else LocalPolicyEngine()
