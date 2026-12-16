import os

os.environ.setdefault("SOVERA_DATABASE_URL", "sqlite+aiosqlite:///./test_sovera.db")
os.environ.setdefault("SOVERA_REDIS_URL", "")
os.environ.setdefault("SOVERA_MOCK_FAST", "1")
os.environ.setdefault("SOVERA_HEALTH_PROBE_INTERVAL_S", "3600")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session")
def client():
    if os.path.exists("test_sovera.db"):
        os.remove("test_sovera.db")
    from app.main import app

    with TestClient(app) as c:
        yield c
    os.remove("test_sovera.db")


def token(client, user="admin"):
    return {"Authorization": "Bearer " + client.post("/auth/dev-token", json={"user": user}).json()["access_token"]}


def key(tenant):
    return {"Authorization": f"Bearer sk-sov-dev-{tenant}"}
