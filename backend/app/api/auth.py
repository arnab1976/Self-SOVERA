from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.config import get_settings
from app.security import ROLES, Principal, current_principal, mint_dev_token

router = APIRouter(prefix="/auth", tags=["auth"])

DEMO_USERS = {
    "admin": ("priya.admin", "Priya (Platform Administrator)"),
    "security": ("rahul.sec", "Rahul (Security Officer)"),
    "security2": ("anita.sec", "Anita (Security Officer)"),
    "finops": ("meera.fin", "Meera (FinOps Analyst)"),
    "developer": ("arjun.dev", "Arjun (Application Developer)"),
}


class DevLogin(BaseModel):
    user: str = "admin"   # key of DEMO_USERS


@router.get("/config")
async def auth_config():
    s = get_settings()
    return {"mode": s.auth_mode, "issuer": s.oidc_issuer, "audience": s.oidc_audience,
            "demo_users": [{"key": k, "sub": v[0], "name": v[1], "role": "security" if k.startswith("security") else k}
                           for k, v in DEMO_USERS.items()] if s.auth_mode == "dev" else []}


@router.post("/dev-token")
async def dev_token(body: DevLogin):
    if get_settings().auth_mode != "dev":
        raise HTTPException(404, "dev login disabled")
    if body.user not in DEMO_USERS:
        raise HTTPException(400, "unknown demo user")
    role = "security" if body.user.startswith("security") else body.user
    assert role in ROLES
    sub, name = DEMO_USERS[body.user]
    return {"access_token": mint_dev_token(sub, role, name), "token_type": "bearer",
            "user": {"sub": sub, "name": name, "role": role}}


@router.get("/me")
async def me(p: Principal = Depends(current_principal)):
    return p.__dict__
