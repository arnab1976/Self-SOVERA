# ADR 0005 — vLLM primary, SGLang for comparison

**Status:** accepted (revisit with benchmark evidence)

**Decision.** vLLM is the default serving engine (OpenAI-compatible server, PagedAttention, prefix caching, AWQ/FP8).
SGLang is benchmarked for prefix-heavy and structured-output workloads. Ollama / llama.cpp are for laptops and CI only.

**Consequences.** Engine choice per endpoint is data, not code; the Benchmark lab produces the evidence to switch.
