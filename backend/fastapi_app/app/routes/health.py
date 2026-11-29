"""Health and capability inspection endpoints."""

from fastapi import APIRouter, Request
from ..config import get_settings
from ..rate_limit import limiter
from ..services.redis_session import session_store

router = APIRouter(tags=["health"])


@router.get("/health")
@limiter.exempt
async def health_check(request: Request):
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "session_backend": session_store.backend_mode,
        "spark_free_compatible": True,
    }
