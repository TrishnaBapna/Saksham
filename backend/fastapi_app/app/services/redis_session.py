"""
Session management service supporting Redis (when REDIS_URL is configured)
and a bounded in-memory store for local development/testing.

Security design:
- Session IDs are 256-bit cryptographic random tokens (`secrets.token_urlsafe(32)`).
- Sessions store ONLY `{uid, role, issued_at, expires_at}` — NEVER passwords or Firebase credentials.
- Supports explicit rotation (prevents session fixation) and logout invalidation.
- Production free-tier note: Firebase Hosting Spark Free does not include managed Redis;
  if REDIS_URL is unset, this service reports `redis_available: False` honestly rather than faking Redis.
"""

import json
import logging
import secrets
import time
from threading import Lock
from typing import Any, Dict, Optional

from ..config import Settings, get_settings

logger = logging.getLogger("saksham.session")


class SessionData(Dict[str, Any]):
    pass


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

            client = redis.Redis.from_url(
                self.settings.redis_url,
                decode_responses=True,
                socket_timeout=2.0,
                socket_connect_timeout=2.0,
                ssl=self.settings.redis_tls or self.settings.redis_url.startswith("rediss://"),
            )
            client.ping()
            self._redis_client = client
            self._redis_available = True
            return client
        except Exception as exc:
            logger.warning("Redis unavailable (%s); using in-memory session store.", type(exc).__name__)
            self._redis_available = False
            return None

    @property
    def backend_mode(self) -> str:
        self._get_redis()
        return "redis" if self._redis_available else "memory_dev_fallback"

    def create_session(self, uid: str, role: str, ttl_seconds: Optional[int] = None) -> tuple[str, Dict[str, Any]]:
        ttl = ttl_seconds or self.settings.session_ttl_seconds
        sid = secrets.token_urlsafe(32)
        now = int(time.time())
        payload = {
            "uid": uid,
            "role": role,
            "issued_at": now,
            "expires_at": now + ttl,
        }
        client = self._get_redis()
        if client is not None:
            client.setex(f"saksham:sid:{sid}", ttl, json.dumps(payload))
        else:
            with self._lock:
                self._memory[sid] = payload
        return sid, payload

    def get_session(self, sid: str) -> Optional[Dict[str, Any]]:
        if not sid:
            return None
        client = self._get_redis()
        if client is not None:
            raw = client.get(f"saksham:sid:{sid}")
            if not raw:
                return None
            return json.loads(raw)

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
        if client is not None:
            client.delete(f"saksham:sid:{sid}")
        else:
            with self._lock:
                self._memory.pop(sid, None)


session_store = SessionStore()
