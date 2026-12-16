# ADR 0003 — Reserve-then-reconcile budgets in Redis

**Status:** accepted

**Decision.** Before dispatch, atomically reserve `max_tokens` with a Lua script (check + increment in one step). After
completion, release the unused part. Without Redis (dev/tests) an asyncio-locked in-memory store gives the same semantics for
one process.

**Consequences.** No overrun under concurrency (POC criterion S3) at the cost of temporarily over-reserving. Multiple gateway
replicas **require** Redis.
