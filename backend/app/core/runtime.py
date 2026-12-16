"""Process-wide runtime state: failure-injection flags and cached active policy."""
from dataclasses import dataclass


@dataclass
class Chaos:
    classifier_down: bool = False
    opa_down: bool = False


chaos = Chaos()

# Cached active policy (refreshed on publish). [PUBLIC, INTERNAL, CONFIDENTIAL, RESTRICTED]
active_policy = {"version": 0, "cloud_allowed": [True, True, False, False]}
