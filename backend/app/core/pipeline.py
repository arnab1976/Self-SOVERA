"""The data-plane pipeline: authenticate -> validate -> classify -> policy -> quota ->
route -> stream & meter -> audit.  Every step is recorded in a trace that is stored with the
audit record and returned to the caller in the final `gateway` SSE event."""
from __future__ import annotations

import json
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

from sqlalchemy import select

from app.config import get_settings
from app.core import metrics, runtime
from app.core import policy as pol
from app.core.classifier import get_detector, messages_text, stored_prompt
from app.core.health import registry
from app.core.levels import Level
from app.core.providers import UpstreamError, estimate_tokens, provider_for
from app.core.quota import get_quota
from app.db import sessionmaker
from app.models import Endpoint, RequestLog, Tenant


@dataclass
class ChatRequest:
    tenant: Tenant
    declared: Level
    model: str
    messages: list[dict]
    max_tokens: int = 512
    stream: bool = True
    temperature: float | None = None
    source: str = "api"
    extra: dict = field(default_factory=dict)


@dataclass
class Outcome:
    request_id: str
    decision: str = ""
    status: int = 200
    final: Level = Level.INTERNAL
    detected: list[str] = field(default_factory=list)
    endpoint: Endpoint | None = None
    policy_version: int = 0
    reason: str = ""
    trace: list[dict] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    ttft_ms: int = 0
    latency_ms: int = 0
    cost_inr: float = 0.0
    reserved: int = 0

    def step(self, name: str, status: str, detail: str = ""):
        self.trace.append({"step": name, "status": status, "detail": detail})

    def gateway_obj(self) -> dict:
        return {"request_id": self.request_id, "decision": self.decision,
                "final_sensitivity": self.final.name, "detected": self.detected,
                "endpoint": self.endpoint.name if self.endpoint else None,
                "model_id": self.endpoint.model_name if self.endpoint else None,
                "location": self.endpoint.location if self.endpoint else None,
                "policy_version": self.policy_version, "input_tokens": self.input_tokens,
                "output_tokens": self.output_tokens, "ttft_ms": self.ttft_ms,
                "latency_ms": self.latency_ms, "estimated_cost_inr": round(self.cost_inr, 4),
                "reason": self.reason, "trace": self.trace}


def new_request_id() -> str:
    return "req_" + uuid.uuid4().hex[:12].upper()


async def _load_endpoints() -> list[Endpoint]:
    async with sessionmaker()() as s:
        rows = (await s.execute(select(Endpoint).where(Endpoint.enabled.is_(True),
                                                       Endpoint.approval_status == "approved"))).scalars().all()
        return list(rows)


async def prepare(req: ChatRequest) -> tuple[Outcome, list[Endpoint]]:
    """Run every step up to (not including) dispatch. Returns outcome + ordered endpoint chain."""
    s = get_settings()
    t0 = time.perf_counter()
    out = Outcome(request_id=new_request_id(), policy_version=runtime.active_policy["version"])
    out.step("authenticate", "ok", f"tenant {req.tenant.id}")

    # --- validate -----------------------------------------------------------
    text = messages_text(req.messages)
    if not req.messages or not text.strip() or req.max_tokens < 1 or req.max_tokens > 32768:
        out.decision, out.status, out.reason = pol.DENY_VALIDATION, 400, "messages empty or max_tokens out of range"
        out.final = max(req.declared, Level(req.tenant.min_level))
        out.step("validate", "fail", out.reason)
        return out, []
    out.step("validate", "ok", f"max_tokens {req.max_tokens}")

    # --- classify (fail closed) ----------------------------------------------
    floor = Level(req.tenant.min_level)
    try:
        if runtime.chaos.classifier_down:
            raise RuntimeError("classifier unavailable (failure injection)")
        c = get_detector().detect(text)
        out.detected = c.entities
        detected = c.detected_level if c.detected_level is not None else Level.PUBLIC
        out.final = Level(max(req.declared, detected, floor))
        upgraded = out.final > req.declared
        out.step("classify", "warn" if upgraded else "ok",
                 (", ".join(c.entities) or "no PII") + f" -> {out.final.name}")
        if upgraded:
            metrics.UPGRADES.labels(req.tenant.id).inc()
    except Exception as exc:
        out.final = Level.RESTRICTED
        out.step("classify", "warn", f"{exc} -> RESTRICTED (fail closed)")

    # --- policy (fail closed) -------------------------------------------------
    eps = await _load_endpoints()
    views = [pol.EndpointView(e.id, e.model_name, e.location, e.priority, registry.is_healthy(e.id)) for e in eps]
    engine = pol.get_engine(s.policy_engine, s.opa_url, s.opa_timeout_s)
    inp = pol.PolicyInput(req.tenant.id, req.tenant.cloud_allowed, out.final,
                          req.model if req.model and req.model != "auto" else None,
                          runtime.active_policy["cloud_allowed"], views)
    if runtime.chaos.opa_down:
        d = pol.PolicyDecision(pol.DENY_POLICY_ERROR, reason="policy engine unavailable (failure injection)")
    else:
        d = await engine.decide(inp)
    if not d.allowed:
        out.decision, out.reason = d.result, d.reason
        out.status = pol.DENY_STATUS.get(d.result, 403)
        out.step("policy", "fail", f"v{out.policy_version}: {d.result} {d.reason}".strip())
        return out, []
    by_id = {e.id: e for e in eps}
    chain = [by_id[i] for i in d.chain if i in by_id]
    # defence in depth: never let a cloud endpoint into a private-only chain
    if not runtime.active_policy["cloud_allowed"][int(out.final)] or not req.tenant.cloud_allowed:
        chain = [e for e in chain if e.location == "private"]
    out.step("policy", "ok", f"v{out.policy_version}: chain " + " -> ".join(e.name for e in chain))

    # --- quota ----------------------------------------------------------------
    ok, used = await get_quota().reserve(req.tenant.id, req.tenant.daily_token_budget, req.max_tokens)
    if not ok:
        out.decision, out.status = pol.DENY_QUOTA, 429
        out.reason = f"daily budget {req.tenant.daily_token_budget} tokens; used {used}"
        out.step("budget", "fail", out.reason)
        return out, []
    out.reserved = req.max_tokens
    out.step("budget", "ok", f"reserved {req.max_tokens} (used {used})")
    metrics.OVERHEAD.observe(time.perf_counter() - t0)
    return out, chain


async def execute(req: ChatRequest, out: Outcome, chain: list[Endpoint]) -> AsyncIterator[dict]:
    """Dispatch over the chain (failover only before the first token), yield OpenAI chunks,
    then meter, reconcile and audit. Always ends by finalising the outcome."""
    t_start = time.perf_counter()
    body = {"messages": req.messages, "max_tokens": req.max_tokens}
    if req.temperature is not None:
        body["temperature"] = req.temperature
    text_out = []
    try:
        for ep in chain:
            if not registry.is_healthy(ep.id):
                out.step("route", "warn", f"{ep.name} unhealthy - skipped")
                continue
            first = True
            try:
                async for chunk in provider_for(ep).stream(ep, body):
                    if first:
                        out.ttft_ms = int((time.perf_counter() - t_start) * 1000)
                        out.endpoint = ep
                        primary = ep.id == chain[0].id
                        out.decision = (pol.ALLOW_CLOUD if primary else pol.FALLBACK_CLOUD) if ep.location == "cloud" \
                            else (pol.ALLOW_PRIVATE if primary else pol.FALLBACK_PRIVATE)
                        out.step("route", "ok" if primary else "warn", f"{ep.name} ({ep.location})")
                        metrics.TTFT.labels(ep.name).observe(out.ttft_ms / 1000)
                        first = False
                    for ch in chunk.get("choices", []):
                        text_out.append((ch.get("delta") or {}).get("content") or "")
                    if chunk.get("usage"):
                        out.input_tokens = int(chunk["usage"].get("prompt_tokens") or 0)
                        out.output_tokens = int(chunk["usage"].get("completion_tokens") or 0)
                    if chunk.get("choices"):
                        yield chunk
                registry.record_success(ep.id)
                break
            except UpstreamError as exc:
                registry.record_failure(ep.id, str(exc))
                metrics.UPSTREAM_ERRORS.labels(ep.name).inc()
                if not first:  # failed mid-stream: cannot fail over transparently
                    out.step("stream", "fail", f"{ep.name} failed mid-stream")
                    out.reason = "upstream failed mid-stream"
                    break
                out.step("route", "warn", f"{ep.name} failed ({exc}) - trying next")
        if out.endpoint is None:
            out.decision, out.status = pol.DENY_NO_COMPLIANT_ENDPOINT, 503
            out.reason = "no healthy compliant endpoint - request not sent outside policy"
            out.step("route", "fail", out.reason)
        else:
            if not out.input_tokens:
                out.input_tokens = estimate_tokens(messages_text(req.messages))
            if not out.output_tokens:
                out.output_tokens = estimate_tokens("".join(text_out))
            out.step("stream", "ok", f"{out.input_tokens} in / {out.output_tokens} out, TTFT {out.ttft_ms} ms")
    finally:
        out.latency_ms = int((time.perf_counter() - t_start) * 1000)
        await finalise(req, out)


async def finalise(req: ChatRequest, out: Outcome) -> None:
    used = out.input_tokens + out.output_tokens
    if out.reserved:
        await get_quota().release(req.tenant.id, out.reserved - used if out.endpoint else out.reserved)
        if out.endpoint and used > out.reserved:
            await get_quota().reserve(req.tenant.id, 10**12, used - out.reserved)
    if out.endpoint:
        e = out.endpoint
        out.cost_inr = out.input_tokens / 1000 * e.cost_in_per_1k + out.output_tokens / 1000 * e.cost_out_per_1k
        metrics.TOKENS.labels(req.tenant.id, e.name, "in").inc(out.input_tokens)
        metrics.TOKENS.labels(req.tenant.id, e.name, "out").inc(out.output_tokens)
        metrics.COST.labels(req.tenant.id, e.name).inc(out.cost_inr)
    metrics.REQUESTS.labels(req.tenant.id, out.decision, out.final.name).inc()
    out.step("audit", "ok", f"policy v{out.policy_version}")
    async with sessionmaker()() as s:
        s.add(RequestLog(
            id=out.request_id, tenant_id=req.tenant.id, source=req.source,
            declared_level=int(req.declared), final_level=int(out.final), detected=out.detected,
            model_hint=req.model or "auto", decision=out.decision,
            endpoint_id=out.endpoint.id if out.endpoint else None,
            location=out.endpoint.location if out.endpoint else None,
            policy_version=out.policy_version, input_tokens=out.input_tokens,
            output_tokens=out.output_tokens, ttft_ms=out.ttft_ms, latency_ms=out.latency_ms,
            cost_inr=round(out.cost_inr, 6), status_code=out.status,
            prompt_stored=stored_prompt(messages_text(req.messages), out.final), trace=out.trace))
        await s.commit()


def sse(obj: dict | str) -> str:
    return f"data: {obj if isinstance(obj, str) else json.dumps(obj)}\n\n"


def error_body(out: Outcome) -> dict:
    return {"error": {"type": out.decision, "message": out.reason, "request_id": out.request_id,
                      "policy_version": out.policy_version}, "gateway": out.gateway_obj()}


async def stream_response(req: ChatRequest, out: Outcome, chain: list[Endpoint]) -> AsyncIterator[str]:
    async for chunk in execute(req, out, chain):
        yield sse(chunk)
    if out.endpoint is None:
        yield sse(error_body(out))
    else:
        yield sse({"gateway": out.gateway_obj()})
    yield sse("[DONE]")


async def complete(req: ChatRequest, out: Outcome, chain: list[Endpoint]) -> dict:
    parts = []
    async for chunk in execute(req, out, chain):
        for ch in chunk.get("choices", []):
            parts.append((ch.get("delta") or {}).get("content") or "")
    if out.endpoint is None:
        return error_body(out)
    return {"id": out.request_id, "object": "chat.completion", "model": out.endpoint.model_name,
            "choices": [{"index": 0, "message": {"role": "assistant", "content": "".join(parts)},
                         "finish_reason": "stop"}],
            "usage": {"prompt_tokens": out.input_tokens, "completion_tokens": out.output_tokens,
                      "total_tokens": out.input_tokens + out.output_tokens},
            "gateway": out.gateway_obj()}
