"""Central SlowAPI rate limiter for Saksham NeuroCare FastAPI backend."""

import ipaddress
import logging
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from .config import Settings, get_settings

logger = logging.getLogger("saksham.rate_limit")


def _is_trusted_proxy(peer_ip: str, trusted_entries: list[str]) -> bool:
    if not peer_ip or not trusted_entries:
        return False
    try:
        addr = ipaddress.ip_address(peer_ip)
    except ValueError:
        return False
    for entry in trusted_entries:
        try:
            network = ipaddress.ip_network(entry, strict=False)
            if addr in network:
                return True
        except ValueError:
            continue
    return False


def get_client_ip(request: Request) -> str:
    """Identify client IP safely, trusting X-Forwarded-For only from configured proxies."""
    peer_ip = get_remote_address(request) or "unknown"
    trusted = get_settings().trusted_proxy_list
    if not trusted or not _is_trusted_proxy(peer_ip, trusted):
        return peer_ip

    forwarded_for = request.headers.get("x-forwarded-for", "")
    if not forwarded_for:
        return peer_ip

    # Walk right-to-left to find the first hop that is not a configured trusted proxy.
    hops = [part.strip() for part in forwarded_for.split(",") if part.strip()]
    for hop in reversed(hops):
        try:
            ipaddress.ip_address(hop)
        except ValueError:
            continue
        if not _is_trusted_proxy(hop, trusted):
            return hop
    return peer_ip


def _resolve_storage_config(settings: Settings) -> Tuple[str, Dict[str, Any]]:
    raw_url = (settings.redis_url or "").strip()
    if not raw_url:
        return "memory://", {}

    if not raw_url.startswith(("redis://", "rediss://", "unix://")):
        if settings.is_production:
            raise ValueError(
                "Unsupported REDIS_URL scheme for rate limiter; expected redis://, rediss://, or unix://."
            )
        logger.warning("Ignoring invalid REDIS_URL scheme for rate limiter; using memory://.")
        return "memory://", {}

    try:
        parsed = urlparse(raw_url)
        if parsed.scheme in ("redis", "rediss"):
            if not parsed.hostname:
                raise ValueError("Missing hostname in REDIS_URL.")
            _ = parsed.port
        elif parsed.scheme == "unix":
            if not parsed.path:
                raise ValueError("Missing socket path in unix:// REDIS_URL.")
    except ValueError as exc:
        if settings.is_production:
            raise ValueError("Malformed REDIS_URL for rate limiter.") from exc
        logger.warning("Ignoring malformed REDIS_URL for rate limiter; using memory://.")
        return "memory://", {}

    use_tls = settings.redis_tls or raw_url.startswith("rediss://")
    if raw_url.startswith("unix://"):
        effective_url = f"redis+unix://{raw_url[7:]}"
    elif use_tls and raw_url.startswith("redis://"):
        effective_url = f"rediss://{raw_url[8:]}"
    else:
        effective_url = raw_url
    storage_options: Dict[str, Any] = {
        "socket_timeout": 2.0,
        "socket_connect_timeout": 2.0,
    }
    if use_tls:
        storage_options["ssl_cert_reqs"] = "required"
    return effective_url, storage_options


def _rpm(settings: Optional[Settings] = None) -> int:
    cfg = settings or get_settings()
    return max(1, int(cfg.rate_limit_requests_per_minute))


def default_rate_limit() -> str:
    return f"{_rpm()}/minute"


def auth_rate_limit() -> str:
    return f"{max(1, _rpm() // 6)}/minute"


def logout_rate_limit() -> str:
    return f"{max(1, _rpm() // 3)}/minute"


def ai_fallback_rate_limit() -> str:
    return f"{max(1, _rpm() // 4)}/minute"


def build_limiter(settings: Optional[Settings] = None) -> Limiter:
    """Build the SlowAPI limiter with Redis storage when configured.

    Note: `in_memory_fallback_enabled=True` keeps rate limiting active during
    transient Redis outages, but `MemoryStorage` is per-process and does not
    provide globally consistent limits across multiple application instances.
    """
    cfg = settings or get_settings()
    storage_uri, storage_options = _resolve_storage_config(cfg)
    default_limit = f"{_rpm(cfg)}/minute"

    try:
        return Limiter(
            key_func=get_client_ip,
            default_limits=[default_limit],
            storage_uri=storage_uri,
            storage_options=storage_options,
            in_memory_fallback_enabled=True,
            swallow_errors=False,
            key_prefix="saksham_rl",
        )
    except Exception as exc:
        if cfg.is_production:
            logger.error("Failed to initialize rate limiter storage (%s).", type(exc).__name__)
            raise
        logger.warning(
            "Rate limiter Redis storage init failed (%s); falling back to memory://.",
            type(exc).__name__,
        )
        return Limiter(
            key_func=get_client_ip,
            default_limits=[default_limit],
            storage_uri="memory://",
            in_memory_fallback_enabled=True,
            swallow_errors=False,
            key_prefix="saksham_rl",
        )


def reset_rate_limiter_storage(target_limiter: Optional[Limiter] = None) -> None:
    """Clear rate limiter counters in primary and fallback storages (for test isolation)."""
    active = target_limiter or limiter
    for storage in (
        getattr(active, "_storage", None),
        getattr(active, "_fallback_storage", None),
    ):
        if storage is not None and hasattr(storage, "reset"):
            try:
                storage.reset()
            except Exception:
                pass


limiter = build_limiter()
