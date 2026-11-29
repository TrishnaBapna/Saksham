"""
Hybrid Authentication & Session endpoints.

Separation of responsibilities:
- Firebase Authentication: identity provider
- Firebase ID token: cryptographic identity verification
- FastAPI: backend authorization & API validation
- Redis: server-side session storage (when configured; fails closed in production if unavailable)
- Firestore: application data & trusted role/relationship source
"""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel

from ..config import get_settings
from ..rate_limit import auth_rate_limit, default_rate_limit, limiter, logout_rate_limit
from ..security.firebase_auth import AuthenticatedUser, get_current_user
from ..services.redis_session import SessionStoreUnavailableError, session_store

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class SessionResponse(BaseModel):
    authenticated: bool
    uid: str
    role: str
    status: str
    session_backend: str


class LogoutResponse(BaseModel):
    logged_out: bool


def _set_session_cookie(response: Response, sid: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=settings.session_cookie_name,
        value=sid,
        httponly=True,
        secure=settings.session_cookie_secure or settings.is_production,
        samesite="lax",
        max_age=settings.session_ttl_seconds,
        path="/",
    )


@router.post("/session", response_model=SessionResponse)
@limiter.limit(auth_rate_limit)
async def create_hybrid_session(
    request: Request,
    response: Response,
    user: AuthenticatedUser = Depends(get_current_user),
):
    settings = get_settings()
    # Prevent session fixation: always invalidate any pre-existing session ID on new login
    prior_sid = request.cookies.get(settings.session_cookie_name)
    if prior_sid:
        session_store.delete_session(prior_sid)

    try:
        sid, _ = session_store.create_session(uid=user.uid, role=user.role)
    except SessionStoreUnavailableError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server-side session storage is unavailable.",
        )

    _set_session_cookie(response, sid)
    return SessionResponse(
        authenticated=True,
        uid=user.uid,
        role=user.role,
        status=user.status,
        session_backend=session_store.backend_mode,
    )


@router.post("/session/rotate", response_model=SessionResponse)
@limiter.limit(auth_rate_limit)
async def rotate_hybrid_session(
    request: Request,
    response: Response,
    user: AuthenticatedUser = Depends(get_current_user),
):
    settings = get_settings()
    old_sid = request.cookies.get(settings.session_cookie_name)
    if not old_sid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Active session cookie is required for rotation.",
        )
    try:
        existing = session_store.get_session(old_sid)
        if not existing or existing.get("uid") != user.uid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session is invalid or does not match authenticated user.",
            )
        session_store.delete_session(old_sid)
        new_sid, _ = session_store.create_session(uid=user.uid, role=user.role)
    except SessionStoreUnavailableError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server-side session storage is unavailable.",
        )

    _set_session_cookie(response, new_sid)
    return SessionResponse(
        authenticated=True,
        uid=user.uid,
        role=user.role,
        status=user.status,
        session_backend=session_store.backend_mode,
    )


@router.get("/session/validate", response_model=SessionResponse)
@limiter.limit(default_rate_limit)
async def validate_hybrid_session(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    settings = get_settings()
    sid = request.cookies.get(settings.session_cookie_name)
    if not sid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing server-side session cookie.",
        )
    try:
        session_data = session_store.get_session(sid)
    except SessionStoreUnavailableError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server-side session storage is unavailable.",
        )

    if not session_data or session_data.get("uid") != user.uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired, invalidated, or mismatched.",
        )

    return SessionResponse(
        authenticated=True,
        uid=user.uid,
        role=user.role,
        status=user.status,
        session_backend=session_store.backend_mode,
    )


@router.get("/me", response_model=SessionResponse)
@limiter.limit(default_rate_limit)
async def get_authenticated_me(
    request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
):
    return SessionResponse(
        authenticated=True,
        uid=user.uid,
        role=user.role,
        status=user.status,
        session_backend=session_store.backend_mode,
    )


@router.post("/logout", response_model=LogoutResponse)
@limiter.limit(logout_rate_limit)
async def logout_hybrid_session(request: Request, response: Response):
    settings = get_settings()
    sid = request.cookies.get(settings.session_cookie_name)
    if sid:
        session_store.delete_session(sid)
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    return LogoutResponse(logged_out=True)
