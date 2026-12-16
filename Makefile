.PHONY: help setup up down logs api web test test-api test-web test-policy lint traffic smoke clean

help:            ## Show targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  %-14s %s\n",$$1,$$2}'

setup:           ## Local dev setup (Python venv + npm)
	cp -n .env.example .env || true
	python3 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements-dev.txt
	cd frontend && npm install

up:              ## Full stack in Docker (http://localhost:3000)
	cp -n .env.example .env || true
	docker compose up -d --build

down:            ## Stop the stack
	docker compose down

logs:            ## Tail API logs
	docker compose logs -f api

api:             ## Run the gateway locally (SQLite, in-process mock models) on :8000
	cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

web:             ## Run the console locally on :5173 (proxies /api to :8000)
	cd frontend && npm run dev

test: test-api test-policy test-web  ## All tests

test-api:        ## Backend tests
	cd backend && .venv/bin/pytest -q

test-policy:     ## Rego tests (needs opa CLI)
	opa test policies -v

test-web:        ## Type-check + build the console
	cd frontend && npm run build

lint:            ## Ruff + opa fmt
	cd backend && .venv/bin/ruff check app tests
	opa fmt --fail -l policies

traffic:         ## Generate synthetic traffic against the gateway
	python3 scripts/traffic_gen.py --rate 3 --minutes 10

smoke:           ## Smoke-test a running gateway
	bash scripts/smoke_test.sh

clean:
	rm -rf backend/.venv frontend/node_modules frontend/dist backend/*.db
