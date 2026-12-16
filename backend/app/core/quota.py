"""Per-tenant daily token budgets with atomic reservation.

Reserve max_tokens before dispatch; reconcile (release the unused part) after completion.
RedisQuota uses a Lua script so check-and-increment is one atomic step even with many
gateway replicas. InMemoryQuota gives the same semantics for a single process (dev/tests).
"""
from __future__ import annotations

import asyncio
from datetime import UTC, datetime

RESERVE_LUA = """
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
local amount = tonumber(ARGV[2])
if used + amount > limit then
  return {0, used}
end
local new = redis.call('INCRBY', KEYS[1], amount)
if new == amount then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3])) end
return {1, new}
"""


def window_key(tenant_id: str) -> str:
    return f"sovera:quota:{tenant_id}:{datetime.now(UTC):%Y%m%d}"


class InMemoryQuota:
    def __init__(self):
        self._used: dict[str, int] = {}
        self._lock = asyncio.Lock()

    async def reserve(self, tenant_id: str, limit: int, amount: int) -> tuple[bool, int]:
        k = window_key(tenant_id)
        async with self._lock:
            used = self._used.get(k, 0)
            if used + amount > limit:
                return False, used
            self._used[k] = used + amount
            return True, self._used[k]

    async def release(self, tenant_id: str, amount: int) -> None:
        if amount <= 0:
            return
        k = window_key(tenant_id)
        async with self._lock:
            self._used[k] = max(0, self._used.get(k, 0) - amount)

    async def used(self, tenant_id: str) -> int:
        return self._used.get(window_key(tenant_id), 0)

    async def reset(self, tenant_id: str) -> None:
        self._used.pop(window_key(tenant_id), None)


class RedisQuota:
    def __init__(self, url: str):
        import redis.asyncio as redis

        self.r = redis.from_url(url, decode_responses=True)
        self._script = self.r.register_script(RESERVE_LUA)

    async def reserve(self, tenant_id: str, limit: int, amount: int) -> tuple[bool, int]:
        ok, used = await self._script(keys=[window_key(tenant_id)], args=[limit, amount, 2 * 86400])
        return bool(ok), int(used)

    async def release(self, tenant_id: str, amount: int) -> None:
        if amount > 0:
            await self.r.decrby(window_key(tenant_id), amount)

    async def used(self, tenant_id: str) -> int:
        v = await self.r.get(window_key(tenant_id))
        return int(v or 0)

    async def reset(self, tenant_id: str) -> None:
        await self.r.delete(window_key(tenant_id))


_quota = None


def get_quota():
    global _quota
    if _quota is None:
        from app.config import get_settings

        url = get_settings().redis_url
        _quota = RedisQuota(url) if url else InMemoryQuota()
    return _quota


def set_quota(q) -> None:
    global _quota
    _quota = q
