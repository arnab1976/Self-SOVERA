import asyncio
import random

from app.core.quota import InMemoryQuota


async def test_no_overrun_under_concurrency():
    """POC success criterion S3: overrun no larger than one request's max_tokens (here: zero)."""
    q = InMemoryQuota()
    limit, max_tokens = 60_000, 512

    async def worker():
        await asyncio.sleep(random.random() / 100)
        ok, _ = await q.reserve("t", limit, max_tokens)
        if ok:
            await q.release("t", random.randint(0, max_tokens // 2))  # reconcile unused part
        return ok

    results = await asyncio.gather(*[worker() for _ in range(500)])
    assert await q.used("t") <= limit
    assert any(not r for r in results)  # budget was actually hit
