"""Environment-driven configuration for Saksham NeuroCare FastAPI backend."""

from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    app_name: str = "Saksham NeuroCare Hybrid API"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,https://saksham-d3b71.web.app"
    google_application_credentials: str = ""
    firebase_service_account_json: str = ""
    firebase_project_id: str = "saksham-d3b71"

    # Redis Session Settings (free-tier honest: disabled unless REDIS_URL is configured)
    redis_url: str = ""
    redis_tls: bool = False
    session_ttl_seconds: int = 3600
    session_cookie_name: str = "saksham_sid"
    session_cookie_secure: bool = False

    # Rate limiting & temporary IP abuse protection
    rate_limit_requests_per_minute: int = 60
    trusted_proxy_ips: str = ""
    abuse_guard_enabled: bool = True
    abuse_failure_threshold: int = 25
    abuse_window_seconds: int = 120
    abuse_ban_seconds: int = 300

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def trusted_proxy_list(self) -> List[str]:
        return [p.strip() for p in self.trusted_proxy_ips.split(",") if p.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
