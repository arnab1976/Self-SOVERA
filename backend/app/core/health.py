"""Endpoint health: active probe results + per-endpoint circuit breaker."""
from __future__ import annotations

import time
from dataclasses import dataclass, field

from app.config import get_settings


@dataclass
class EndpointHealth:
    probe_ok: bool = True
    consecutive_failures: int = 0
    open_until: float = 0.0
    last_error: str = ""
    last_probe: float = field(default_factory=time.time)

    @property
    def breaker_open(self) -> bool:
        return time.time() < self.open_until


class HealthRegistry:
    def __init__(self):
        self._h: dict[str, EndpointHealth] = {}

    def get(self, endpoint_id: str) -> EndpointHealth:
        return self._h.setdefault(endpoint_id, EndpointHealth())

    def is_healthy(self, endpoint_id: str) -> bool:
        h = self.get(endpoint_id)
        return h.probe_ok and not h.breaker_open

    def record_success(self, endpoint_id: str) -> None:
        h = self.get(endpoint_id)
        h.consecutive_failures = 0
        h.open_until = 0.0

    def record_failure(self, endpoint_id: str, error: str) -> None:
        s = get_settings()
        h = self.get(endpoint_id)
        h.consecutive_failures += 1
        h.last_error = error[:300]
        if h.consecutive_failures >= s.breaker_failures:
            h.open_until = time.time() + s.breaker_cooldown_s

    def set_probe(self, endpoint_id: str, ok: bool, error: str = "") -> None:
        h = self.get(endpoint_id)
        h.probe_ok = ok
        h.last_probe = time.time()
        if error:
            h.last_error = error[:300]

    def snapshot(self) -> dict[str, dict]:
        return {k: {"probe_ok": v.probe_ok, "breaker_open": v.breaker_open,
                    "consecutive_failures": v.consecutive_failures, "last_error": v.last_error}
                for k, v in self._h.items()}


registry = HealthRegistry()
