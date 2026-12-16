from prometheus_client import Counter, Histogram

REQUESTS = Counter("sovera_requests_total", "Gateway requests by decision", ["tenant", "decision", "level"])
UPGRADES = Counter("sovera_sensitivity_upgrades_total", "Requests whose level was raised by detection or floor", ["tenant"])
TOKENS = Counter("sovera_tokens_total", "Tokens served", ["tenant", "endpoint", "direction"])
COST = Counter("sovera_cost_inr_total", "Estimated cost in INR", ["tenant", "endpoint"])
TTFT = Histogram("sovera_ttft_seconds", "Time to first token", ["endpoint"],
                 buckets=(.05, .1, .2, .3, .5, .75, 1, 1.5, 2, 3, 5))
OVERHEAD = Histogram("sovera_gateway_overhead_seconds", "Gateway processing before dispatch",
                     buckets=(.001, .005, .01, .02, .04, .08, .16, .5))
UPSTREAM_ERRORS = Counter("sovera_upstream_errors_total", "Upstream failures", ["endpoint"])
