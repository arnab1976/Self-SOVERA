#!/usr/bin/env bash
# Smoke-test a running gateway: health, PII upgrade, cloud denial, streaming.
set -euo pipefail
BASE="${BASE:-http://localhost:8000}"
pass() { echo "  ✓ $1"; }
fail() { echo "  ✗ $1"; exit 1; }

echo "SOVERA smoke test against $BASE"
curl -sf "$BASE/healthz" >/dev/null && pass "healthz" || fail "healthz"

d=$(curl -s -D - -o /dev/null "$BASE/v1/chat/completions" -H "Authorization: Bearer sk-sov-dev-mktg" \
  -H "X-Sensitivity: PUBLIC" -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Remind Ravi PAN ABCPK1234F about KYC"}]}' | grep -i x-sovera-decision | tr -d '\r')
[[ "$d" == *ALLOW_PRIVATE* ]] && pass "PAN upgraded and kept private ($d)" || fail "PII upgrade ($d)"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/v1/chat/completions" -H "Authorization: Bearer sk-sov-dev-claims" \
  -H "Content-Type: application/json" -d '{"model":"cloud-approved","messages":[{"role":"user","content":"hi"}]}')
[[ "$code" == 403 ]] && pass "cloud denied for private-only tenant" || fail "cloud denial ($code)"

curl -sN "$BASE/v1/chat/completions" -H "Authorization: Bearer sk-sov-dev-retail" -H "Content-Type: application/json" \
  -d '{"stream":true,"messages":[{"role":"user","content":"Summarise complaints"}]}' | grep -q '"gateway"' \
  && pass "streaming with gateway event" || fail "streaming"
echo "All smoke tests passed."
