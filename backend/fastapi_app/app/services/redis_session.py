"""
Session management service supporting Redis (when REDIS_URL is configured)
and a bounded in-memory store strictly for local development/testing.

Security invariants:
- Session IDs are 256-bit cryptographic random tokens (`secrets.token_urlsafe(32)`).
- Sessions store ONLY `{uid, role, issued_at, expires_at}` — NEVER passwords or Firebase credentials.
- Never logs raw session IDs.
- Supports explicit rotation (prevents session fixation) and logout invalidation.
- Production safety: When `app_env == "production"` and Redis is unconfigured or unreachable,
  this service refuses to fall back to in-memory storage and raises `SessionStoreUnavailableError`
  so endpoints fail closed (HTTP 503) rather than silently using insecure non-shared memory.
"""

import json
import logging
import secrets
import time
from threading import Lock
from typing import Any, Dict, Optional

from ..config import Settings, get_settings

logger = logging.getLogger("saksham.session")


class SessionStoreUnavailableError(RuntimeError):
    """Raised in production when Redis is unconfigured or unreachable."""


class SessionStore:
    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()
        self._memory: Dict[str, Dict[str, Any]] = {}
        self._lock = Lock()
        self._redis_client = None
        self._redis_checked = False
        self._redis_available = False

    def _get_redis(self):
        if self._redis_checked:
            return self._redis_client
        self._redis_checked = True
        if not self.settings.redis_url:
            return None
        try:
            import redis

            raw_url = self.settings.redis_url.strip()
            use_tls = self.settings.redis_tls or raw_url.startswith("rediss://")
            effective_url = (
                f"rediss://{raw_url[8:]}"
                if use_tls and raw_url.startswith("redis://")
                else raw_url
            )
            kwargs: Dict[str, Any] = {
                "decode_responses": True,
                "socket_timeout": 2.0,
                "socket_connect_timeout": 2.0,
            }
            if use_tls:
                kwargs["ssl_cert_reqs"] = "required"

            client = redis.Redis.from_url(effective_url, **kwargs)
            client.ping()
            self._redis_client = client
            self._redis_available = True
            return client
        except Exception as exc:
            logger.warning("Redis unavailable (%s).", type(exc).__name__)
            self._redis_available = False
            return None

    def reset_connection_cache(self) -> None:
        self._redis_client = None
        self._redis_checked = False
        self._redis_available = False

    @property
    def backend_mode(self) -> str:
        client = self._get_redis()
        if client is not None and self._redis_available:
            return "redis"
        if self.settings.is_production:
            return "unavailable"
        return "memory_dev_fallback"

    def _require_backend_or_dev_fallback(self):
        client = self._get_redis()
        if client is not None and self._redis_available:
            return client
        if self.settings.is_production:
            raise SessionStoreUnavailableError(
                "Redis session store is required in production but is not configured or unreachable."
            )
        return None

    def create_session(self, uid: str, role: str, ttl_seconds: Optional[int] = None) -> tuple[str, Dict[str, Any]]:
        ttl = max(1, ttl_seconds or self.settings.session_ttl_seconds)
        client = self._require_backend_or_dev_fallback()
        sid = secrets.token_urlsafe(32)
        now = int(time.time())
        payload = {
            "uid": uid,
            "role": role,
            "issued_at": now,
            "expires_at": now + ttl,
        }
        if client is not None:
            client.setex(f"saksham:sid:{sid}", ttl, json.dumps(payload))
        else:
            with self._lock:
                self._memory[sid] = payload
        return sid, payload

    def get_session(self, sid: str) -> Optional[Dict[str, Any]]:
        if not sid or len(sid) < 20:
            return None
        client = self._require_backend_or_dev_fallback()
        if client is not None:
            raw = client.get(f"saksham:sid:{sid}")
            if not raw:
                return None
            data = json.loads(raw)
            if data.get("expires_at", 0) <= int(time.time()):
                client.delete(f"saksham:sid:{sid}")
                return None
            return data

        with self._lock:
            data = self._memory.get(sid)
            if not data:
                return None
            if data["expires_at"] <= int(time.time()):
                del self._memory[sid]
                return None
            return dict(data)

    def rotate_session(self, old_sid: str, ttl_seconds: Optional[int] = None) -> Optional[tuple[str, Dict[str, Any]]]:
        existing = self.get_session(old_sid)
        if not existing:
            return None
        self.delete_session(old_sid)
        return self.create_session(existing["uid"], existing["role"], ttl_seconds=ttl_seconds)

    def delete_session(self, sid: str) -> None:
        if not sid:
            return
        client = self._get_redis()
        if client is not None and self._redis_available:
            client.delete(f"saksham:sid:{sid}")
        else:
            with self._lock:
                self._memory.pop(sid, None)


session_store = SessionStore()
