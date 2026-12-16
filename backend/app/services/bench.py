"""Benchmark runner: fires an identical workload at each endpoint and records TTFT,
inter-token latency and throughput. Results are labelled single-node and are reproducible
from `config_hash` (config + endpoint definitions)."""
from __future__ import annotations

import asyncio
import hashlib
import json
import statistics
import time
import uuid

from app.core.providers import UpstreamError, provider_for
from app.db import sessionmaker
from app.models import BenchmarkRun, Endpoint


def _pct(vals: list[float], p: float) -> float:
    if not vals:
        return 0.0
    vals = sorted(vals)
    return round(vals[min(len(vals) - 1, int(len(vals) * p))], 1)


async def create(config: dict, by: str) -> BenchmarkRun:
    h = hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()[:12]
    run = BenchmarkRun(id="run_" + uuid.uuid4().hex[:8], config=config, config_hash=h, created_by=by)
    async with sessionmaker()() as s:
        s.add(run)
        await s.commit()
    return run


async def _one(ep: Endpoint, body: dict) -> dict:
    t0 = time.perf_counter()
    first, stamps, toks = None, [], 0
    async for chunk in provider_for(ep).stream(ep, body):
        now = time.perf_counter()
        if chunk.get("choices") and (chunk["choices"][0].get("delta") or {}).get("content"):
            if first is None:
                first = now
            stamps.append(now)
            toks += 1
        if chunk.get("usage"):
            toks = chunk["usage"].get("completion_tokens") or toks
    end = time.perf_counter()
    itl = [(b - a) * 1000 for a, b in zip(stamps, stamps[1:], strict=False)]
    return {"ttft": ((first or end) - t0) * 1000, "itl": statistics.mean(itl) if itl else 0.0,
            "tokens": toks, "dur": end - t0}


async def _bench_endpoint(ep: Endpoint, cfg: dict) -> dict:
    body = {"messages": [{"role": "user", "content": "benchmark " + "lorem " * cfg["prompt_words"]}],
            "max_tokens": cfg["max_tokens"]}
    sem = asyncio.Semaphore(cfg["concurrency"])
    results, errors = [], 0

    async def worker():
        nonlocal errors
        async with sem:
            try:
                results.append(await _one(ep, body))
            except (UpstreamError, Exception):
                errors += 1

    t0 = time.perf_counter()
    await asyncio.gather(*[worker() for _ in range(cfg["requests"])])
    wall = time.perf_counter() - t0
    total_tokens = sum(r["tokens"] for r in results)
    return {"endpoint_id": ep.id, "endpoint": ep.name, "model": ep.model_name, "engine": ep.engine,
            "quantisation": ep.quantisation, "hardware": ep.hardware,
            "ttft_p50_ms": _pct([r["ttft"] for r in results], .5), "ttft_p95_ms": _pct([r["ttft"] for r in results], .95),
            "itl_p50_ms": _pct([r["itl"] for r in results], .5), "itl_p95_ms": _pct([r["itl"] for r in results], .95),
            "throughput_tok_s": round(total_tokens / wall, 1) if wall else 0, "req_s": round(len(results) / wall, 2) if wall else 0,
            "errors": errors, "completed": len(results), "label": "single-node"}


async def execute(run_id: str) -> None:
    async with sessionmaker()() as s:
        run = await s.get(BenchmarkRun, run_id)
        run.status = "running"
        await s.commit()
        cfg = dict(run.config)
        eps = [await s.get(Endpoint, i) for i in cfg["endpoint_ids"]]
    try:
        results = [await _bench_endpoint(ep, cfg) for ep in eps if ep]
        status, err = "done", ""
    except Exception as exc:  # pragma: no cover
        results, status, err = [], "failed", str(exc)
    async with sessionmaker()() as s:
        run = await s.get(BenchmarkRun, run_id)
        run.results, run.status, run.error = results, status, err
        await s.commit()
