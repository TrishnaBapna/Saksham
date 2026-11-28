"""
Protected role-validated API routes for Patient, Caregiver, Doctor, and Admin portals,
plus a rate-limited AI safe-fallback endpoint.
"""

from fastapi import APIRouter, Depends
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


@router.get("/patients/{patient_id}/summary")
async def get_patient_summary(
    patient_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
):
    verify_patient_access(user, patient_id)
    return {
        "patient_id": patient_id,
        "accessed_by_uid": user.uid,
        "accessed_by_role": user.role,
        "status": "authorized",
    }


@router.get("/caregiver/overview")
async def caregiver_overview(
    user: AuthenticatedUser = Depends(require_roles("caregiver", "admin")),
):
    return {"portal": "caregiver", "uid": user.uid, "role": user.role}


@router.get("/doctor/overview")
async def doctor_overview(
    user: AuthenticatedUser = Depends(require_roles("doctor", "admin")),
):
    return {"portal": "doctor", "uid": user.uid, "role": user.role}


@router.get("/admin/overview")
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
