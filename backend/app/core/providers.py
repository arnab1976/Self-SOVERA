"""Upstream adapters.

vLLM, SGLang, Ollama and most cloud providers expose an OpenAI-compatible
/v1/chat/completions API, so one streaming adapter covers them. `MockProvider` generates
text in-process so the whole product runs on a laptop with no GPU.
"""
from __future__ import annotations

import asyncio
import json
import os
import random
from collections.abc import AsyncIterator

import httpx

from app.config import get_settings
from app.models import Endpoint


class UpstreamError(Exception):
    pass


def estimate_tokens(text: str) -> int:
    return max(1, int(len(text) / 3.8))


class OpenAICompatibleProvider:
    async def stream(self, ep: Endpoint, body: dict) -> AsyncIterator[dict]:
        s = get_settings()
        headers = {"Content-Type": "application/json"}
        if ep.api_key_env and os.getenv(ep.api_key_env):
            headers["Authorization"] = f"Bearer {os.getenv(ep.api_key_env)}"
        payload = {**body, "model": ep.upstream_model or ep.model_name, "stream": True,
                   "stream_options": {"include_usage": True}}
        timeout = httpx.Timeout(s.upstream_timeout_s, connect=s.connect_timeout_s)
        try:
            async with httpx.AsyncClient(timeout=timeout) as c:
                async with c.stream("POST", ep.base_url.rstrip("/") + "/chat/completions",
                                    json=payload, headers=headers) as r:
                    if r.status_code >= 400:
                        raise UpstreamError(f"upstream HTTP {r.status_code}")
                    async for line in r.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            break
                        yield json.loads(data)
        except httpx.HTTPError as exc:
            raise UpstreamError(f"{exc.__class__.__name__}: {exc}") from exc

    async def probe(self, ep: Endpoint) -> tuple[bool, str]:
        try:
            async with httpx.AsyncClient(timeout=3.0) as c:
                r = await c.get(ep.base_url.rstrip("/") + "/models")
                return r.status_code < 500, "" if r.status_code < 500 else f"HTTP {r.status_code}"
        except httpx.HTTPError as exc:
            return False, exc.__class__.__name__


CANNED = {
    "tagline": "1) Save more. Pay nothing. Bank smarter.\n2) Zero fees, full freedom.\n3) Every rupee works for you.",
    "kyc": "Dear customer, a gentle reminder that your KYC update is pending. Please complete it in the app or at your nearest branch.",
    "complaint": "Summary: three card declines at online merchants in two weeks, each flagged for unusual merchant category. "
                 "Next steps: confirm transactions, whitelist verified merchants, review the rule threshold.",
    "claim": "Claim summary: in-patient admission of 4 days; documents complete; no pre-authorisation mismatch. Recommend standard processing.",
}


class MockProvider:
    """Deterministic-enough fake model for dev, demos and tests."""

    def __init__(self, ttft=(0.12, 0.28), itl=(0.01, 0.025)):
        self.ttft, self.itl = ttft, itl

    async def stream(self, ep: Endpoint, body: dict) -> AsyncIterator[dict]:
        text = " ".join(str(m.get("content", "")) for m in body.get("messages", [])).lower()
        answer = next((v for k, v in CANNED.items() if k in text),
                      f"[{ep.model_name}] Response generated within policy. The request was served by an "
                      f"approved {ep.location} model and metered against your tenant budget.")
        if os.getenv("SOVERA_MOCK_FAST"):
            self.ttft, self.itl = (0, 0), (0, 0)
        await asyncio.sleep(random.uniform(*self.ttft))
        words = answer.split(" ")
        max_out = int(body.get("max_tokens") or 512)
        out_tokens = 0
        for i, w in enumerate(words):
            if out_tokens >= max_out:
                break
            out_tokens += 1
            yield {"id": "mock", "object": "chat.completion.chunk", "model": ep.model_name,
                   "choices": [{"index": 0, "delta": {"content": (w if i == 0 else " " + w)}, "finish_reason": None}]}
            await asyncio.sleep(random.uniform(*self.itl))
        yield {"id": "mock", "object": "chat.completion.chunk", "model": ep.model_name,
               "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
               "usage": {"prompt_tokens": estimate_tokens(text), "completion_tokens": out_tokens}}

    async def probe(self, ep: Endpoint) -> tuple[bool, str]:
        return True, ""


_openai = OpenAICompatibleProvider()
_mock = MockProvider()


def provider_for(ep: Endpoint):
    return _mock if ep.engine == "mock" or ep.base_url.startswith("mock://") else _openai
