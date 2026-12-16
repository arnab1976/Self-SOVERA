#!/usr/bin/env python3
"""Synthetic traffic generator for demos. Uses the seeded dev keys sk-sov-dev-<tenant>.

    python3 scripts/traffic_gen.py --base http://localhost:8000 --rate 3 --minutes 10
Standard library only.
"""
import argparse
import json
import random
import threading
import time
import urllib.error
import urllib.request

PROMPTS = [
    ("retail", "CONFIDENTIAL", "auto", "Summarise the customer's last three complaints about card declines."),
    ("retail", "INTERNAL", "auto", "Explain the EMI debit failure on a/c no 123456789012 in simple words."),
    ("claims", "RESTRICTED", "llama-3.1-8b-instruct", "Summarise claim note: patient Aadhaar 2345 6789 0123 admitted 4 days."),
    ("claims", "CONFIDENTIAL", "gemma-2-9b-it", "Draft a query letter to the hospital for the missing discharge summary."),
    ("wealth", "CONFIDENTIAL", "auto", "Prepare portfolio review talking points, client PAN ABCPK1234F."),
    ("wealth", "INTERNAL", "llama-3.1-8b-instruct", "Compare large-cap and flexi-cap funds for a moderate-risk investor."),
    ("mktg", "PUBLIC", "cloud-approved", "Write three taglines for the zero-fee savings account campaign."),
    ("mktg", "PUBLIC", "auto", "Draft a reminder for Ravi, PAN ABCPK1234F, to complete KYC."),
    ("mktg", "INTERNAL", "cloud-approved", "Rewrite the branch opening announcement in a warmer tone."),
    ("itsd", "INTERNAL", "cloud-approved", "Generate troubleshooting steps for VPN disconnects on Windows."),
    ("itsd", "INTERNAL", "auto", "Summarise yesterday's P2 incidents for the morning stand-up."),
    ("retail", "PUBLIC", "cloud-approved", "Answer FAQ: what are the savings account interest rates?"),
]


def send(base: str, tenant: str, level: str, model: str, prompt: str) -> str:
    body = json.dumps({"model": model, "max_tokens": random.choice([128, 256, 512]),
                       "messages": [{"role": "user", "content": prompt}]}).encode()
    req = urllib.request.Request(base.rstrip("/") + "/v1/chat/completions", data=body, method="POST",
                                 headers={"Authorization": f"Bearer sk-sov-dev-{tenant}", "X-Sensitivity": level,
                                          "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.headers.get("X-Sovera-Decision", "?")
    except urllib.error.HTTPError as e:
        return e.headers.get("X-Sovera-Decision", f"HTTP {e.code}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--rate", type=float, default=3.0, help="requests per second")
    ap.add_argument("--minutes", type=float, default=10)
    a = ap.parse_args()
    end = time.time() + a.minutes * 60
    n = 0
    while time.time() < end:
        p = random.choice(PROMPTS)
        threading.Thread(target=lambda p=p: print(f"{p[0]:7} {p[1]:13} -> {send(a.base, *p)}"), daemon=True).start()
        n += 1
        time.sleep(random.expovariate(a.rate))
    print(f"sent {n} requests")


if __name__ == "__main__":
    main()
