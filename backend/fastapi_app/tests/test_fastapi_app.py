"""Comprehensive pytest suite for Saksham NeuroCare FastAPI backend."""

import re
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.main import create_app
from app.security.rate_limit import rate_limiter
from app.services.redis_session import SessionStore


app = create_app()
client = TestClient(app)


def test_health_endpoint_and_security_headers():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["spark_free_compatible"] is True
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert "default-src 'none'" in res.headers["Content-Security-Policy"]


def test_unauthenticated_requests_rejected_401():
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.post("/api/v1/auth/session").status_code == 401
    assert client.get("/api/v1/admin/overview").status_code == 401
    assert client.get("/api/v1/patients/patient-123/summary").status_code == 401


def test_forged_or_malformed_token_rejected():
    res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer short-fake"},
    )
    assert res.status_code == 401


def test_role_based_access_control_enforced():
    # Mock Firebase Admin token verification & role resolution
    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1", "email": "patient@saksham.care"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        # Patient cannot access admin or doctor or another patient's records
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        assert client.get("/api/v1/admin/overview", headers=headers).status_code == 403
        assert client.get("/api/v1/doctor/overview", headers=headers).status_code == 403
        assert client.get("/api/v1/caregiver/overview", headers=headers).status_code == 403
        assert client.get("/api/v1/patients/other-patient-uid/summary", headers=headers).status_code == 403
        # Patient CAN access own summary
        own = client.get("/api/v1/patients/patient-uid-1/summary", headers=headers)
        assert own.status_code == 200
        assert own.json()["accessed_by_role"] == "patient"


def test_hybrid_session_cookie_creation_rotation_and_logout():
    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1", "email": "patient@saksham.care"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        res = client.post("/api/v1/auth/session", headers=headers)
        assert res.status_code == 200
        assert res.json()["authenticated"] is True
        set_cookie = res.headers.get("set-cookie", "")
        assert "HttpOnly" in set_cookie
        assert "SameSite=lax" in set_cookie

        logout = client.post("/api/v1/auth/logout")
        assert logout.status_code == 200
        assert logout.json()["logged_out"] is True


def test_session_store_rotation_and_expiry():
    store = SessionStore()
    sid1, data = store.create_session("uid-1", "patient", ttl_seconds=60)
    assert data["uid"] == "uid-1"
    assert "password" not in data

    rotated = store.rotate_session(sid1, ttl_seconds=60)
    assert rotated is not None
    sid2, data2 = rotated
    assert sid2 != sid1
    assert store.get_session(sid1) is None
    assert store.get_session(sid2)["uid"] == "uid-1"

    store.delete_session(sid2)
    assert store.get_session(sid2) is None


def test_jinja2_ssr_pages_generate_unique_per_response_csp_nonces():
    r1 = client.get("/ssr/access")
    r2 = client.get("/ssr/access")
    assert r1.status_code == 200
    assert r2.status_code == 200

    csp1 = r1.headers["Content-Security-Policy"]
    csp2 = r2.headers["Content-Security-Policy"]
    m1 = re.search(r"'nonce-([^']+)'", csp1)
    m2 = re.search(r"'nonce-([^']+)'", csp2)
    assert m1 and m2
    nonce1, nonce2 = m1.group(1), m2.group(1)
    assert nonce1 != nonce2
    assert f'nonce="{nonce1}"' in r1.text
    assert f'nonce="{nonce2}"' in r2.text
    assert "Continue as Patient (Default)" in r1.text

    r_fallback = client.get("/ssr/fallback")
    assert r_fallback.status_code == 200
    assert "You Are in a Safe Space" in r_fallback.text


def test_ai_safe_fallback_and_emergency_escalation():
    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        normal = client.post("/api/v1/ai/fallback", json={"message": "hello"}, headers=headers)
        assert normal.status_code == 200
        assert normal.json()["is_emergency"] is False

        emerg = client.post("/api/v1/ai/fallback", json={"message": "I have chest pain"}, headers=headers)
        assert emerg.status_code == 200
        assert emerg.json()["is_emergency"] is True
        assert "112" in emerg.json()["reply"]


def test_rate_limiter_enforces_429():
    rate_limiter.reset()
    rate_limiter.max_requests = 3
    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        for _ in range(3):
            assert client.post("/api/v1/ai/fallback", json={"message": "hi"}, headers=headers).status_code == 200
        assert client.post("/api/v1/ai/fallback", json={"message": "hi"}, headers=headers).status_code == 429
    rate_limiter.max_requests = 60
    rate_limiter.reset()
