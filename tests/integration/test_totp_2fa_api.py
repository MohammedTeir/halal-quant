"""TOTP 2FA unit and API integration tests (stdlib RFC 6238 + hashed recovery codes)."""

import base64
import secrets

import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from apps.api.db import AuditRecord
from services.accounts.access import digest, locked, password_hash
from services.accounts.totp import (
    decrypt_secret,
    encrypt_secret,
    generate_secret,
    hotp,
    normalize_recovery_code,
    totp_step,
    verify_totp,
)
from services.notifications.models import AccessSession, RecoveryCode, User

PASSWORD = "a-long-test-password"
TEST_KEY = base64.urlsafe_b64encode(b"k" * 32).decode("ascii")


def test_totp_rfc6238_vector_and_encryption_roundtrip():
    # RFC 6238 Appendix B test vector (SHA-1, ASCII "12345678901234567890", T=59 -> step 1)
    rfc_secret = base64.b32encode(b"12345678901234567890").decode("ascii")
    assert hotp(rfc_secret, 1) == "287082"
    assert verify_totp(rfc_secret, "287082", now=59) == 1
    assert verify_totp(rfc_secret, "287082", last_step=1, now=59) is None

    secret = generate_secret()
    sealed = encrypt_secret(secret, TEST_KEY)
    assert secret not in sealed
    assert decrypt_secret(sealed, TEST_KEY) == secret
    tampered = sealed[:-1] + ("0" if sealed[-1] != "0" else "1")
    with pytest.raises(ValueError):
        decrypt_secret(tampered, TEST_KEY)
    with pytest.raises(ValueError):
        encrypt_secret(secret, "")
    with pytest.raises(ValueError):
        encrypt_secret(secret, base64.urlsafe_b64encode(b"short").decode("ascii"))


def _seed(client):
    sessions = sessionmaker(client.app.state.engine, expire_on_commit=False)
    with locked(sessions) as db:
        for uid, role in (("admin", "admin"), ("viewer", "viewer")):
            db.add(
                User(
                    id=uid,
                    email=f"{uid}@example.test",
                    password=password_hash(PASSWORD),
                    role=role,
                    enabled=True,
                )
            )
    return sessions


def _login(client, email="admin@example.test"):
    return client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})


class TestTotpWithoutKey:
    @pytest.fixture
    def api_overrides(self):
        return {"session_cookie_secure": False, "totp_encryption_key": ""}

    def test_setup_fails_closed_without_encryption_key(self, client):
        _seed(client)
        res = _login(client)
        assert res.status_code == 200
        csrf = {"X-CSRF-Token": res.json()["csrf"]}
        status = client.get("/api/v1/auth/totp/status")
        assert status.status_code == 200
        assert status.json()["configured"] is False
        assert status.json()["enabled"] is False
        setup = client.post("/api/v1/auth/totp/setup", headers=csrf, json={})
        assert setup.status_code == 503


class TestTotpOptionalRollout:
    @pytest.fixture
    def api_overrides(self):
        return {
            "session_cookie_secure": False,
            "totp_encryption_key": TEST_KEY,
            "totp_required": False,
        }

    def test_enroll_login_replay_recovery_regenerate_and_admin_reset(self, client):
        sessions = _seed(client)
        # Enroll viewer
        v_login = _login(client, "viewer@example.test")
        assert v_login.status_code == 200
        v_csrf = {"X-CSRF-Token": v_login.json()["csrf"]}

        setup = client.post("/api/v1/auth/totp/setup", headers=v_csrf, json={})
        assert setup.status_code == 200
        secret = setup.json()["secret"]
        assert setup.json()["otpauth_uri"].startswith("otpauth://totp/")

        # Secret must be encrypted at rest in DB
        with sessions() as db:
            row = db.get(User, "viewer")
            assert row.totp_pending_secret and secret not in row.totp_pending_secret
            assert row.totp_enabled is False

        # Wrong confirmation code is rejected and audit event is committed
        bad = client.post("/api/v1/auth/totp/confirm", headers=v_csrf, json={"code": "000000"})
        assert bad.status_code == 401
        with sessions() as db:
            actions = db.scalars(select(AuditRecord.action)).all()
            assert "account.totp_failed" in actions

        # Valid confirmation code enables 2FA and returns 10 single-use recovery codes
        step_now = totp_step()
        valid_code = hotp(secret, step_now)
        confirm = client.post(
            "/api/v1/auth/totp/confirm", headers=v_csrf, json={"code": valid_code}
        )
        assert confirm.status_code == 200
        codes = confirm.json()["recovery_codes"]
        assert len(codes) == 10 and len(set(codes)) == 10

        with sessions() as db:
            stored_rows = db.scalars(
                select(RecoveryCode).where(RecoveryCode.user_id == "viewer")
            ).all()
            assert len(stored_rows) == 10
            assert all(
                r.id == digest(normalize_recovery_code(c))
                for r, c in zip(stored_rows, codes, strict=True)
            )
            assert all(c not in r.id for r, c in zip(stored_rows, codes, strict=True))

        # Logout and verify password-only login issues NO session cookie
        client.post("/api/v1/auth/logout", headers=v_csrf)
        step1 = _login(client, "viewer@example.test")
        assert step1.status_code == 200
        assert step1.json()["requires_totp"] is True
        challenge = step1.json()["challenge"]
        assert client.get("/api/v1/dashboard/overview").status_code == 401

        # Replaying the exact same step used during enrollment is rejected
        replay = client.post(
            "/api/v1/auth/login/totp", json={"challenge": challenge, "code": valid_code}
        )
        assert replay.status_code == 401

        # Recovery code works (lowercase, dashes stripped) once and only once
        rec_input = normalize_recovery_code(codes[0]).lower()
        ok_rec = client.post(
            "/api/v1/auth/login/totp", json={"challenge": challenge, "code": rec_input}
        )
        assert ok_rec.status_code == 200
        assert ok_rec.json()["used_recovery"] is True
        assert ok_rec.json()["recovery_codes_remaining"] == 9
        v_csrf2 = {"X-CSRF-Token": ok_rec.json()["csrf"]}

        # Reuse of the same challenge or recovery code is rejected
        assert (
            client.post(
                "/api/v1/auth/login/totp", json={"challenge": challenge, "code": codes[0]}
            ).status_code
            == 401
        )
        client.post("/api/v1/auth/logout", headers=v_csrf2)
        step1b = _login(client, "viewer@example.test")
        ch2 = step1b.json()["challenge"]
        assert (
            client.post(
                "/api/v1/auth/login/totp", json={"challenge": ch2, "code": codes[0]}
            ).status_code
            == 401
        )

        # Next time step TOTP code works
        next_code = hotp(secret, step_now + 1)
        ok_totp = client.post("/api/v1/auth/login/totp", json={"challenge": ch2, "code": next_code})
        assert ok_totp.status_code == 200
        assert ok_totp.json()["used_recovery"] is False

        # Admin reset blocks self-reset and resets viewer (revoking sessions & clearing codes)
        client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": ok_totp.json()["csrf"]})
        a_login = _login(client, "admin@example.test")
        a_csrf = {"X-CSRF-Token": a_login.json()["csrf"]}
        assert (
            client.post("/api/v1/admin/users/admin/totp/reset", headers=a_csrf).status_code == 409
        )
        assert (
            client.post("/api/v1/admin/users/viewer/totp/reset", headers=a_csrf).status_code == 200
        )
        with sessions() as db:
            v = db.get(User, "viewer")
            assert v.totp_enabled is False and v.totp_secret is None
            assert not db.scalars(
                select(RecoveryCode).where(RecoveryCode.user_id == "viewer")
            ).all()
            assert not db.scalars(
                select(AccessSession).where(AccessSession.user_id == "viewer")
            ).all()
            # Audit log never contains secrets or raw recovery codes
            for rec in db.scalars(select(AuditRecord)).all():
                assert secret not in (rec.subject or "")
                assert rec.action.startswith("account.")


class TestTotpMandatory:
    @pytest.fixture
    def api_overrides(self):
        return {
            "session_cookie_secure": False,
            "totp_encryption_key": base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
            "totp_required": True,
        }

    def test_required_mode_forces_enrollment_before_session(self, client):
        _seed(client)
        res = _login(client, "admin@example.test")
        assert res.status_code == 200
        assert res.json()["requires_totp_setup"] is True
        ch = res.json()["challenge"]
        assert client.get("/api/v1/dashboard/overview").status_code == 401

        setup = client.post("/api/v1/auth/totp/setup", json={"challenge": ch})
        assert setup.status_code == 200
        code = hotp(setup.json()["secret"], totp_step())
        done = client.post("/api/v1/auth/totp/confirm", json={"challenge": ch, "code": code})
        assert done.status_code == 200
        assert len(done.json()["recovery_codes"]) == 10
        assert done.json()["user"]["totp_enabled"] is True
        assert client.get("/api/v1/dashboard/overview").status_code == 200
