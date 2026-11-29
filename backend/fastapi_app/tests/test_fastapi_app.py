"""Comprehensive pytest suite for Saksham NeuroCare FastAPI backend (Phase 2)."""

import re
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import create_app
from app.rate_limit import build_limiter, get_client_ip, limiter, reset_rate_limiter_storage
from app.security.abuse_guard import abuse_guard
from app.services.redis_session import SessionStore


app = create_app()
client = TestClient(app)


@pytest.fixture(autouse=True)
def _isolate_security_state():
    abuse_guard.reset()
    reset_rate_limiter_storage()
    yield
    abuse_guard.reset()
    reset_rate_limiter_storage()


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
    assert client.get("/api/v1/patient/overview").status_code == 401
    assert client.get("/api/v1/caregiver/overview").status_code == 401
    assert client.get("/api/v1/doctor/overview").status_code == 401
    assert client.get("/api/v1/admin/overview").status_code == 401
    assert client.get("/api/v1/patients/patient-123/summary").status_code == 401


def test_forged_expired_or_revoked_tokens_rejected():
    res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer short-fake"},
    )
    assert res.status_code == 401

    # Simulate Firebase Admin SDK rejecting an expired or revoked token
    with patch("app.security.firebase_auth.init_firebase_admin", return_value=True), patch(
        "firebase_admin.auth.verify_id_token",
        side_effect=Exception("Token revoked or expired"),
    ):
        revoked_res = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer valid-length-revoked-or-expired-token-123456"},
        )
        assert revoked_res.status_code == 401
        assert "Token revoked" not in revoked_res.json()["detail"]


def test_role_based_access_control_all_four_roles_and_no_frontend_trust():
    role_matrix = [
        ("patient", {"patient": 200, "caregiver": 403, "doctor": 403, "admin": 403}),
        ("caregiver", {"patient": 403, "caregiver": 200, "doctor": 403, "admin": 403}),
        ("doctor", {"patient": 403, "caregiver": 403, "doctor": 200, "admin": 403}),
        ("admin", {"patient": 200, "caregiver": 200, "doctor": 200, "admin": 200}),
    ]

    for actual_role, expected in role_matrix:
        with patch(
            "app.security.firebase_auth.verify_firebase_id_token",
            return_value={"uid": f"{actual_role}-uid-1", "email": f"{actual_role}@saksham.care"},
        ), patch(
            "app.security.firebase_auth.resolve_trusted_role",
            return_value=(actual_role, "verified", f"Demo {actual_role}"),
        ):
            # Even if attacker sends spoofed X-User-Role: admin header, server ignores it
            headers = {
                "Authorization": "Bearer valid-mocked-firebase-id-token-1234567890",
                "X-User-Role": "admin",
            }
            assert client.get("/api/v1/patient/overview", headers=headers).status_code == expected["patient"]
            assert client.get("/api/v1/caregiver/overview", headers=headers).status_code == expected["caregiver"]
            assert client.get("/api/v1/doctor/overview", headers=headers).status_code == expected["doctor"]
            assert client.get("/api/v1/admin/overview", headers=headers).status_code == expected["admin"]


def test_relationship_authorization_for_patient_caregiver_and_doctor():
    # 1. Patient horizontal privilege escalation blocked
    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        assert client.get("/api/v1/patients/other-patient-uid/summary", headers=headers).status_code == 403
        own = client.get("/api/v1/patients/patient-uid-1/summary", headers=headers)
        assert own.status_code == 200
        assert own.json()["accessed_by_role"] == "patient"
        # Invalid patient_id rejected by FastAPI Path validation
        assert client.get("/api/v1/patients/bad$id/summary", headers=headers).status_code == 422

    # 2. Caregiver active relationship allowed, unassigned patient blocked
    def fake_db_for_caregiver(active_target: str):
        db = MagicMock()

        def collection_side_effect(name: str):
            col = MagicMock()

            def doc_side_effect(doc_id: str):
                doc_ref = MagicMock()
                if name == "relationships" and doc_id == f"caregiver-uid-1_{active_target}":
                    doc_ref.get.return_value = SimpleNamespace(exists=True, to_dict=lambda: {"status": "active"})
                else:
                    doc_ref.get.return_value = SimpleNamespace(exists=False, to_dict=lambda: {})
                return doc_ref

            col.document.side_effect = doc_side_effect
            col.where.return_value.where.return_value.where.return_value.limit.return_value.get.return_value = []
            return col

        db.collection.side_effect = collection_side_effect
        return db

    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "caregiver-uid-1"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("caregiver", "verified", "Demo Caregiver"),
    ), patch(
        "app.security.firebase_auth.get_firestore_client",
        return_value=fake_db_for_caregiver("patient-uid-1"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        assert client.get("/api/v1/patients/patient-uid-1/summary", headers=headers).status_code == 200
        assert client.get("/api/v1/patients/unassigned-patient/summary", headers=headers).status_code == 403

    # 3. Doctor active assignment allowed, unassigned blocked
    def fake_db_for_doctor(active_target: str):
        db = MagicMock()

        def collection_side_effect(name: str):
            col = MagicMock()

            def doc_side_effect(doc_id: str):
                doc_ref = MagicMock()
                if name == "doctorAssignments" and doc_id == f"doctor-uid-1_{active_target}":
                    doc_ref.get.return_value = SimpleNamespace(exists=True, to_dict=lambda: {"status": "active"})
                else:
                    doc_ref.get.return_value = SimpleNamespace(exists=False, to_dict=lambda: {})
                return doc_ref

            col.document.side_effect = doc_side_effect
            col.where.return_value.where.return_value.where.return_value.limit.return_value.get.return_value = []
            return col

        db.collection.side_effect = collection_side_effect
        return db

    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "doctor-uid-1"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("doctor", "verified", "Demo Doctor"),
    ), patch(
        "app.security.firebase_auth.get_firestore_client",
        return_value=fake_db_for_doctor("patient-uid-1"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        assert client.get("/api/v1/patients/patient-uid-1/summary", headers=headers).status_code == 200
        assert client.get("/api/v1/patients/unassigned-patient/summary", headers=headers).status_code == 403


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
    sid2, _ = rotated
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
    assert len(nonce1) >= 16
    assert f'<style nonce="{nonce1}">' in r1.text
    assert f'<script nonce="{nonce1}">' in r1.text
    assert f'<style nonce="{nonce2}">' in r2.text
    assert f'<script nonce="{nonce2}">' in r2.text
    assert "unsafe-eval" not in csp1
    assert "unsafe-inline" not in csp1
    assert "object-src 'none'" in csp1
    assert "frame-ancestors 'none'" in csp1
    assert r1.headers["Strict-Transport-Security"] == "max-age=31536000; includeSubDomains"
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
    settings = get_settings()
    orig_rpm = settings.rate_limit_requests_per_minute
    settings.rate_limit_requests_per_minute = 12  # ai_fallback=3/min, auth=2/min, default=12/min
    reset_rate_limiter_storage()
    try:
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
            exceeded = client.post("/api/v1/ai/fallback", json={"message": "hi"}, headers=headers)
            assert exceeded.status_code == 429
            assert "Rate limit exceeded" in exceeded.text
    finally:
        settings.rate_limit_requests_per_minute = orig_rpm
        reset_rate_limiter_storage()


def test_slowapi_app_state_and_health_exemption():
    assert app.state.limiter is limiter
    reset_rate_limiter_storage()
    # /health must remain exempt even across many rapid requests
    for _ in range(70):
        assert client.get("/health").status_code == 200


def test_slowapi_auth_and_patient_routes_protected_and_isolated_by_ip():
    settings = get_settings()
    orig_rpm = settings.rate_limit_requests_per_minute
    settings.rate_limit_requests_per_minute = 12  # auth=2/min, default=12/min
    reset_rate_limiter_storage()
    try:
        with patch(
            "app.security.firebase_auth.verify_firebase_id_token",
            return_value={"uid": "patient-uid-1", "email": "patient@saksham.care"},
        ), patch(
            "app.security.firebase_auth.resolve_trusted_role",
            return_value=("patient", "verified", "Demo Patient"),
        ):
            headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
            # Auth session creation has stricter limit (2/min when rpm=12)
            with patch("app.rate_limit.get_remote_address", return_value="198.51.100.1"):
                assert client.post("/api/v1/auth/session", headers=headers).status_code == 200
                assert client.post("/api/v1/auth/session", headers=headers).status_code == 200
                assert client.post("/api/v1/auth/session", headers=headers).status_code == 429

            # Independent client IP is not affected by first IP's limit
            with patch("app.rate_limit.get_remote_address", return_value="198.51.100.2"):
                assert client.post("/api/v1/auth/session", headers=headers).status_code == 200

            # Patient overview route uses default limit (12/min when rpm=12)
            with patch("app.rate_limit.get_remote_address", return_value="198.51.100.3"):
                for _ in range(12):
                    assert client.get("/api/v1/patient/overview", headers=headers).status_code == 200
                assert client.get("/api/v1/patient/overview", headers=headers).status_code == 429
    finally:
        settings.rate_limit_requests_per_minute = orig_rpm
        reset_rate_limiter_storage()


def test_slowapi_proxy_header_trust_and_redis_fallback():
    settings = get_settings()
    orig_trusted = settings.trusted_proxy_ips
    try:
        # Without trusted_proxy_ips, arbitrary X-Forwarded-For is ignored
        settings.trusted_proxy_ips = ""
        fake_req = SimpleNamespace(
            client=SimpleNamespace(host="198.51.100.50"),
            headers={"x-forwarded-for": "203.0.113.99"},
        )
        assert get_client_ip(fake_req) == "198.51.100.50"

        # With explicit trusted proxy configured, rightmost untrusted hop is used
        settings.trusted_proxy_ips = "10.0.0.0/8"
        proxied_req = SimpleNamespace(
            client=SimpleNamespace(host="10.0.0.5"),
            headers={"x-forwarded-for": "203.0.113.77, 10.0.0.2"},
        )
        assert get_client_ip(proxied_req) == "203.0.113.77"
    finally:
        settings.trusted_proxy_ips = orig_trusted

    # Configured Redis URL uses RedisStorage with in-memory fallback enabled
    redis_limiter = build_limiter(
        Settings(redis_url="redis://127.0.0.1:6399/0", rate_limit_requests_per_minute=60)
    )
    assert redis_limiter._in_memory_fallback_enabled is True
    assert redis_limiter._fallback_storage is not None
    assert "RedisStorage" in type(redis_limiter._storage).__name__


def test_slowapi_redis_url_validation_tls_and_dev_fallback():
    # Unsupported or malformed REDIS_URL in production must fail startup
    with pytest.raises(ValueError, match="Unsupported REDIS_URL scheme"):
        build_limiter(Settings(app_env="production", redis_url="http://localhost:6379/0"))

    with pytest.raises(ValueError, match="Malformed REDIS_URL"):
        build_limiter(Settings(app_env="production", redis_url="redis:///0"))

    # Valid redis://, rediss://, and unix:// schemes remain accepted in production
    tls_limiter = build_limiter(
        Settings(app_env="production", redis_url="redis://127.0.0.1:6399/0", redis_tls=True)
    )
    assert tls_limiter._storage_uri == "rediss://127.0.0.1:6399/0"
    assert tls_limiter._storage_options.get("ssl_cert_reqs") == "required"
    assert tls_limiter._in_memory_fallback_enabled is True

    rediss_limiter = build_limiter(
        Settings(app_env="production", redis_url="rediss://127.0.0.1:6399/0")
    )
    assert rediss_limiter._storage_options.get("ssl_cert_reqs") == "required"

    unix_limiter = build_limiter(
        Settings(app_env="production", redis_url="unix:///tmp/saksham-redis.sock")
    )
    assert unix_limiter._storage_uri == "redis+unix:///tmp/saksham-redis.sock"

    # Development mode falls back safely to MemoryStorage for empty/unsupported/malformed URLs
    for dev_url in ("", "http://localhost:6379/0", "redis:///0"):
        dev_limiter = build_limiter(Settings(app_env="development", redis_url=dev_url))
        assert "MemoryStorage" in type(dev_limiter._storage).__name__


def test_pydantic_rejects_unexpected_fields_and_invalid_language():
    abuse_guard.reset()
    reset_rate_limiter_storage()
    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}
        # Unexpected extra field (e.g. role escalation attempt in body) rejected by ConfigDict(extra="forbid")
        extra_res = client.post(
            "/api/v1/ai/fallback",
            json={"message": "hello", "language": "en", "role": "admin"},
            headers=headers,
        )
        assert extra_res.status_code == 422

        # Invalid language format rejected by pattern constraint
        bad_lang_res = client.post(
            "/api/v1/ai/fallback",
            json={"message": "hello", "language": "EN-US!"},
            headers=headers,
        )
        assert bad_lang_res.status_code == 422
    reset_rate_limiter_storage()


def test_temporary_ip_abuse_guard_cooldown_expiry_and_health_exemption():
    settings = get_settings()
    orig_threshold = settings.abuse_failure_threshold
    orig_ban = settings.abuse_ban_seconds
    settings.abuse_failure_threshold = 3
    settings.abuse_ban_seconds = 60
    abuse_guard.reset()
    reset_rate_limiter_storage()
    try:
        # Repeated 401/403 probing from one IP triggers temporary 429 cooldown
        with patch("app.security.abuse_guard.get_client_ip", return_value="198.51.100.88"):
            for _ in range(3):
                assert client.get("/api/v1/admin/overview").status_code == 401
            blocked = client.get("/api/v1/admin/overview")
            assert blocked.status_code == 429
            assert "Retry-After" in blocked.headers
            # /health remains exempt even when IP is in temporary cooldown
            assert client.get("/health").status_code == 200

        # Legitimate user on another IP is unaffected
        with patch("app.security.abuse_guard.get_client_ip", return_value="198.51.100.89"):
            assert client.get("/api/v1/admin/overview").status_code == 401

        # Expiry / recovery clears temporary ban
        abuse_guard._bans["198.51.100.88"] = 0.0
        with patch("app.security.abuse_guard.get_client_ip", return_value="198.51.100.88"):
            assert client.get("/api/v1/admin/overview").status_code == 401
    finally:
        settings.abuse_failure_threshold = orig_threshold
        settings.abuse_ban_seconds = orig_ban
        abuse_guard.reset()
        reset_rate_limiter_storage()


def test_firebase_admin_unavailable_fails_closed_503():
    abuse_guard.reset()
    with patch("app.security.firebase_auth.init_firebase_admin", return_value=False):
        res = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer valid-length-token-12345678901234567890"},
        )
        assert res.status_code == 503
    abuse_guard.reset()
