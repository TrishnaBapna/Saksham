"""Health and capability inspection endpoints."""

from fastapi import APIRouter
from ..config import get_settings
from ..services.redis_session import session_store

router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "session_backend": session_store.backend_mode,
        "spark_free_compatible": True,
    }
