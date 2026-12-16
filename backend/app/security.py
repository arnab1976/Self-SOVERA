"""Authentication.

Data plane : tenant API keys (Bearer sk-sov-...), stored as SHA-256 hashes.
Control plane: JWT with `role` and `sub` claims.
  * auth_mode=dev  -> HS256 tokens minted by POST /auth/dev-token (never enable in prod)
  * auth_mode=oidc -> RS256 tokens from Keycloak / Entra ID, verified against JWKS
"""
from __future__ import annotations

import hashlib
import secrets
import time
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.config import get_settings
from app.db import sessionmaker
from app.models import ApiKey, Tenant

ROLES = {"admin", "security", "finops", "developer"}


def hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def generate_key(tenant_id: str) -> tuple[str, str]:
    raw = f"sk-sov-{tenant_id[:4]}-{secrets.token_urlsafe(24)}"
    return raw, f"sk-sov-{tenant_id[:4]}-…{raw[-4:]}"


async def tenant_from_key(authorization: str | None = Header(default=None)) -> Tenant:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, {"error": {"type": "unauthenticated", "message": "missing bearer API key"}})
    raw = authorization.split(" ", 1)[1].strip()
    async with sessionmaker()() as s:
        k = (await s.execute(select(ApiKey).options(selectinload(ApiKey.tenant))
                             .where(ApiKey.key_hash == hash_key(raw), ApiKey.revoked.is_(False)))).scalar_one_or_none()
        if not k or k.tenant.status != "active":
            raise HTTPException(401, {"error": {"type": "unauthenticated", "message": "invalid API key"}})
        return k.tenant


@dataclass
class Principal:
    sub: str
    role: str
    name: str


def mint_dev_token(sub: str, role: str, name: str, ttl: int = 8 * 3600) -> str:
    s = get_settings()
    now = int(time.time())
    return jwt.encode({"sub": sub, "role": role, "name": name, "iat": now, "exp": now + ttl,
                       "iss": "sovera-dev"}, s.jwt_secret, algorithm="HS256")


_jwks = None


def _decode(token: str) -> dict:
    global _jwks
    s = get_settings()
    if s.auth_mode == "oidc":
        if _jwks is None:
            _jwks = jwt.PyJWKClient(s.oidc_jwks_url or s.oidc_issuer.rstrip("/") + "/protocol/openid-connect/certs")
        key = _jwks.get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["RS256"], audience=s.oidc_audience, issuer=s.oidc_issuer)
        # Keycloak: map realm roles to SOVERA roles
        roles = claims.get("realm_access", {}).get("roles", [])
        claims["role"] = next((r.replace("sovera-", "") for r in roles if r.startswith("sovera-")), "developer")
        claims.setdefault("name", claims.get("preferred_username", claims.get("sub")))
        return claims
    return jwt.decode(token, s.jwt_secret, algorithms=["HS256"])


async def current_principal(authorization: str | None = Header(default=None)) -> Principal:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "missing bearer token")
    try:
        c = _decode(authorization.split(" ", 1)[1].strip())
    except Exception as exc:
        raise HTTPException(401, f"invalid token: {exc.__class__.__name__}") from exc
    if c.get("role") not in ROLES:
        raise HTTPException(403, "unknown role")
    return Principal(sub=c["sub"], role=c["role"], name=c.get("name", c["sub"]))


def require(*roles: str):
    async def dep(p: Principal = Depends(current_principal)) -> Principal:
        if roles and p.role not in roles:
            raise HTTPException(403, f"role '{p.role}' cannot perform this action")
        return p
    return dep
