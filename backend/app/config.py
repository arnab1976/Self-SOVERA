"""Runtime configuration. Every value can be overridden with an environment variable."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="SOVERA_", extra="ignore")

    env: str = "dev"                                   # dev | staging | prod
    database_url: str = "sqlite+aiosqlite:///./sovera.db"
    redis_url: str = ""                                # empty -> in-memory quota store (dev/tests only)

    # --- auth -------------------------------------------------------------
    auth_mode: str = "dev"                             # dev (HS256 tokens from /auth/dev-token) | oidc
    jwt_secret: str = "change-me-in-prod"
    oidc_issuer: str = ""                              # e.g. https://keycloak.bank.internal/realms/sovera
    oidc_audience: str = "sovera-console"
    oidc_jwks_url: str = ""

    # --- policy -----------------------------------------------------------
    policy_engine: str = "local"                       # local | opa
    opa_url: str = "http://opa:8181"
    opa_timeout_s: float = 0.5

    # --- routing ----------------------------------------------------------
    upstream_timeout_s: float = 60.0
    connect_timeout_s: float = 3.0
    breaker_failures: int = 3
    breaker_cooldown_s: float = 30.0
    health_probe_interval_s: float = 15.0

    # --- ops --------------------------------------------------------------
    chaos_enabled: bool = True                         # allow failure-injection toggles (disable in prod)
    seed_demo_data: bool = True
    usd_to_inr: float = 84.0
    cors_origins: str = "http://localhost:5173,http://localhost:3000"


@lru_cache
def get_settings() -> Settings:
    return Settings()
