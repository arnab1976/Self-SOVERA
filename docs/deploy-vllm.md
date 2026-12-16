# Connecting real GPU model servers

Any OpenAI-compatible server works (vLLM, SGLang, Ollama, TGI with the OpenAI router, cloud providers).

## vLLM

```bash
docker run --gpus all -p 8001:8000 --ipc=host vllm/vllm-openai:<pinned-version> \
  --model Qwen/Qwen2.5-7B-Instruct-AWQ --quantization awq \
  --served-model-name qwen2.5-7b-instruct --gpu-memory-utilization 0.90 --enable-prefix-caching
```

## SGLang

```bash
docker run --gpus all -p 8002:30000 --ipc=host lmsysorg/sglang:<pinned-version> \
  python3 -m sglang.launch_server --model-path meta-llama/Llama-3.1-8B-Instruct --host 0.0.0.0 --port 30000
```

## Register the endpoint

Console → *Models & endpoints* → **Register endpoint** (admin), then a Security Officer approves it. Or via API:

```bash
curl -XPOST localhost:8000/admin/endpoints -H "Authorization: Bearer $ADMIN_JWT" -H "Content-Type: application/json" -d '{
  "id": "pool-qwen-prod", "name": "sov-pool-qwen", "model_name": "qwen2.5-7b-instruct",
  "upstream_model": "qwen2.5-7b-instruct", "engine": "vllm", "base_url": "http://gpu-node-1:8001/v1",
  "location": "private", "quantisation": "AWQ INT4", "hardware": "2x L4 24GB", "priority": 1,
  "cost_in_per_1k": 0.05, "cost_out_per_1k": 0.10, "licence": "Apache-2.0"}'
```

Cloud endpoints: set `location: "cloud"`, `api_key_env: "SOVERA_CLOUD_API_KEY"` and provide the key via your secret
store. Route cloud traffic through an egress proxy with an allow-list.

## Sizing reminder

GPU memory = weights + KV cache for all in-flight tokens. KV bytes/token = 2 × layers × kv_heads × head_dim × bytes.
Run the **Benchmark lab** on your hardware and workload before fixing SLOs; quantised models must pass a task-level
quality check before adoption.
