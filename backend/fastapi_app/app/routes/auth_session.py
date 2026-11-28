"""
Hybrid Authentication & Session endpoints.

Flow:
1. Frontend authenticates with Firebase Auth and obtains a Firebase ID Token.
2. Frontend POSTs Bearer ID token to `/api/v1/auth/session`.
3. FastAPI verifies the ID token with Firebase Admin SDK, resolves trusted role from
   custom claims / Firestore `users/{uid}`, and issues an HttpOnly/SameSite session cookie.
4. Logout invalidates the server-side session and clears the cookie.
"""

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel

from ..config import get_settings
from ..security.firebase_auth import AuthenticatedUser, get_current_user
from ..security.rate_limit import enforce_rate_limit
from ..services.redis_session import session_store

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class SessionResponse(BaseModel):
    authenticated: bool
    uid: str
    role: str
    status: str
    session_backend: str


@router.post("/session", response_model=SessionResponse, dependencies=[Depends(enforce_rate_limit)])
async def create_hybrid_session(
    response: Response,
    user: AuthenticatedUser = Depends(get_current_user),
):
    settings = get_settings()
    sid, _ = session_store.create_session(uid=user.uid, role=user.role)
    response.set_cookie(
        key=settings.session_cookie_name,
        value=sid,
        httponly=True,
        secure=settings.session_cookie_secure or settings.is_production,
        samesite="lax",
        max_age=settings.session_ttl_seconds,
        path="/",
    )
    return SessionResponse(
        authenticated=True,
        uid=user.uid,
        role=user.role,
        status=user.status,
        session_backend=session_store.backend_mode,
    )


@router.get("/me", response_model=SessionResponse)
async def get_authenticated_me(user: AuthenticatedUser = Depends(get_current_user)):
    return SessionResponse(
        authenticated=True,
        uid=user.uid,
        role=user.role,
        status=user.status,
        session_backend=session_store.backend_mode,
    )


@router.post("/logout")
async def logout_hybrid_session(request: Request, response: Response):
    settings = get_settings()
    sid = request.cookies.get(settings.session_cookie_name)
    if sid:
        session_store.delete_session(sid)
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    return {"logged_out": True}
