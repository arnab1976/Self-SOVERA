"""Mock OpenAI-compatible inference server (stands in for vLLM / SGLang / a cloud API).

Each path prefix (/a, /b, /c, /cloud) behaves like a separate endpoint so the gateway's
health probing, failover and benchmarking can be exercised without GPUs.
Kill one with:  POST /{pool}/admin/down   and restore with  POST /{pool}/admin/up
"""
import asyncio
import json
import random
import time

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse

app = FastAPI(title="SOVERA mock LLM")
DOWN: set[str] = set()
PROFILE = {"a": (0.12, 0.014), "b": (0.16, 0.018), "c": (0.18, 0.019), "cloud": (0.40, 0.024)}


def _check(pool: str):
    if pool not in PROFILE:
        raise HTTPException(404, "unknown pool")
    if pool in DOWN:
        raise HTTPException(503, "pool down (simulated)")


@app.get("/{pool}/v1/models")
async def models(pool: str):
    _check(pool)
    return {"object": "list", "data": [{"id": f"mock-{pool}", "object": "model"}]}


@app.post("/{pool}/admin/{state}")
async def set_state(pool: str, state: str):
    (DOWN.add if state == "down" else DOWN.discard)(pool)
    return {"pool": pool, "down": pool in DOWN}


@app.post("/{pool}/v1/chat/completions")
async def chat(pool: str, request: Request):
    _check(pool)
    body = await request.json()
    ttft, itl = PROFILE[pool]
    prompt = " ".join(str(m.get("content", "")) for m in body.get("messages", []))
    words = (f"Simulated answer from mock pool '{pool}'. In production this endpoint is a vLLM or SGLang "
             "server running an open model inside your boundary. The gateway has already classified, "
             "authorised and metered this request. ").split() * 3
    n = min(int(body.get("max_tokens") or 256), len(words))

    async def gen():
        await asyncio.sleep(ttft * random.uniform(.8, 1.3))
        for i in range(n):
            chunk = {"id": "cmpl-mock", "object": "chat.completion.chunk", "created": int(time.time()),
                     "model": body.get("model"), "choices": [{"index": 0, "delta": {"content": (" " if i else "") + words[i]}}]}
            yield f"data: {json.dumps(chunk)}\n\n"
            await asyncio.sleep(itl * random.uniform(.7, 1.4))
        usage = {"prompt_tokens": max(1, len(prompt) // 4), "completion_tokens": n}
        yield f"data: {json.dumps({'id': 'cmpl-mock', 'choices': [{'index': 0, 'delta': {}, 'finish_reason': 'stop'}], 'usage': usage})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream")
