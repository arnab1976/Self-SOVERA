"""Data plane - OpenAI-compatible."""
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import select

from app.core import pipeline, runtime
from app.core.health import registry
from app.core.levels import Level
from app.db import sessionmaker
from app.models import Endpoint, Tenant
from app.security import tenant_from_key

router = APIRouter(prefix="/v1", tags=["data-plane"])


async def run_chat(tenant: Tenant, body: dict, sensitivity: str | None, source: str = "api"):
    try:
        declared = Level.parse(sensitivity or body.get("sensitivity"), Level.INTERNAL)
    except ValueError as exc:
        raise HTTPException(400, {"error": {"type": "DENY_VALIDATION", "message": str(exc)}}) from exc
    req = pipeline.ChatRequest(
        tenant=tenant, declared=declared, model=body.get("model") or "auto",
        messages=body.get("messages") or [], max_tokens=int(body.get("max_tokens") or 512),
        stream=bool(body.get("stream", False)), temperature=body.get("temperature"), source=source)
    out, chain = await pipeline.prepare(req)
    if out.decision:  # denied before dispatch
        await pipeline.finalise(req, out)
        return JSONResponse(pipeline.error_body(out), status_code=out.status,
                            headers={"X-Request-Id": out.request_id, "X-Sovera-Decision": out.decision})
    headers = {"X-Request-Id": out.request_id, "Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    if req.stream:
        return StreamingResponse(pipeline.stream_response(req, out, chain), media_type="text/event-stream",
                                 headers=headers)
    result = await pipeline.complete(req, out, chain)
    return JSONResponse(result, status_code=out.status, headers={**headers, "X-Sovera-Decision": out.decision})


@router.post("/chat/completions")
async def chat_completions(request: Request, tenant: Tenant = Depends(tenant_from_key),
                           x_sensitivity: str | None = Header(default=None)):
    return await run_chat(tenant, await request.json(), x_sensitivity)


@router.get("/models")
async def list_models(tenant: Tenant = Depends(tenant_from_key)):
    async with sessionmaker()() as s:
        eps = (await s.execute(select(Endpoint).where(Endpoint.enabled.is_(True),
                                                      Endpoint.approval_status == "approved"))).scalars().all()
    seen, data = set(), []
    for e in eps:
        if e.location == "cloud" and not tenant.cloud_allowed:
            continue
        if e.model_name in seen:
            continue
        seen.add(e.model_name)
        data.append({"id": e.model_name, "object": "model", "owned_by": "sovera",
                     "sovera": {"location": e.location, "healthy": registry.is_healthy(e.id),
                                "max_sensitivity": "RESTRICTED" if e.location == "private" else
                                Level(max(i for i, ok in enumerate(runtime.active_policy["cloud_allowed"]) if ok)).name}})
    return {"object": "list", "data": data}
