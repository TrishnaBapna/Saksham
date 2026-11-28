"""Per-response cryptographic CSP nonce generation and HTTP security headers."""

import secrets
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response


def generate_csp_nonce() -> str:
    """Generate a fresh 128-bit cryptographic nonce per HTTP response."""
    return secrets.token_urlsafe(16)


def build_csp_header(nonce: str, is_ssr_page: bool = False) -> str:
    """
    Build a strict Content-Security-Policy header.
    - For Jinja2 SSR pages: uses per-response `'nonce-<nonce>'` for scripts and styles.
    - For JSON API responses: locks down everything with `default-src 'none'`.
    """
    if not is_ssr_page:
        return (
            "default-src 'none'; "
            "frame-ancestors 'none'; "
            "base-uri 'none'; "
            "form-action 'none'"
        )

    return (
        "default-src 'self'; "
        f"script-src 'self' 'nonce-{nonce}'; "
        f"style-src 'self' 'nonce-{nonce}'; "
        "img-src 'self' data:; "
        "font-src 'self'; "
        "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com; "
        "object-src 'none'; "
        "base-uri 'self'; "
        "frame-ancestors 'none'; "
        "form-action 'self'"
    )


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach per-response CSP nonce and hardened security headers."""

    async def dispatch(self, request: Request, call_next) -> Response:
        nonce = generate_csp_nonce()
        request.state.csp_nonce = nonce

        response: Response = await call_next(request)
        content_type = response.headers.get("content-type", "")
        is_html = "text/html" in content_type.lower()

        response.headers["Content-Security-Policy"] = build_csp_header(nonce, is_ssr_page=is_html)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(self), microphone=(self), camera=()"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Cache-Control"] = "no-store" if request.url.path.startswith("/api/") else "no-cache"
        return response
