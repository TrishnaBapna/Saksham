"""FastAPI Application Entrypoint for Saksham NeuroCare Hybrid Backend."""

import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .routes import auth_session, health, pages, patient_api
from .security.csp import SecurityHeadersMiddleware
from .security.firebase_auth import init_firebase_admin

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        docs_url="/docs" if not settings.is_production else None,
        redoc_url=None,
    )

    # Hardened CSP & security headers middleware
    app.add_middleware(SecurityHeadersMiddleware)

    # Strict CORS allowlist
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    init_firebase_admin(settings)

    app.include_router(health.router)
    app.include_router(auth_session.router)
    app.include_router(patient_api.router)
    app.include_router(pages.router)

    return app


app = create_app()
