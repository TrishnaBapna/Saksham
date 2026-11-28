"""
Protected role-validated API routes for Patient, Caregiver, Doctor, and Admin portals,
plus a rate-limited AI safe-fallback endpoint.
"""

from fastapi import APIRouter, Depends, Path
from pydantic import BaseModel, Field

from ..security.firebase_auth import (
    AuthenticatedUser,
    get_current_user,
    require_roles,
    verify_patient_access,
)
from ..security.rate_limit import enforce_rate_limit
from ..services.ai_gateway import evaluate_safe_fallback

router = APIRouter(prefix="/api/v1", tags=["portals"])


class SafeFallbackRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=500)
    language: str = Field(default="en", min_length=2, max_length=8)


@router.get("/patients/{patient_id}/summary", dependencies=[Depends(enforce_rate_limit)])
async def get_patient_summary(
    patient_id: str = Path(..., min_length=3, max_length=128, pattern=r"^[A-Za-z0-9_-]+$"),
    user: AuthenticatedUser = Depends(get_current_user),
):
    verify_patient_access(user, patient_id)
    return {
        "patient_id": patient_id,
        "accessed_by_uid": user.uid,
        "accessed_by_role": user.role,
        "status": "authorized",
    }


@router.get("/patient/overview", dependencies=[Depends(enforce_rate_limit)])
async def patient_overview(
    user: AuthenticatedUser = Depends(require_roles("patient", "admin")),
):
    return {"portal": "patient", "uid": user.uid, "role": user.role}


@router.get("/caregiver/overview", dependencies=[Depends(enforce_rate_limit)])
async def caregiver_overview(
    user: AuthenticatedUser = Depends(require_roles("caregiver", "admin")),
):
    return {"portal": "caregiver", "uid": user.uid, "role": user.role}


@router.get("/doctor/overview", dependencies=[Depends(enforce_rate_limit)])
async def doctor_overview(
    user: AuthenticatedUser = Depends(require_roles("doctor", "admin")),
):
    return {"portal": "doctor", "uid": user.uid, "role": user.role}


@router.get("/admin/overview", dependencies=[Depends(enforce_rate_limit)])
async def admin_overview(
    user: AuthenticatedUser = Depends(require_roles("admin")),
):
    return {"portal": "admin", "uid": user.uid, "role": user.role}


@router.post("/ai/fallback", dependencies=[Depends(enforce_rate_limit)])
async def ai_safe_fallback(
    payload: SafeFallbackRequest,
    user: AuthenticatedUser = Depends(get_current_user),
):
    result = evaluate_safe_fallback(payload.message, payload.language)
    result["uid"] = user.uid
    return result
