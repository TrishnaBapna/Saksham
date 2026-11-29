"""Temporary, bounded IP-based abuse protection for repeated 401/403 security failures."""

import logging
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict, Optional

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from ..config import Settings, get_settings
from ..rate_limit import get_client_ip

logger = logging.getLogger("saksham.security.abuse")


class TemporaryAbuseGuard:
    """
    Tracks repeated unauthorized (401) and forbidden (403) responses per client IP
    and applies a temporary, auto-expiring cooldown (HTTP 429) without permanent bans.
    Uses Redis when available, with a bounded per-process in-memory fallback.
    """

    def __init__(self, settings: Optional[Settings] = None):
        self._settings = settings
        self._failures: Dict[str, Deque[float]] = defaultdict(deque)
        self._bans: Dict[str, float] = {}
        self._lock = Lock()
        self._redis_client = None
        self._redis_checked = False

    def _cfg(self) -> Settings:
        return self._settings or get_settings()

    def _get_redis(self):
        if self._redis_checked:
            return self._redis_client
        self._redis_checked = True
        cfg = self._cfg()
        raw_url = (cfg.redis_url or "").strip()
        if not raw_url or not raw_url.startswith(("redis://", "rediss://")):
            return None
        try:
            import redis

            use_tls = cfg.redis_tls or raw_url.startswith("rediss://")
            effective_url = (
                f"rediss://{raw_url[8:]}"
                if use_tls and raw_url.startswith("redis://")
                else raw_url
            )
            kwargs: Dict[str, object] = {
                "decode_responses": True,
                "socket_timeout": 1.5,
                "socket_connect_timeout": 1.5,
            }
            if use_tls:
                kwargs["ssl_cert_reqs"] = "required"
            client = redis.Redis.from_url(effective_url, **kwargs)
            client.ping()
            self._redis_client = client
            return client
        except Exception as exc:
            logger.warning("Abuse guard Redis unavailable (%s); using in-memory tracker.", type(exc).__name__)
            return None

    def is_temporarily_banned(self, client_ip: str) -> int:
        """Return remaining ban seconds if `client_ip` is currently in cooldown, else 0."""
        cfg = self._cfg()
        if not cfg.abuse_guard_enabled or not client_ip or client_ip == "unknown":
            return 0

        redis_client = self._get_redis()
        if redis_client is not None:
            try:
                ttl = redis_client.ttl(f"saksham_ban:{client_ip}")
                if isinstance(ttl, int) and ttl > 0:
                    return ttl
                return 0
            except Exception:
                pass

        now = time.monotonic()
        with self._lock:
            expires_at = self._bans.get(client_ip)
            if expires_at is None:
                return 0
            remaining = int(expires_at - now)
            if remaining <= 0:
                self._bans.pop(client_ip, None)
                return 0
            return max(1, remaining)

    def record_security_failure(self, client_ip: str, status_code: int, path: str) -> int:
        """Record a 401/403 failure; return ban duration in seconds if threshold was reached."""
        cfg = self._cfg()
        if not cfg.abuse_guard_enabled or not client_ip or client_ip == "unknown":
            return 0

        threshold = max(2, int(cfg.abuse_failure_threshold))
        window = max(10, int(cfg.abuse_window_seconds))
        ban_duration = max(10, int(cfg.abuse_ban_seconds))

        redis_client = self._get_redis()
        if redis_client is not None:
            try:
                fail_key = f"saksham_fail:{client_ip}"
                count = redis_client.incr(fail_key)
                if count == 1:
                    redis_client.expire(fail_key, window)
                if count >= threshold:
                    redis_client.setex(f"saksham_ban:{client_ip}", ban_duration, "1")
                    redis_client.delete(fail_key)
                    logger.warning(
                        "Temporary IP cooldown applied (status=%s path=%s duration=%ss).",
                        status_code,
                        path,
                        ban_duration,
                    )
                    return ban_duration
                return 0
            except Exception:
                pass

        now = time.monotonic()
        cutoff = now - window
        with self._lock:
            q = self._failures[client_ip]
            while q and q[0] <= cutoff:
                q.popleft()
            q.append(now)
            if len(q) >= threshold:
                self._bans[client_ip] = now + ban_duration
                q.clear()
                logger.warning(
                    "Temporary IP cooldown applied (status=%s path=%s duration=%ss).",
                    status_code,
                    path,
                    ban_duration,
                )
                return ban_duration
        return 0

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()
            self._bans.clear()
        self._redis_client = None
        self._redis_checked = False


abuse_guard = TemporaryAbuseGuard()


class AbuseProtectionMiddleware(BaseHTTPMiddleware):
    """Enforce temporary IP cooldowns on repeated 401/403 probing without blocking /health."""

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.url.path == "/health":
            return await call_next(request)

        client_ip = get_client_ip(request)
        remaining = abuse_guard.is_temporarily_banned(client_ip)
        if remaining > 0:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(remaining)},
                content={"detail": "Too many unauthorized attempts. Please wait before retrying."},
            )

        response: Response = await call_next(request)
        if response.status_code in (401, 403):
            abuse_guard.record_security_failure(client_ip, response.status_code, request.url.path)
        return response
