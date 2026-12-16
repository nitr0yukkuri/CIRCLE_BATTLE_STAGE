from functools import lru_cache
from contextvars import ContextVar
from contextlib import contextmanager
from typing import Literal
from urllib.parse import unquote, urlsplit, urlunsplit
from uuid import UUID

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Spark API"
    app_env: Literal["development", "test", "production"] = "development"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    supabase_url: str = ""
    supabase_auth_issuer: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""
    supabase_jwks_url: str = ""
    jwt_audience: str = "authenticated"
    allowed_email_domain: str = "ecc.ac.jp"
    allowed_student_tenant_id: UUID | None = None
    database_url: str = Field(
        default="",
        validation_alias=AliasChoices("DATABASE_URL", "POSTGRES_URL", "database_url"),
    )
    gemini_api_key: str = ""
    openai_api_key: str = ""
    ai_provider_order: str = "gemini,openai"
    gemini_model: str = "gemini/gemini-3.5-flash-lite"
    openai_model: str = "openai/gpt-6-luna"
    gemini_embedding_model: str = "gemini-embedding-001"
    ai_daily_limit: int = 5
    ai_max_output_tokens: int = 1000
    ai_timeout_seconds: int = 20
    ai_circuit_threshold: int = 3
    ai_circuit_open_seconds: int = 120
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@example.invalid"
    notification_worker_interval_seconds: int = 5

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
        case_sensitive=False,
        env_ignore_empty=True,
    )

    @field_validator("database_url", mode="before")
    @classmethod
    def strip_supabase_pooler_marker(cls, value: str) -> str:
        """Remove the Supabase-only supa URI parameter unsupported by libpq."""
        if not isinstance(value, str) or not value:
            return value

        parts = urlsplit(value)
        query = "&".join(
            parameter
            for parameter in parts.query.split("&")
            if unquote(parameter.partition("=")[0]) != "supa"
        )
        if query == parts.query:
            return value
        return urlunsplit(parts._replace(query=query))

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def jwt_issuer(self) -> str:
        configured_issuer = self.supabase_auth_issuer.strip().rstrip("/")
        return configured_issuer or f"{self.supabase_url.rstrip('/')}/auth/v1"

    @property
    def jwt_keys_url(self) -> str:
        return self.supabase_jwks_url or f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"


_request_settings: ContextVar[Settings | None] = ContextVar("request_settings", default=None)


@lru_cache
def _local_settings() -> Settings:
    return Settings()


def get_settings() -> Settings:
    settings = _request_settings.get()
    return settings if settings is not None else _local_settings()


@contextmanager
def use_settings(settings: Settings):
    token = _request_settings.set(settings)
    try:
        yield
    finally:
        _request_settings.reset(token)
