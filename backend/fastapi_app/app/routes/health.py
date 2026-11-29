"""Health and capability inspection endpoints."""

from fastapi import APIRouter, Request
from pydantic import BaseModel
from ..config import get_settings
from ..rate_limit import limiter
from ..services.redis_session import session_store

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    service: str
    environment: str
    session_backend: str
    spark_free_compatible: bool


@router.get("/health", response_model=HealthResponse)
@limiter.exempt
async def health_check(request: Request):
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        environment=settings.app_env,
        session_backend=session_store.backend_mode,
        spark_free_compatible=True,
    )
