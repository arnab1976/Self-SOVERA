"""Background health prober: GET {base_url}/models on every endpoint."""
import asyncio
import logging

from sqlalchemy import select

from app.config import get_settings
from app.core.health import registry
from app.core.providers import provider_for
from app.db import sessionmaker
from app.models import Endpoint

log = logging.getLogger("sovera.prober")


async def probe_once() -> None:
    async with sessionmaker()() as s:
        eps = (await s.execute(select(Endpoint))).scalars().all()
    for e in eps:
        ok, err = await provider_for(e).probe(e)
        was = registry.get(e.id).probe_ok
        registry.set_probe(e.id, ok, err)
        if was != ok:
            log.warning("endpoint %s is now %s %s", e.name, "UP" if ok else "DOWN", err)


async def run_forever() -> None:
    interval = get_settings().health_probe_interval_s
    while True:
        try:
            await probe_once()
        except Exception as exc:  # pragma: no cover
            log.exception("probe failed: %s", exc)
        await asyncio.sleep(interval)
