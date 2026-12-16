# ADR 0001 — Own the gateway core in FastAPI

**Status:** accepted

**Context.** Off-the-shelf gateways (LiteLLM proxy, Portkey, Kong AI Gateway) cover routing and keys but not the bank-specific
semantics we need: sensitivity classification that can only raise the level, fail-closed routing per level, four-eyes policy
change control, atomic Redis budgets and an audit model keyed to policy versions.

**Decision.** Implement the pipeline in our own FastAPI service. Talk to all engines through one OpenAI-compatible adapter
(`core/providers.py`) because vLLM, SGLang, Ollama and major cloud APIs expose that protocol. A LiteLLM-based adapter can be
added behind the same interface for providers that are not OpenAI-compatible.

**Consequences.** We own more code, but every control the CISO cares about is explicit, tested and auditable. Kong remains a
good option if the client already standardises on it — SOVERA can sit behind it.
