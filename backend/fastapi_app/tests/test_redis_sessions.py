"""Phase 4 Redis & Session Architecture Security Tests."""

import time
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.redis_session import SessionStore, SessionStoreUnavailableError


class StatefulFakeRedis:
    """Simulates a real Redis server supporting ping, setex, get, and delete with TTL."""

    def __init__(self):
        self.kv = {}
        self.ttls = {}

    def ping(self):
        return True

    def setex(self, key: str, ttl: int, value: str):
        self.kv[key] = value
        self.ttls[key] = ttl

    def get(self, key: str):
        return self.kv.get(key)

    def delete(self, key: str):
        self.kv.pop(key, None)
        self.ttls.pop(key, None)


def test_redis_tls_configuration_and_crud_lifecycle():
    fake_redis = StatefulFakeRedis()
    settings = Settings(app_env="production", redis_url="rediss://demo-upstash.example.com:6379", redis_tls=False)
    store = SessionStore(settings=settings)

    with patch("redis.Redis.from_url", return_value=fake_redis) as from_url_mock:
        assert store.backend_mode == "redis"
        from_url_mock.assert_called_once()
        args, kwargs = from_url_mock.call_args
        assert args[0].startswith("rediss://")
        assert kwargs["ssl_cert_reqs"] == "required"

        sid, payload = store.create_session("patient-1", "patient", ttl_seconds=120)
        assert len(sid) >= 32
        assert payload["uid"] == "patient-1"
        assert "password" not in payload
        assert fake_redis.ttls[f"saksham:sid:{sid}"] == 120

        fetched = store.get_session(sid)
        assert fetched is not None
        assert fetched["uid"] == "patient-1"

        rotated = store.rotate_session(sid, ttl_seconds=120)
        assert rotated is not None
        sid2, _ = rotated
        assert sid2 != sid
        assert store.get_session(sid) is None
        assert store.get_session(sid2)["uid"] == "patient-1"

        store.delete_session(sid2)
        assert store.get_session(sid2) is None


def test_session_expiration_enforced():
    store = SessionStore(Settings(app_env="development", redis_url=""))
    sid, _ = store.create_session("uid-exp", "patient", ttl_seconds=1)
    # Force expiry timestamp into the past
    store._memory[sid]["expires_at"] = int(time.time()) - 5
    assert store.get_session(sid) is None


def test_production_fails_closed_when_redis_unavailable():
    prod_settings = Settings(app_env="production", redis_url="")
    store = SessionStore(settings=prod_settings)
    assert store.backend_mode == "unavailable"

    try:
        store.create_session("uid-prod", "patient")
        assert False, "Expected SessionStoreUnavailableError in production without Redis"
    except SessionStoreUnavailableError:
        pass

    # Unreachable Redis URL in production also fails closed
    unreachable_settings = Settings(app_env="production", redis_url="redis://127.0.0.1:6399")
    unreachable_store = SessionStore(settings=unreachable_settings)
    with patch("redis.Redis.from_url", side_effect=ConnectionError("Connection refused")):
        assert unreachable_store.backend_mode == "unavailable"
        try:
            unreachable_store.create_session("uid-prod", "patient")
            assert False, "Expected SessionStoreUnavailableError when Redis ping fails in production"
        except SessionStoreUnavailableError:
            pass


def test_session_fixation_prevention_rotation_and_logout_invalidation_endpoints():
    app = create_app()
    client = TestClient(app)
    headers = {"Authorization": "Bearer valid-mocked-firebase-id-token-1234567890"}

    with patch(
        "app.security.firebase_auth.verify_firebase_id_token",
        return_value={"uid": "patient-uid-1", "email": "patient@saksham.care"},
    ), patch(
        "app.security.firebase_auth.resolve_trusted_role",
        return_value=("patient", "verified", "Demo Patient"),
    ):
        # 1. Pre-seed an attacker-known session ID (fixation attempt)
        attacker_sid = "attacker_fixed_session_id_1234567890"
        client.cookies.set("saksham_sid", attacker_sid)
        login_res = client.post("/api/v1/auth/session", headers=headers)
        assert login_res.status_code == 200
        issued_sid = login_res.cookies.get("saksham_sid")
        assert issued_sid is not None
        assert issued_sid != attacker_sid

        # 2. Validate active session works
        val_res = client.get("/api/v1/auth/session/validate", headers=headers)
        assert val_res.status_code == 200
        assert val_res.json()["uid"] == "patient-uid-1"

        # 3. Rotate session issues a new SID and invalidates previous SID
        rot_res = client.post("/api/v1/auth/session/rotate", headers=headers)
        assert rot_res.status_code == 200
        rotated_sid = rot_res.cookies.get("saksham_sid")
        assert rotated_sid is not None
        assert rotated_sid != issued_sid

        # 4. Logout invalidates session so validation fails with 401
        logout_res = client.post("/api/v1/auth/logout")
        assert logout_res.status_code == 200
        # Re-sending old rotated SID must fail
        client.cookies.set("saksham_sid", rotated_sid)
        after_logout = client.get("/api/v1/auth/session/validate", headers=headers)
        assert after_logout.status_code == 401
