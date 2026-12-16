"""Persistence model. Prompt text is stored only where the sensitivity rule allows it."""
from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class Tenant(Base):
    __tablename__ = "tenants"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    business_unit: Mapped[str] = mapped_column(String(120), default="")
    cloud_allowed: Mapped[bool] = mapped_column(Boolean, default=False)
    min_level: Mapped[int] = mapped_column(Integer, default=0)          # sensitivity floor
    daily_token_budget: Mapped[int] = mapped_column(Integer, default=1_000_000)
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    keys: Mapped[list["ApiKey"]] = relationship(back_populates="tenant", cascade="all, delete-orphan")


class ApiKey(Base):
    __tablename__ = "api_keys"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"))
    prefix: Mapped[str] = mapped_column(String(24))                      # shown in UI, e.g. sk-sov-rtl-4F2A
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_by: Mapped[str] = mapped_column(String(120), default="")
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    tenant: Mapped[Tenant] = relationship(back_populates="keys")


class Endpoint(Base):
    __tablename__ = "endpoints"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    model_name: Mapped[str] = mapped_column(String(120))                 # name clients send as "model"
    upstream_model: Mapped[str] = mapped_column(String(160), default="") # name the engine expects
    family: Mapped[str] = mapped_column(String(40), default="")
    engine: Mapped[str] = mapped_column(String(40), default="vllm")      # vllm | sglang | ollama | openai | mock
    base_url: Mapped[str] = mapped_column(String(300), default="")
    api_key_env: Mapped[str] = mapped_column(String(80), default="")     # env var holding upstream key (cloud)
    location: Mapped[str] = mapped_column(String(10), default="private") # private | cloud
    region: Mapped[str] = mapped_column(String(60), default="")
    quantisation: Mapped[str] = mapped_column(String(30), default="")
    hardware: Mapped[str] = mapped_column(String(60), default="")
    priority: Mapped[int] = mapped_column(Integer, default=10)
    cost_in_per_1k: Mapped[float] = mapped_column(Float, default=0.0)    # INR
    cost_out_per_1k: Mapped[float] = mapped_column(Float, default=0.0)   # INR
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    approval_status: Mapped[str] = mapped_column(String(20), default="approved")
    licence: Mapped[str] = mapped_column(String(80), default="")


class PolicyVersion(Base):
    __tablename__ = "policy_versions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    version: Mapped[int] = mapped_column(Integer, default=0)             # 0 while draft
    status: Mapped[str] = mapped_column(String(20), default="draft")     # draft|pending|active|superseded|rejected
    cloud_allowed: Mapped[list] = mapped_column(JSON)                    # [PUBLIC, INTERNAL, CONFIDENTIAL, RESTRICTED]
    note: Mapped[str] = mapped_column(Text, default="")
    author: Mapped[str] = mapped_column(String(120), default="")
    approver: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RequestLog(Base):
    """Audit record. One row per data-plane request (append-only by convention)."""
    __tablename__ = "requests"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    source: Mapped[str] = mapped_column(String(20), default="api")       # api | playground | benchmark
    declared_level: Mapped[int] = mapped_column(Integer)
    final_level: Mapped[int] = mapped_column(Integer)
    detected: Mapped[list] = mapped_column(JSON, default=list)           # entity TYPES only
    model_hint: Mapped[str] = mapped_column(String(120), default="")
    decision: Mapped[str] = mapped_column(String(40), index=True)
    endpoint_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    location: Mapped[str | None] = mapped_column(String(10), nullable=True)
    policy_version: Mapped[int] = mapped_column(Integer, default=0)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    ttft_ms: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    cost_inr: Mapped[float] = mapped_column(Float, default=0.0)
    status_code: Mapped[int] = mapped_column(Integer, default=200)
    prompt_stored: Mapped[str] = mapped_column(Text, default="")         # full | redacted | sha256 per level
    trace: Mapped[list] = mapped_column(JSON, default=list)


class AuditEvent(Base):
    """Control-plane change log."""
    __tablename__ = "audit_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    actor: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(30))
    action: Mapped[str] = mapped_column(String(60))
    target: Mapped[str] = mapped_column(String(120))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)


class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    status: Mapped[str] = mapped_column(String(20), default="queued")    # queued|running|done|failed
    config: Mapped[dict] = mapped_column(JSON)
    config_hash: Mapped[str] = mapped_column(String(16))
    results: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str] = mapped_column(String(120), default="")
    error: Mapped[str] = mapped_column(Text, default="")


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)
