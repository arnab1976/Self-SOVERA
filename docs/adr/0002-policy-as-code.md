# ADR 0002 — Policy as code with a Python reference and OPA

**Status:** accepted

**Decision.** Routing semantics live in `core/policy.py::evaluate` (reference, used in dev/tests) and in
`policies/sovera/routing.rego` (production, evaluated by OPA as a sidecar). Both have equivalent unit tests; CI runs both.
The *data* (which levels may use cloud) is versioned in `policy_versions` and changed only through the four-eyes workflow.

**Consequences.** Security teams can review Rego; engineers can test logic quickly in Python. Both engines fail closed.
