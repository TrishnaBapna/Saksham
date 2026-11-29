"""
Protected role-validated API routes for Patient, Caregiver, Doctor, and Admin portals,
plus a rate-limited AI safe-fallback endpoint.
"""

from fastapi import APIRouter, Depends, Path, Request
from pydantic import BaseModel, ConfigDict, Field

from ..rate_limit import ai_fallback_rate_limit, default_rate_limit, limiter
from ..security.firebase_auth import (
    AuthenticatedUser,
    get_current_user,
    require_roles,
    verify_patient_access,
)
from ..services.ai_gateway import evaluate_safe_fallback

router = APIRouter(prefix="/api/v1", tags=["portals"])


class SafeFallbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=500)
    language: str = Field(default="en", min_length=2, max_length=8, pattern=r"^[a-z]{2,3}$")


class PatientSummaryResponse(BaseModel):
    patient_id: str
    accessed_by_uid: str
    accessed_by_role: str
    status: str


class PortalOverviewResponse(BaseModel):
    portal: str
    uid: str
    role: str


class SafeFallbackResponse(BaseModel):
    reply: str
    is_emergency: bool
    source: str
    language: str
    latency_ms: float
    uid: str


@router.get("/patients/{patient_id}/summary", response_model=PatientSummaryResponse)
@limiter.limit(default_rate_limit)
async def get_patient_summary(
    request: Request,
    patient_id: str = Path(..., min_length=3, max_length=128, pattern=r"^[A-Za-z0-9_-]+$"),
    user: AuthenticatedUser = Depends(get_current_user),
):
    verify_patient_access(user, patient_id)
    return PatientSummaryResponse(
        patient_id=patient_id,
        accessed_by_uid=user.uid,
        accessed_by_role=user.role,
        status="authorized",
    )


@router.get("/patient/overview", response_model=PortalOverviewResponse)
@limiter.limit(default_rate_limit)
async def patient_overview(
    request: Request,
    user: AuthenticatedUser = Depends(require_roles("patient", "admin")),
):
    return PortalOverviewResponse(portal="patient", uid=user.uid, role=user.role)


@router.get("/caregiver/overview", response_model=PortalOverviewResponse)
@limiter.limit(default_rate_limit)
async def caregiver_overview(
    request: Request,
    user: AuthenticatedUser = Depends(require_roles("caregiver", "admin")),
):
    return PortalOverviewResponse(portal="caregiver", uid=user.uid, role=user.role)


@router.get("/doctor/overview", response_model=PortalOverviewResponse)
@limiter.limit(default_rate_limit)
async def doctor_overview(
    request: Request,
    user: AuthenticatedUser = Depends(require_roles("doctor", "admin")),
):
    return PortalOverviewResponse(portal="doctor", uid=user.uid, role=user.role)


@router.get("/admin/overview", response_model=PortalOverviewResponse)
@limiter.limit(default_rate_limit)
async def admin_overview(
    request: Request,
    user: AuthenticatedUser = Depends(require_roles("admin")),
):
    return PortalOverviewResponse(portal="admin", uid=user.uid, role=user.role)


@router.post("/ai/fallback", response_model=SafeFallbackResponse)
@limiter.limit(ai_fallback_rate_limit)
async def ai_safe_fallback(
    request: Request,
    payload: SafeFallbackRequest,
    user: AuthenticatedUser = Depends(get_current_user),
):
    result = evaluate_safe_fallback(payload.message, payload.language)
    result["uid"] = user.uid
    return SafeFallbackResponse(**result)
