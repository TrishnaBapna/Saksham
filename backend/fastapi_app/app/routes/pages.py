"""
Selective Jinja2 Server-Rendered Pages.
Used ONLY where server-generated per-response CSP nonces and zero-JS fallback improve
security or reliability (assisted access landing & offline care fallback).
All rich interactive dashboards, games, and Asha remain in React.
"""

from pathlib import Path
from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

from ..rate_limit import default_rate_limit, limiter

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

router = APIRouter(prefix="/ssr", tags=["ssr"])


@router.get("/access", response_class=HTMLResponse)
@limiter.limit(default_rate_limit)
async def ssr_assisted_access(request: Request):
    nonce = getattr(request.state, "csp_nonce", "")
    return templates.TemplateResponse(
        request=request,
        name="access_portal.html",
        context={
            "csp_nonce": nonce,
            "app_url": "https://saksham-d3b71.web.app/login",
        },
    )


@router.get("/fallback", response_class=HTMLResponse)
@limiter.limit(default_rate_limit)
async def ssr_care_fallback(request: Request):
    nonce = getattr(request.state, "csp_nonce", "")
    return templates.TemplateResponse(
        request=request,
        name="offline_fallback.html",
        context={
            "csp_nonce": nonce,
            "app_url": "https://saksham-d3b71.web.app/patient",
        },
    )
