"""
Firebase Admin SDK token verification and trusted Firestore role/relationship validation.

Security invariants:
- Never trust frontend-submitted role or UID headers alone.
- Verify Firebase ID tokens via Firebase Admin SDK (`auth.verify_id_token`).
- Resolve authoritative role from verified custom claims or Firestore `users/{uid}`.
- Verify caregiver/doctor access against `relationships` / `doctorAssignments` in Firestore.
"""

import json
import logging
from typing import Any, Callable, Dict, Literal, Optional
from fastapi import Depends, HTTPException, Request, status
from pydantic import BaseModel

from ..config import Settings, get_settings

logger = logging.getLogger("saksham.auth")

UserRole = Literal["patient", "caregiver", "doctor", "admin"]

_firebase_app = None
_firestore_client = None


class AuthenticatedUser(BaseModel):
    uid: str
    email: Optional[str] = None
    role: UserRole
    status: str = "verified"
    display_name: Optional[str] = None
    claims: Dict[str, Any] = {}


def init_firebase_admin(settings: Settings) -> bool:
    """Initialize Firebase Admin SDK safely if credentials or ADC are present."""
    global _firebase_app, _firestore_client
    if _firebase_app is not None:
        return True

    try:
        import firebase_admin
        from firebase_admin import credentials, firestore

        if firebase_admin._apps:
            _firebase_app = firebase_admin.get_app()
        elif settings.firebase_service_account_json:
            sa_info = json.loads(settings.firebase_service_account_json)
            cred = credentials.Certificate(sa_info)
            _firebase_app = firebase_admin.initialize_app(
                cred, {"projectId": settings.firebase_project_id}
            )
        elif settings.google_application_credentials:
            cred = credentials.Certificate(settings.google_application_credentials)
            _firebase_app = firebase_admin.initialize_app(
                cred, {"projectId": settings.firebase_project_id}
            )
        else:
            # Try Application Default Credentials; if unavailable, fail closed on token verify
            _firebase_app = firebase_admin.initialize_app(
                options={"projectId": settings.firebase_project_id}
            )
        _firestore_client = firestore.client(_firebase_app)
        return True
    except Exception as exc:
        logger.warning("Firebase Admin SDK not initialized (credential unavailable): %s", type(exc).__name__)
        return False


def get_firestore_client():
    return _firestore_client


def verify_firebase_id_token(id_token: str) -> Dict[str, Any]:
    """
    Verify a Firebase ID token using Firebase Admin SDK.
    Fails closed (HTTP 401/503) if token is invalid, expired, or Admin SDK is unavailable.
    """
    if not id_token or len(id_token) < 20:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or malformed authentication token.",
        )

    settings = get_settings()
    if not init_firebase_admin(settings):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication verification service unavailable (Admin SDK credentials not configured).",
        )

    try:
        from firebase_admin import auth

        decoded = auth.verify_id_token(id_token, check_revoked=True)
        return decoded
    except Exception as exc:
        logger.info("Rejected invalid/expired/revoked Firebase ID token: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked authentication token.",
        )


def resolve_trusted_role(uid: str, decoded_token: Dict[str, Any]) -> tuple[UserRole, str, Optional[str]]:
    """
    Resolve trusted role and account status from Firebase custom claims or Firestore `users/{uid}`.
    Never trusts client-submitted role headers or body fields.
    """
    claim_role = decoded_token.get("role")
    account_status = "verified"
    display_name = decoded_token.get("name")

    db = get_firestore_client()
    if db is not None:
        try:
            snap = db.collection("users").document(uid).get()
            if snap.exists:
                data = snap.to_dict() or {}
                fs_role = data.get("role")
                account_status = str(data.get("status") or "verified")
                display_name = data.get("displayName") or display_name
                if claim_role in ("patient", "caregiver", "doctor", "admin"):
                    return claim_role, account_status, display_name
                if fs_role in ("patient", "caregiver", "doctor", "admin"):
                    return fs_role, account_status, display_name
        except Exception as exc:
            logger.warning("Firestore user lookup failed for uid=%s: %s", uid[:6], type(exc).__name__)

    if claim_role in ("patient", "caregiver", "doctor", "admin"):
        return claim_role, account_status, display_name

    # Default least-privilege role when no elevated claim/profile exists
    return "patient", account_status, display_name


def extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


async def get_current_user(request: Request) -> AuthenticatedUser:
    """FastAPI dependency that verifies Bearer Firebase ID token and resolves trusted role."""
    token = extract_bearer_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization Bearer token is required.",
        )

    decoded = verify_firebase_id_token(token)
    uid = decoded.get("uid") or decoded.get("sub")
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated token is missing a valid user ID.",
        )

    role, account_status, display_name = resolve_trusted_role(uid, decoded)
    if account_status in ("pending", "suspended", "rejected"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account status '{account_status}' is not authorized for portal access.",
        )

    return AuthenticatedUser(
        uid=uid,
        email=decoded.get("email"),
        role=role,
        status=account_status,
        display_name=display_name,
        claims={k: v for k, v in decoded.items() if k in ("role", "email_verified")},
    )


def require_roles(*allowed_roles: UserRole) -> Callable:
    """FastAPI dependency factory enforcing strict server-side role authorization."""

    async def _role_guard(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' is not authorized to access this resource.",
            )
        return user

    return _role_guard


def verify_patient_access(actor: AuthenticatedUser, target_patient_id: str) -> None:
    """
    Verify that `actor` is authorized to access `target_patient_id`:
    - Patient: only their own UID
    - Admin: permitted for governance/support
    - Caregiver: must have an active `relationships/{caregiverUid}_{patientUid}` doc in Firestore
    - Doctor: must have an active `doctorAssignments/{doctorUid}_{patientUid}` doc in Firestore
    """
    if actor.role == "admin":
        return
    if actor.role == "patient":
        if actor.uid != target_patient_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Patients may only access their own records.",
            )
        return

    db = get_firestore_client()
    if db is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Relationship verification unavailable.",
        )

    collection_name = "relationships" if actor.role == "caregiver" else "doctorAssignments"
    actor_field = "caregiverId" if actor.role == "caregiver" else "doctorId"
    doc_id = f"{actor.uid}_{target_patient_id}"
    snap = db.collection(collection_name).document(doc_id).get()
    if snap.exists and (snap.to_dict() or {}).get("status") == "active":
        return

    # Fallback query if document used an auto-generated ID
    matches = (
        db.collection(collection_name)
        .where(actor_field, "==", actor.uid)
        .where("patientId", "==", target_patient_id)
        .where("status", "==", "active")
        .limit(1)
        .get()
    )
    if matches:
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You are not actively assigned to this patient.",
    )
