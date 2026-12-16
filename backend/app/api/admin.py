"""Control plane. Every mutating call writes an AuditEvent."""
from __future__ import annotations

import csv
import io
import re
from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select

from app.api.v1 import run_chat
from app.config import get_settings
from app.core import policy as pol
from app.core import runtime
from app.core.health import registry
from app.core.levels import PROMPT_STORAGE, Level
from app.core.quota import get_quota
from app.db import sessionmaker
from app.models import ApiKey, AuditEvent, BenchmarkRun, Endpoint, PolicyVersion, RequestLog, Setting, Tenant
from app.security import Principal, generate_key, hash_key, require
from app.services import bench

router = APIRouter(prefix="/admin", tags=["control-plane"])
ANY = require()
ADMIN = require("admin")
SEC = require("admin", "security")
FIN = require("admin", "finops")


async def audit(p: Principal, action: str, target: str, detail: dict | None = None):
    async with sessionmaker()() as s:
        s.add(AuditEvent(actor=p.name, role=p.role, action=action, target=target, detail=detail or {}))
        await s.commit()


def ep_dict(e: Endpoint) -> dict:
    h = registry.get(e.id)
    return {**{c: getattr(e, c) for c in ("id", "name", "model_name", "upstream_model", "family", "engine", "base_url",
                                          "location", "region", "quantisation", "hardware", "priority",
                                          "cost_in_per_1k", "cost_out_per_1k", "enabled", "approval_status", "licence")},
            "healthy": e.enabled and registry.is_healthy(e.id), "probe_ok": h.probe_ok,
            "breaker_open": h.breaker_open, "last_error": h.last_error}


def req_dict(r: RequestLog, full: bool = False) -> dict:
    d = {"id": r.id, "ts": r.ts.isoformat(), "tenant_id": r.tenant_id, "source": r.source,
         "declared": Level(r.declared_level).name, "final": Level(r.final_level).name, "detected": r.detected,
         "model_hint": r.model_hint, "decision": r.decision, "endpoint_id": r.endpoint_id, "location": r.location,
         "policy_version": r.policy_version, "input_tokens": r.input_tokens, "output_tokens": r.output_tokens,
         "ttft_ms": r.ttft_ms, "latency_ms": r.latency_ms, "cost_inr": r.cost_inr, "status_code": r.status_code,
         "prompt_storage": PROMPT_STORAGE[Level(r.final_level)]}
    if full:
        d.update(trace=r.trace, prompt_stored=r.prompt_stored)
    return d


# ---------------------------------------------------------------- dashboard
@router.get("/stats")
async def stats(minutes: int = 30, p: Principal = Depends(ANY)):
    since = datetime.now(UTC) - timedelta(minutes=minutes)
    async with sessionmaker()() as s:
        rows = (await s.execute(select(RequestLog).where(RequestLog.ts >= since)
                                .order_by(desc(RequestLog.ts)).limit(20000))).scalars().all()
        tenants = (await s.execute(select(Tenant))).scalars().all()
        eps = (await s.execute(select(Endpoint))).scalars().all()
        all_viol = (await s.execute(select(func.count()).select_from(RequestLog).where(
            RequestLog.final_level >= 2, RequestLog.location == "cloud"))).scalar_one()
    buckets = defaultdict(lambda: {"private": 0, "cloud": 0, "denied": 0, "cost": 0.0})
    for r in rows:
        ts = r.ts if r.ts.tzinfo else r.ts.replace(tzinfo=UTC)
        k = ts.replace(second=0, microsecond=0).isoformat()
        b = buckets[k]
        b["denied" if r.decision.startswith("DENY") else ("cloud" if r.location == "cloud" else "private")] += 1
        b["cost"] += r.cost_inr
    now = datetime.now(UTC).replace(second=0, microsecond=0)
    series = [{"t": (now - timedelta(minutes=i)).strftime("%H:%M"),
               **buckets.get((now - timedelta(minutes=i)).isoformat(), {"private": 0, "cloud": 0, "denied": 0, "cost": 0.0})}
              for i in range(minutes - 1, -1, -1)]
    served = [r for r in rows if r.endpoint_id]
    ttfts = sorted(r.ttft_ms for r in served if r.location == "private")
    used = {t.id: await get_quota().used(t.id) for t in tenants}
    return {
        "window_minutes": minutes,
        "kpis": {"requests": len(rows),
                 "requests_per_min": round(sum(x["private"] + x["cloud"] + x["denied"] for x in series[-5:]) / 5, 1),
                 "private_share": round(sum(1 for r in served if r.location == "private") / len(served) * 100, 1) if served else None,
                 "residency_violations_all_time": all_viol,
                 "ttft_p95_private_ms": ttfts[int(len(ttfts) * .95)] if ttfts else None,
                 "cost_inr": round(sum(r.cost_inr for r in rows), 2),
                 "upgrades": sum(1 for r in rows if r.final_level > r.declared_level)},
        "series": series,
        "decisions": Counter(r.decision for r in rows),
        "sensitivity": {Level(i).name: sum(1 for r in rows if r.final_level == i) for i in range(4)},
        "endpoints": [ep_dict(e) for e in eps],
        "budgets": [{"tenant_id": t.id, "name": t.name, "used": used[t.id], "budget": t.daily_token_budget} for t in tenants],
        "policy_version": runtime.active_policy["version"],
        "chaos": runtime.chaos.__dict__,
    }


@router.get("/requests")
async def list_requests(tenant: str = "", decision: str = "", level: str = "", q: str = "", limit: int = 200,
                        p: Principal = Depends(ANY)):
    stmt = select(RequestLog).order_by(desc(RequestLog.ts)).limit(min(limit, 2000))
    if tenant:
        stmt = stmt.where(RequestLog.tenant_id == tenant)
    if decision:
        stmt = stmt.where(RequestLog.decision.like(decision + "%"))
    if level:
        stmt = stmt.where(RequestLog.final_level == int(Level.parse(level)))
    if q:
        stmt = stmt.where(RequestLog.id.like(f"%{q.upper()}%") | RequestLog.tenant_id.like(f"%{q}%")
                          | RequestLog.decision.like(f"%{q.upper()}%"))
    async with sessionmaker()() as s:
        return [req_dict(r) for r in (await s.execute(stmt)).scalars().all()]


@router.get("/requests/{rid}")
async def get_request(rid: str, p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        r = await s.get(RequestLog, rid)
    if not r:
        raise HTTPException(404, "not found")
    return req_dict(r, full=True)


# ---------------------------------------------------------------- endpoints
class EndpointIn(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9-]{2,40}$")
    name: str
    model_name: str
    upstream_model: str = ""
    family: str = ""
    engine: str = "vllm"
    base_url: str
    api_key_env: str = ""
    location: str = Field("private", pattern="^(private|cloud)$")
    region: str = ""
    quantisation: str = ""
    hardware: str = ""
    priority: int = 10
    cost_in_per_1k: float = 0.0
    cost_out_per_1k: float = 0.0
    licence: str = ""


@router.get("/endpoints")
async def list_endpoints(p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        return [ep_dict(e) for e in (await s.execute(select(Endpoint).order_by(Endpoint.priority))).scalars().all()]


@router.post("/endpoints", status_code=201)
async def create_endpoint(body: EndpointIn, p: Principal = Depends(ADMIN)):
    async with sessionmaker()() as s:
        if await s.get(Endpoint, body.id):
            raise HTTPException(409, "endpoint id exists")
        e = Endpoint(**body.model_dump(), approval_status="pending", enabled=True)
        s.add(e)
        await s.commit()
    await audit(p, "endpoint.create", body.id, body.model_dump())
    return ep_dict(e)


@router.post("/endpoints/{eid}/approve")
async def approve_endpoint(eid: str, p: Principal = Depends(require("security"))):
    async with sessionmaker()() as s:
        e = await s.get(Endpoint, eid) or _404()
        e.approval_status = "approved"
        await s.commit()
    await audit(p, "endpoint.approve", eid)
    return ep_dict(e)


class Toggle(BaseModel):
    enabled: bool


@router.post("/endpoints/{eid}/enabled")
async def set_enabled(eid: str, body: Toggle, p: Principal = Depends(SEC)):
    async with sessionmaker()() as s:
        e = await s.get(Endpoint, eid) or _404()
        e.enabled = body.enabled
        await s.commit()
    await audit(p, "endpoint.enabled" if body.enabled else "endpoint.disabled", eid)
    return ep_dict(e)


def _404():
    raise HTTPException(404, "not found")


# ---------------------------------------------------------------- tenants & keys
class TenantIn(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9-]{2,40}$")
    name: str
    business_unit: str = ""
    cloud_allowed: bool = False
    min_level: str = "INTERNAL"
    daily_token_budget: int = 1_000_000


class TenantPatch(BaseModel):
    cloud_allowed: bool | None = None
    min_level: str | None = None
    daily_token_budget: int | None = None
    status: str | None = None


async def tenant_dict(t: Tenant) -> dict:
    async with sessionmaker()() as s:
        keys = (await s.execute(select(ApiKey).where(ApiKey.tenant_id == t.id))).scalars().all()
    return {"id": t.id, "name": t.name, "business_unit": t.business_unit, "cloud_allowed": t.cloud_allowed,
            "min_level": Level(t.min_level).name, "daily_token_budget": t.daily_token_budget, "status": t.status,
            "used_today": await get_quota().used(t.id),
            "keys": [{"id": k.id, "prefix": k.prefix, "revoked": k.revoked, "created_by": k.created_by,
                      "created_at": k.created_at.isoformat()} for k in keys]}


@router.get("/tenants")
async def list_tenants(p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        ts = (await s.execute(select(Tenant).order_by(Tenant.name))).scalars().all()
    return [await tenant_dict(t) for t in ts]


@router.post("/tenants", status_code=201)
async def create_tenant(body: TenantIn, p: Principal = Depends(ADMIN)):
    async with sessionmaker()() as s:
        if await s.get(Tenant, body.id):
            raise HTTPException(409, "tenant exists")
        t = Tenant(id=body.id, name=body.name, business_unit=body.business_unit, cloud_allowed=body.cloud_allowed,
                   min_level=int(Level.parse(body.min_level)), daily_token_budget=body.daily_token_budget)
        s.add(t)
        await s.commit()
    await audit(p, "tenant.create", body.id, body.model_dump())
    return await tenant_dict(t)


@router.patch("/tenants/{tid}")
async def patch_tenant(tid: str, body: TenantPatch, p: Principal = Depends(require("admin", "finops"))):
    if p.role == "finops" and (body.cloud_allowed is not None or body.min_level or body.status):
        raise HTTPException(403, "FinOps may change budgets only")
    async with sessionmaker()() as s:
        t = await s.get(Tenant, tid) or _404()
        if body.cloud_allowed is not None:
            t.cloud_allowed = body.cloud_allowed
        if body.min_level:
            t.min_level = int(Level.parse(body.min_level))
        if body.daily_token_budget is not None:
            t.daily_token_budget = body.daily_token_budget
        if body.status:
            t.status = body.status
        await s.commit()
    await audit(p, "tenant.update", tid, body.model_dump(exclude_none=True))
    return await tenant_dict(t)


@router.post("/tenants/{tid}/keys", status_code=201)
async def create_key(tid: str, p: Principal = Depends(require("admin", "developer"))):
    raw, prefix = generate_key(tid)
    async with sessionmaker()() as s:
        await s.get(Tenant, tid) or _404()
        s.add(ApiKey(tenant_id=tid, prefix=prefix, key_hash=hash_key(raw), created_by=p.name))
        await s.commit()
    await audit(p, "apikey.create", tid, {"prefix": prefix})
    return {"api_key": raw, "prefix": prefix, "note": "Store this key now; it cannot be shown again."}


@router.post("/keys/{kid}/revoke")
async def revoke_key(kid: int, p: Principal = Depends(require("admin", "security"))):
    async with sessionmaker()() as s:
        k = await s.get(ApiKey, kid) or _404()
        k.revoked = True
        await s.commit()
    await audit(p, "apikey.revoke", str(kid))
    return {"ok": True}


@router.post("/tenants/{tid}/reset-usage")
async def reset_usage(tid: str, p: Principal = Depends(FIN)):
    await get_quota().reset(tid)
    await audit(p, "budget.reset", tid)
    return {"ok": True}


# ---------------------------------------------------------------- policies (four-eyes)
class DraftIn(BaseModel):
    cloud_allowed: list[bool] = Field(min_length=4, max_length=4)
    note: str = ""


def pv_dict(v: PolicyVersion) -> dict:
    return {"id": v.id, "version": v.version, "status": v.status, "cloud_allowed": v.cloud_allowed, "note": v.note,
            "author": v.author, "approver": v.approver, "created_at": v.created_at.isoformat(),
            "activated_at": v.activated_at.isoformat() if v.activated_at else None}


async def load_active_policy():
    async with sessionmaker()() as s:
        v = (await s.execute(select(PolicyVersion).where(PolicyVersion.status == "active")
                             .order_by(desc(PolicyVersion.version)))).scalars().first()
    if v:
        runtime.active_policy.update(version=v.version, cloud_allowed=list(v.cloud_allowed))


@router.get("/policies")
async def get_policies(p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        vs = (await s.execute(select(PolicyVersion).order_by(desc(PolicyVersion.id)))).scalars().all()
    return {"active": runtime.active_policy, "versions": [pv_dict(v) for v in vs],
            "open_draft": next((pv_dict(v) for v in vs if v.status in ("draft", "pending")), None),
            "levels": [lv.name for lv in Level]}


@router.post("/policies/drafts", status_code=201)
async def create_draft(body: DraftIn, p: Principal = Depends(SEC)):
    async with sessionmaker()() as s:
        if (await s.execute(select(PolicyVersion).where(PolicyVersion.status.in_(["draft", "pending"])))).first():
            raise HTTPException(409, "an open draft already exists")
        v = PolicyVersion(cloud_allowed=body.cloud_allowed, note=body.note, author=p.sub, status="draft")
        s.add(v)
        await s.commit()
    await audit(p, "policy.draft", str(v.id), body.model_dump())
    return pv_dict(v)


@router.patch("/policies/{pid}")
async def update_draft(pid: int, body: DraftIn, p: Principal = Depends(SEC)):
    async with sessionmaker()() as s:
        v = await s.get(PolicyVersion, pid) or _404()
        if v.status != "draft":
            raise HTTPException(409, "only drafts can be edited")
        v.cloud_allowed, v.note = body.cloud_allowed, body.note
        await s.commit()
    return pv_dict(v)


@router.post("/policies/{pid}/dry-run")
async def dry_run(pid: int, sample: int = 500, p: Principal = Depends(ANY)):
    """Re-evaluate recent traffic (using its recorded final sensitivity) under active vs draft."""
    async with sessionmaker()() as s:
        v = await s.get(PolicyVersion, pid) or _404()
        rows = (await s.execute(select(RequestLog).order_by(desc(RequestLog.ts)).limit(sample))).scalars().all()
        tenants = {t.id: t for t in (await s.execute(select(Tenant))).scalars().all()}
        eps = (await s.execute(select(Endpoint).where(Endpoint.enabled.is_(True)))).scalars().all()
    views = [pol.EndpointView(e.id, e.model_name, e.location, e.priority, True) for e in eps]
    changes = Counter()
    for r in rows:
        t = tenants.get(r.tenant_id)
        if not t:
            continue
        hint = None if r.model_hint in ("", "auto") else r.model_hint

        def d(matrix, t=t, r=r, hint=hint):
            x = pol.evaluate(pol.PolicyInput(t.id, t.cloud_allowed, Level(r.final_level), hint, matrix, views))
            if not x.allowed:
                return x.result
            first = next(e for e in eps if e.id == x.chain[0])
            return "ALLOW_CLOUD" if first.location == "cloud" else "ALLOW_PRIVATE"
        a, b = d(runtime.active_policy["cloud_allowed"]), d(v.cloud_allowed)
        if a != b:
            changes[f"{a} -> {b}"] += 1
    return {"sampled": len(rows), "changed": sum(changes.values()), "changes": changes,
            "warning": "Draft allows cloud for CONFIDENTIAL/RESTRICTED data" if any(v.cloud_allowed[2:]) else None}


@router.post("/policies/{pid}/submit")
async def submit(pid: int, p: Principal = Depends(SEC)):
    async with sessionmaker()() as s:
        v = await s.get(PolicyVersion, pid) or _404()
        if v.status != "draft":
            raise HTTPException(409, "not a draft")
        v.status = "pending"
        await s.commit()
    await audit(p, "policy.submit", str(pid))
    return pv_dict(v)


@router.post("/policies/{pid}/approve")
async def approve(pid: int, p: Principal = Depends(require("security"))):
    async with sessionmaker()() as s:
        v = await s.get(PolicyVersion, pid) or _404()
        if v.status != "pending":
            raise HTTPException(409, "not pending approval")
        if v.author == p.sub:
            raise HTTPException(403, "four-eyes rule: the author cannot approve their own change")
        cur = (await s.execute(select(func.max(PolicyVersion.version)))).scalar_one() or 0
        for old in (await s.execute(select(PolicyVersion).where(PolicyVersion.status == "active"))).scalars():
            old.status = "superseded"
        v.status, v.version, v.approver = "active", cur + 1, p.sub
        v.activated_at = datetime.now(UTC)
        await s.commit()
    await load_active_policy()
    await audit(p, "policy.approve", f"v{v.version}", {"cloud_allowed": v.cloud_allowed})
    return pv_dict(v)


@router.post("/policies/{pid}/reject")
async def reject(pid: int, p: Principal = Depends(require("security"))):
    async with sessionmaker()() as s:
        v = await s.get(PolicyVersion, pid) or _404()
        v.status = "rejected"
        await s.commit()
    await audit(p, "policy.reject", str(pid))
    return pv_dict(v)


class RollbackIn(BaseModel):
    to_version: int


@router.post("/policies/rollback")
async def rollback(body: RollbackIn, p: Principal = Depends(SEC)):
    """Emergency rollback creates a NEW active version with an earlier configuration."""
    async with sessionmaker()() as s:
        src = (await s.execute(select(PolicyVersion).where(PolicyVersion.version == body.to_version))).scalars().first() or _404()
        cur = (await s.execute(select(func.max(PolicyVersion.version)))).scalar_one() or 0
        for old in (await s.execute(select(PolicyVersion).where(PolicyVersion.status == "active"))).scalars():
            old.status = "superseded"
        v = PolicyVersion(version=cur + 1, status="active", cloud_allowed=src.cloud_allowed, author=p.sub,
                          approver="emergency-rollback", note=f"Rollback to v{body.to_version}",
                          activated_at=datetime.now(UTC))
        s.add(v)
        await s.commit()
    await load_active_policy()
    await audit(p, "policy.rollback", f"v{v.version}", {"to": body.to_version})
    return pv_dict(v)


@router.get("/policies/{pid}/rego-data")
async def rego_data(pid: int, p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        v = await s.get(PolicyVersion, pid) or _404()
    return {"cloud_allowed_levels": [Level(i).name for i, ok in enumerate(v.cloud_allowed) if ok]}


# ---------------------------------------------------------------- playground
class PlaygroundIn(BaseModel):
    tenant_id: str
    sensitivity: str = "INTERNAL"
    model: str = "auto"
    messages: list[dict]
    max_tokens: int = 512
    stream: bool = True


@router.post("/playground/chat")
async def playground(body: PlaygroundIn, p: Principal = Depends(require("admin", "security", "developer"))):
    async with sessionmaker()() as s:
        t = await s.get(Tenant, body.tenant_id) or _404()
    return await run_chat(t, body.model_dump(), body.sensitivity, source="playground")


# ---------------------------------------------------------------- FinOps
@router.get("/usage/summary")
async def usage_summary(days: int = 1, p: Principal = Depends(FIN)):
    since = datetime.now(UTC) - timedelta(days=days)
    async with sessionmaker()() as s:
        rows = (await s.execute(select(RequestLog.tenant_id, RequestLog.location, func.count(),
                                       func.sum(RequestLog.input_tokens + RequestLog.output_tokens),
                                       func.sum(RequestLog.cost_inr))
                                .where(RequestLog.ts >= since).group_by(RequestLog.tenant_id, RequestLog.location))).all()
        tenants = {t.id: t for t in (await s.execute(select(Tenant))).scalars().all()}
    out = defaultdict(lambda: {"requests": 0, "tokens": 0, "cost_inr": 0.0, "private_tokens": 0, "cloud_tokens": 0, "denied": 0})
    for tid, loc, n, tok, cost in rows:
        o = out[tid]
        o["requests"] += n
        if loc is None:
            o["denied"] += n
            continue
        o["tokens"] += tok or 0
        o["cost_inr"] += cost or 0.0
        o[f"{loc}_tokens"] += tok or 0
    return [{"tenant_id": k, "name": tenants[k].name if k in tenants else k,
             "business_unit": tenants[k].business_unit if k in tenants else "", **v, "cost_inr": round(v["cost_inr"], 2)}
            for k, v in out.items()]


def _csv(rows: list[list]) -> str:
    buf = io.StringIO()
    csv.writer(buf).writerows(rows)
    return buf.getvalue()


@router.get("/usage/chargeback.csv", response_class=PlainTextResponse)
async def chargeback(days: int = 30, p: Principal = Depends(FIN)):
    data = await usage_summary(days, p)
    rows = [["tenant_id", "tenant", "business_unit", "requests", "tokens", "private_tokens", "cloud_tokens", "denied", "cost_inr"]]
    rows += [[d["tenant_id"], d["name"], d["business_unit"], d["requests"], d["tokens"], d["private_tokens"],
              d["cloud_tokens"], d["denied"], d["cost_inr"]] for d in data]
    return PlainTextResponse(_csv(rows), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=sovera-chargeback.csv"})


# ---------------------------------------------------------------- audit & compliance
@router.get("/audit/requests.csv")
async def export_requests(limit: int = 50000, p: Principal = Depends(require("admin", "security", "finops"))):
    async def gen():
        yield _csv([["ts", "request_id", "tenant", "source", "declared", "final", "entities", "decision", "endpoint",
                     "location", "policy_version", "input_tokens", "output_tokens", "ttft_ms", "cost_inr", "prompt_storage"]])
        async with sessionmaker()() as s:
            res = await s.stream(select(RequestLog).order_by(desc(RequestLog.ts)).limit(limit))
            async for r in res.scalars():
                yield _csv([[r.ts.isoformat(), r.id, r.tenant_id, r.source, Level(r.declared_level).name,
                             Level(r.final_level).name, "|".join(r.detected), r.decision, r.endpoint_id or "",
                             r.location or "", r.policy_version, r.input_tokens, r.output_tokens, r.ttft_ms,
                             r.cost_inr, PROMPT_STORAGE[Level(r.final_level)]]])
    return StreamingResponse(gen(), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=sovera-audit.csv"})


@router.get("/audit/events")
async def audit_events(limit: int = 200, p: Principal = Depends(require("admin", "security"))):
    async with sessionmaker()() as s:
        ev = (await s.execute(select(AuditEvent).order_by(desc(AuditEvent.id)).limit(limit))).scalars().all()
    return [{"id": e.id, "ts": e.ts.isoformat(), "actor": e.actor, "role": e.role, "action": e.action,
             "target": e.target, "detail": e.detail} for e in ev]


@router.get("/audit/evidence", response_class=PlainTextResponse)
async def evidence(p: Principal = Depends(require("admin", "security"))):
    async with sessionmaker()() as s:
        total = (await s.execute(select(func.count()).select_from(RequestLog))).scalar_one()
        by_dec = dict((await s.execute(select(RequestLog.decision, func.count()).group_by(RequestLog.decision))).all())
        viol = (await s.execute(select(func.count()).select_from(RequestLog).where(
            RequestLog.final_level >= 2, RequestLog.location == "cloud"))).scalar_one()
        priv_sens = (await s.execute(select(func.count()).select_from(RequestLog).where(
            RequestLog.final_level >= 2, RequestLog.location == "private"))).scalar_one()
        upgrades = (await s.execute(select(func.count()).select_from(RequestLog).where(
            RequestLog.final_level > RequestLog.declared_level))).scalar_one()
        vs = (await s.execute(select(PolicyVersion).where(PolicyVersion.version > 0).order_by(desc(PolicyVersion.version)))).scalars().all()
    lines = [
        "# SOVERA compliance evidence pack", f"Generated: {datetime.now(UTC).isoformat()}",
        f"Generated by: {p.name} ({p.role})", f"Active policy: v{runtime.active_policy['version']} "
        f"cloud allowed for {[Level(i).name for i, ok in enumerate(runtime.active_policy['cloud_allowed']) if ok]}", "",
        "## 1. Data residency", f"- Requests audited: {total}",
        f"- CONFIDENTIAL/RESTRICTED requests served by cloud endpoints: {viol}",
        f"- CONFIDENTIAL/RESTRICTED requests served privately: {priv_sens}", "",
        "## 2. Classification", f"- Requests whose sensitivity was raised by detection or tenant floor: {upgrades}", "",
        "## 3. Decisions", *[f"- {k}: {v}" for k, v in sorted(by_dec.items())], "",
        "## 4. Policy change history (four-eyes)",
        *[f"- v{v.version} [{v.status}] author={v.author} approver={v.approver} at={v.activated_at} note={v.note}" for v in vs],
        "", "Control mappings (DPDP, RBI, IRDAI, ISO 27001) are indicative and must be confirmed by compliance."]
    await audit(p, "evidence.export", "evidence-pack")
    return PlainTextResponse("\n".join(lines), headers={"Content-Disposition": "attachment; filename=sovera-evidence.md"})


# ---------------------------------------------------------------- benchmarks
class BenchIn(BaseModel):
    endpoint_ids: list[str]
    concurrency: int = Field(8, ge=1, le=256)
    requests: int = Field(40, ge=1, le=5000)
    prompt_words: int = Field(200, ge=1, le=8000)
    max_tokens: int = Field(256, ge=1, le=4096)


@router.post("/benchmarks", status_code=202)
async def create_bench(body: BenchIn, bg: BackgroundTasks, p: Principal = Depends(ADMIN)):
    run = await bench.create(body.model_dump(), p.name)
    bg.add_task(bench.execute, run.id)
    await audit(p, "benchmark.start", run.id, body.model_dump())
    return {"id": run.id, "status": run.status, "config_hash": run.config_hash}


@router.get("/benchmarks")
async def list_bench(p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        rs = (await s.execute(select(BenchmarkRun).order_by(desc(BenchmarkRun.ts)).limit(50))).scalars().all()
    return [{"id": r.id, "ts": r.ts.isoformat(), "status": r.status, "config": r.config, "config_hash": r.config_hash,
             "results": r.results, "created_by": r.created_by, "error": r.error} for r in rs]


# ---------------------------------------------------------------- settings & chaos
class Retention(BaseModel):
    days: list[int] = Field(min_length=4, max_length=4)


@router.get("/settings/retention")
async def get_retention(p: Principal = Depends(ANY)):
    async with sessionmaker()() as s:
        v = await s.get(Setting, "retention")
    return {"days": v.value["days"] if v else [90, 90, 180, 2555], "levels": [lv.name for lv in Level]}


@router.put("/settings/retention")
async def put_retention(body: Retention, p: Principal = Depends(SEC)):
    async with sessionmaker()() as s:
        v = await s.get(Setting, "retention")
        if v:
            v.value = {"days": body.days}
        else:
            s.add(Setting(key="retention", value={"days": body.days}))
        await s.commit()
    await audit(p, "settings.retention", "retention", body.model_dump())
    return body


class ChaosIn(BaseModel):
    classifier_down: bool = False
    opa_down: bool = False


@router.get("/chaos")
async def get_chaos(p: Principal = Depends(ANY)):
    return {"enabled": get_settings().chaos_enabled, **runtime.chaos.__dict__}


@router.put("/chaos")
async def put_chaos(body: ChaosIn, p: Principal = Depends(SEC)):
    if not get_settings().chaos_enabled:
        raise HTTPException(403, "failure injection disabled in this environment")
    runtime.chaos.classifier_down, runtime.chaos.opa_down = body.classifier_down, body.opa_down
    await audit(p, "chaos.set", "runtime", body.model_dump())
    return runtime.chaos.__dict__


@router.get("/health/endpoints")
async def health_snapshot(p: Principal = Depends(ANY)):
    return registry.snapshot()


_SLUG = re.compile(r"[^a-z0-9-]")
