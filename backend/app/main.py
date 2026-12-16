import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from starlette.responses import Response

from app import __version__
from app.api import admin, auth, v1
from app.api.admin import load_active_policy
from app.config import get_settings
from app.core import runtime
from app.db import create_all
from app.seed import seed
from app.services import prober

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    await create_all()
    if s.seed_demo_data:
        await seed()
    await load_active_policy()
    task = asyncio.create_task(prober.run_forever())
    yield
    task.cancel()


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title="SOVERA - Sovereign AI Gateway", version=__version__, lifespan=lifespan,
                  description="Private AI. Governed by design. OpenAI-compatible data plane + governed control plane.")
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in s.cors_origins.split(",") if o.strip()],
                       allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
                       expose_headers=["X-Request-Id", "X-Sovera-Decision"])
    app.include_router(v1.router)
    app.include_router(auth.router)
    app.include_router(admin.router)

    @app.get("/healthz", tags=["ops"])
    async def healthz():
        return {"status": "ok", "version": __version__, "policy_version": runtime.active_policy["version"]}

    @app.get("/metrics", tags=["ops"])
    async def metrics():
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    @app.exception_handler(ValueError)
    async def value_error(_, exc: ValueError):
        return JSONResponse({"error": {"type": "DENY_VALIDATION", "message": str(exc)}}, status_code=400)

    return app


app = create_app()
