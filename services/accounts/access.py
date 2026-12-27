"""Invitation-only accounts and revocable server-side sessions."""

import hashlib
import hmac
import secrets
import time
from contextlib import contextmanager
from typing import Literal

from fastapi import Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update

from apps.api.db import AuditRecord, utcnow
from services.accounts.totp import (
    decrypt_secret,
    encrypt_secret,
    generate_recovery_codes,
    generate_secret,
    normalize_recovery_code,
    otpauth_uri,
    validate_encryption_key,
    verify_totp,
)
from services.notifications.models import (
    AccessSession,
    OneTimeToken,
    RecoveryCode,
    ServiceState,
    User,
)

ROLES = Literal["admin", "viewer", "reviewer", "operator", "broker_reader", "analyst"]
COOKIE = "hq_session"
TOTP_CHALLENGE_TTL = 300
TOTP_SETUP_TTL = 600


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(value):
    salt = secrets.token_hex(16)
    return salt + ":" + hashlib.scrypt(value.encode(), salt=salt.encode(), n=16384, r=8, p=1).hex()


def password_matches(value, stored):
    salt, expected = stored.split(":")
    actual = hashlib.scrypt(value.encode(), salt=salt.encode(), n=16384, r=8, p=1).hex()
    return hmac.compare_digest(actual, expected)


@contextmanager
def locked(sessions, name="access"):
    # A real write serializes SQLite too; SELECT FOR UPDATE alone does not.
    with sessions.begin() as db:
        result = db.execute(
            update(ServiceState).where(ServiceState.id == name).values(value=ServiceState.value)
        )
        if result.rowcount != 1:
            raise HTTPException(503, "Access/delivery lock migration required")
        yield db


def revoke(db, user_id):
    db.execute(delete(AccessSession).where(AccessSession.user_id == user_id))


def issue(db, user, kind, ttl):
    db.execute(
        delete(OneTimeToken).where(OneTimeToken.user_id == user.id, OneTimeToken.kind == kind)
    )
    raw = secrets.token_urlsafe(32)
    db.add(OneTimeToken(id=digest(raw), user_id=user.id, kind=kind, expires=int(time.time()) + ttl))
    return raw


def replace_recovery_codes(db, user_id: str) -> list[str]:
    db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user_id))
    codes = generate_recovery_codes()
    now = utcnow()
    for code in codes:
        db.add(
            RecoveryCode(
                id=digest(normalize_recovery_code(code)),
                user_id=user_id,
                used_at=None,
                created_at=now,
            )
        )
    return codes


def remaining_recovery_codes(db, user_id: str) -> int:
    return len(
        db.scalars(
            select(RecoveryCode.id).where(
                RecoveryCode.user_id == user_id, RecoveryCode.used_at.is_(None)
            )
        ).all()
    )


def user_view(user):
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "enabled": user.enabled,
        "totp_enabled": bool(user.totp_enabled),
    }


def _bump_rate_limit(db, prefix_name: str, keys: tuple[str, ...], limit: int = 20) -> bool:
    bucket = int(time.time()) // 900
    prefix = f"{prefix_name}:{bucket}:"
    db.execute(
        delete(ServiceState).where(
            ServiceState.id.like(f"{prefix_name}:%"), ~ServiceState.id.like(prefix + "%")
        )
    )
    blocked = False
    for key in keys:
        identity = prefix + digest(key)[:40]
        counter = db.get(ServiceState, identity)
        if counter is None:
            counter = ServiceState(id=identity, value=0)
            db.add(counter)
        counter.value += 1
        blocked |= counter.value > limit
        if blocked:
            break
    return blocked


def _create_session(db, response: Response, user, settings) -> str:
    raw, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    db.add(
        AccessSession(
            id=digest(raw),
            user_id=user.id,
            csrf=csrf,
            expires=int(time.time()) + settings.session_hours * 3600,
        )
    )
    response.set_cookie(
        COOKIE,
        raw,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="strict",
        max_age=settings.session_hours * 3600,
        path="/",
    )
    return csrf


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


class TotpVerify(BaseModel):
    challenge: str = Field(min_length=20, max_length=100)
    code: str = Field(min_length=6, max_length=32)


class TotpSetupRequest(BaseModel):
    challenge: str | None = Field(default=None, max_length=100)


class TotpConfirmRequest(BaseModel):
    code: str = Field(min_length=6, max_length=16)
    challenge: str | None = Field(default=None, max_length=100)


class TotpRegenerateRequest(BaseModel):
    current_password: str = Field(max_length=256)
    code: str = Field(min_length=6, max_length=16)


class Invite(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    role: ROLES = "viewer"


class ChangeUser(BaseModel):
    role: ROLES
    enabled: bool


class Redeem(BaseModel):
    token: str = Field(min_length=20, max_length=100)
    password: str = Field(min_length=12, max_length=256)


class ChangePassword(BaseModel):
    current_password: str = Field(max_length=256)
    password: str = Field(min_length=12, max_length=256)


def mount_accounts(app, sessions, settings):
    dummy_password = password_hash(secrets.token_urlsafe(32))

    def totp_key() -> str:
        return settings.totp_encryption_key.get_secret_value().strip()

    def require_totp_key() -> str:
        key = totp_key()
        try:
            configured = validate_encryption_key(key)
        except ValueError as exc:
            raise HTTPException(503, str(exc)) from exc
        if not configured:
            raise HTTPException(503, "TOTP encryption key is not configured")
        return key

    def current(request: Request):
        raw = request.cookies.get(COOKIE, "")
        with sessions() as db:
            record = db.get(AccessSession, digest(raw)) if raw else None
            user = db.get(User, record.user_id) if record else None
            if not record or record.expires <= time.time() or not user or not user.enabled:
                raise HTTPException(401, "Sign in required")
            if request.method not in ("GET", "HEAD", "OPTIONS"):
                csrf = request.headers.get("x-csrf-token", "")
                if not hmac.compare_digest(csrf, record.csrf):
                    raise HTTPException(403, "CSRF token required")
            request.state.access_session = record.id
            return user

    current_dependency = Depends(current)

    def role(*allowed):
        def dependency(user=current_dependency):
            if user.role not in allowed:
                raise HTTPException(403, "Role permission required")
            return user

        return dependency

    admin_dependency = Depends(role("admin"))

    def resolve_setup_actor(db, request: Request, challenge: str | None):
        if challenge:
            token = db.get(OneTimeToken, digest(challenge))
            if not token or token.kind != "totp_setup" or token.expires <= time.time():
                return None, None
            target = db.get(User, token.user_id)
            if not target or not target.enabled:
                return None, None
            return target, token
        raw = request.cookies.get(COOKIE, "")
        record = db.get(AccessSession, digest(raw)) if raw else None
        target = db.get(User, record.user_id) if record else None
        if not record or record.expires <= time.time() or not target or not target.enabled:
            return None, None
        csrf = request.headers.get("x-csrf-token", "")
        if not hmac.compare_digest(csrf, record.csrf):
            raise HTTPException(403, "CSRF token required")
        return target, None

    @app.post("/api/v1/auth/login")
    def login(body: Login, request: Request, response: Response):
        email = body.email.strip().lower()
        # Persistent per-client and per-account budgets survive app/worker restarts.
        with locked(sessions) as db:
            blocked = _bump_rate_limit(
                db, "login", (request.client.host if request.client else "unknown", email)
            )
        if blocked:
            raise HTTPException(429, "Try again later", headers={"Retry-After": "900"})
        with sessions() as db:
            user = db.scalar(select(User).where(User.email == email))
            stored = user.password if user and user.enabled and user.password else dummy_password
        # Keep CPU-bound scrypt hashing outside the global account write lock.
        valid = password_matches(body.password, stored)
        if not valid:
            raise HTTPException(401, "Invalid credentials")
        with locked(sessions) as db:
            user = db.scalar(select(User).where(User.email == email))
            if not user or not user.enabled or not user.password or user.password != stored:
                raise HTTPException(401, "Invalid credentials")
            if user.totp_enabled:
                challenge = issue(db, user, "totp_challenge", TOTP_CHALLENGE_TTL)
                return {
                    "requires_totp": True,
                    "challenge": challenge,
                    "expires_in": TOTP_CHALLENGE_TTL,
                }
            if settings.totp_required:
                challenge = issue(db, user, "totp_setup", TOTP_SETUP_TTL)
                return {
                    "requires_totp_setup": True,
                    "challenge": challenge,
                    "expires_in": TOTP_SETUP_TTL,
                }
            csrf = _create_session(db, response, user, settings)
            return {"user": user_view(user), "csrf": csrf}

    @app.post("/api/v1/auth/login/totp")
    def login_totp(body: TotpVerify, request: Request, response: Response):
        client_ip = request.client.host if request.client else "unknown"
        with locked(sessions) as db:
            blocked = _bump_rate_limit(db, "totp", (client_ip, digest(body.challenge)[:24]))
        if blocked:
            raise HTTPException(429, "Try again later", headers={"Retry-After": "900"})
        key = require_totp_key()
        error_status = 0
        error_detail = ""
        payload = None
        with locked(sessions) as db:
            token = db.get(OneTimeToken, digest(body.challenge))
            if not token or token.kind != "totp_challenge" or token.expires <= time.time():
                error_status, error_detail = 401, "Verification challenge expired"
            else:
                user = db.get(User, token.user_id)
                if not user or not user.enabled or not user.totp_enabled or not user.totp_secret:
                    error_status, error_detail = 401, "Verification challenge expired"
                else:
                    matched_step = None
                    try:
                        secret = decrypt_secret(user.totp_secret, key)
                        matched_step = verify_totp(secret, body.code, last_step=user.totp_last_step)
                    except ValueError:
                        matched_step = None
                    used_recovery = False
                    if matched_step is not None:
                        user.totp_last_step = matched_step
                        db.add(
                            AuditRecord(
                                action="account.totp_verified",
                                subject=user.id,
                                created_at=utcnow(),
                            )
                        )
                    else:
                        normalized = normalize_recovery_code(body.code)
                        code_row = (
                            db.get(RecoveryCode, digest(normalized))
                            if len(normalized) == 12
                            else None
                        )
                        if code_row and code_row.user_id == user.id and code_row.used_at is None:
                            code_row.used_at = utcnow()
                            used_recovery = True
                            db.add(
                                AuditRecord(
                                    action="account.totp_recovery_used",
                                    subject=user.id,
                                    created_at=utcnow(),
                                )
                            )
                    if matched_step is None and not used_recovery:
                        db.add(
                            AuditRecord(
                                action="account.totp_failed",
                                subject=user.id,
                                created_at=utcnow(),
                            )
                        )
                        error_status, error_detail = 401, "Invalid verification code"
                    else:
                        db.delete(token)
                        csrf = _create_session(db, response, user, settings)
                        payload = {
                            "user": user_view(user),
                            "csrf": csrf,
                            "used_recovery": used_recovery,
                            "recovery_codes_remaining": remaining_recovery_codes(db, user.id),
                        }
        if error_status:
            raise HTTPException(error_status, error_detail)
        return payload

    @app.get("/api/v1/auth/totp/status")
    def totp_status(user=current_dependency):
        configured = False
        try:
            configured = validate_encryption_key(totp_key())
        except ValueError:
            configured = False
        with sessions() as db:
            target = db.get(User, user.id)
            return {
                "enabled": bool(target.totp_enabled),
                "required": bool(settings.totp_required),
                "configured": configured,
                "enrolled_at": (
                    target.totp_enrolled_at.isoformat() if target.totp_enrolled_at else None
                ),
                "recovery_codes_remaining": remaining_recovery_codes(db, user.id),
            }

    @app.post("/api/v1/auth/totp/setup")
    def totp_setup(body: TotpSetupRequest, request: Request):
        key = require_totp_key()
        with locked(sessions) as db:
            target, _token = resolve_setup_actor(db, request, body.challenge)
            if not target:
                raise HTTPException(401, "Sign in required")
            if target.totp_enabled:
                raise HTTPException(409, "Two-factor authentication is already enabled")
            secret = generate_secret()
            target.totp_pending_secret = encrypt_secret(secret, key)
            return {
                "secret": secret,
                "otpauth_uri": otpauth_uri(secret, target.email),
                "issuer": "HALAL QUANT",
            }

    @app.post("/api/v1/auth/totp/confirm")
    def totp_confirm(body: TotpConfirmRequest, request: Request, response: Response):
        key = require_totp_key()
        client_ip = request.client.host if request.client else "unknown"
        with locked(sessions) as db:
            blocked = _bump_rate_limit(
                db, "totp_setup", (client_ip, digest(body.challenge or "session")[:24])
            )
        if blocked:
            raise HTTPException(429, "Try again later", headers={"Retry-After": "900"})
        error_status = 0
        error_detail = ""
        payload = None
        with locked(sessions) as db:
            target, token = resolve_setup_actor(db, request, body.challenge)
            if not target:
                error_status, error_detail = 401, "Sign in required"
            elif target.totp_enabled:
                error_status, error_detail = 409, "Two-factor authentication is already enabled"
            elif not target.totp_pending_secret:
                error_status, error_detail = 400, "Start 2FA setup first"
            else:
                try:
                    secret = decrypt_secret(target.totp_pending_secret, key)
                except ValueError:
                    secret = ""
                step = verify_totp(secret, body.code) if secret else None
                if step is None:
                    db.add(
                        AuditRecord(
                            action="account.totp_failed",
                            subject=target.id,
                            created_at=utcnow(),
                        )
                    )
                    error_status, error_detail = 401, "Invalid verification code"
                else:
                    target.totp_secret = target.totp_pending_secret
                    target.totp_pending_secret = None
                    target.totp_enabled = True
                    target.totp_enrolled_at = utcnow()
                    target.totp_last_step = step
                    codes = replace_recovery_codes(db, target.id)
                    db.add(
                        AuditRecord(
                            action="account.totp_enrolled",
                            subject=target.id,
                            created_at=utcnow(),
                        )
                    )
                    if token is not None:
                        db.delete(token)
                        csrf = _create_session(db, response, target, settings)
                        payload = {
                            "ok": True,
                            "user": user_view(target),
                            "csrf": csrf,
                            "recovery_codes": codes,
                        }
                    else:
                        payload = {
                            "ok": True,
                            "user": user_view(target),
                            "recovery_codes": codes,
                        }
        if error_status:
            raise HTTPException(error_status, error_detail)
        return payload

    @app.post("/api/v1/auth/totp/recovery-codes")
    def totp_regenerate_codes(body: TotpRegenerateRequest, user=current_dependency):
        key = require_totp_key()
        with sessions() as db:
            target = db.get(User, user.id)
            stored = target.password if target else dummy_password
        pw_ok = password_matches(body.current_password, stored)
        error_status = 0
        error_detail = ""
        payload = None
        with locked(sessions) as db:
            target = db.get(User, user.id)
            if not pw_ok or not target or not target.enabled:
                error_status, error_detail = 401, "Invalid credentials"
            elif not target.totp_enabled or not target.totp_secret:
                error_status, error_detail = 400, "Two-factor authentication is not enabled"
            else:
                try:
                    secret = decrypt_secret(target.totp_secret, key)
                    step = verify_totp(secret, body.code, last_step=target.totp_last_step)
                except ValueError:
                    step = None
                if step is None:
                    db.add(
                        AuditRecord(
                            action="account.totp_failed",
                            subject=target.id,
                            created_at=utcnow(),
                        )
                    )
                    error_status, error_detail = 401, "Invalid verification code"
                else:
                    target.totp_last_step = step
                    codes = replace_recovery_codes(db, target.id)
                    db.add(
                        AuditRecord(
                            action="account.totp_codes_regenerated",
                            subject=target.id,
                            created_at=utcnow(),
                        )
                    )
                    payload = {"ok": True, "recovery_codes": codes}
        if error_status:
            raise HTTPException(error_status, error_detail)
        return payload

    @app.get("/api/v1/auth/me")
    def me(request: Request, user=current_dependency):
        with sessions() as db:
            return {
                "user": user_view(user),
                "csrf": db.get(AccessSession, request.state.access_session).csrf,
            }

    @app.post("/api/v1/auth/logout")
    def logout(request: Request, response: Response, user=current_dependency):
        with locked(sessions) as db:
            db.execute(
                delete(AccessSession).where(AccessSession.id == request.state.access_session)
            )
        response.delete_cookie(COOKIE, path="/")
        return {"ok": True}

    @app.get("/api/v1/auth/sessions")
    def list_sessions(request: Request, user=current_dependency):
        with sessions() as db:
            return {
                "items": [
                    {
                        "id": s.id,
                        "expires": s.expires,
                        "current": s.id == request.state.access_session,
                    }
                    for s in db.scalars(
                        select(AccessSession).where(
                            AccessSession.user_id == user.id, AccessSession.expires > time.time()
                        )
                    )
                ]
            }

    @app.delete("/api/v1/auth/sessions/{session_id}")
    def delete_session(session_id: str, user=current_dependency):
        with locked(sessions) as db:
            s = db.get(AccessSession, session_id)
            if s and (s.user_id == user.id or user.role == "admin"):
                db.delete(s)
            elif s:
                raise HTTPException(403, "Own sessions only")
        return {"ok": True}

    @app.post("/api/v1/auth/password")
    def change_password(body: ChangePassword, user=current_dependency):
        with locked(sessions) as db:
            target = db.get(User, user.id)
            if not password_matches(body.current_password, target.password):
                raise HTTPException(401, "Invalid credentials")
            target.password = password_hash(body.password)
            revoke(db, user.id)
            db.execute(delete(OneTimeToken).where(OneTimeToken.user_id == user.id))
        return {"ok": True}

    @app.get("/api/v1/admin/users")
    def users(user=admin_dependency):
        with sessions() as db:
            return {"items": [user_view(u) for u in db.scalars(select(User).order_by(User.email))]}

    @app.post("/api/v1/admin/invitations")
    def invite(body: Invite, user=admin_dependency):
        with locked(sessions) as db:
            email = body.email.strip().lower()
            target = db.scalar(select(User).where(User.email == email))
            if target:
                raise HTTPException(409, "Account already exists")
            target = User(
                id=secrets.token_hex(16), email=email, password="", role=body.role, enabled=True
            )
            db.add(target)
            return {"token": issue(db, target, "invite", 86400), "expires_in": 86400}

    @app.patch("/api/v1/admin/users/{user_id}")
    def edit_user(user_id: str, body: ChangeUser, user=admin_dependency):
        with locked(sessions) as db:
            target = db.get(User, user_id)
            if not target:
                raise HTTPException(404, "Unknown user")
            if (
                target.password
                and target.role == "admin"
                and target.enabled
                and (body.role != "admin" or not body.enabled)
            ):
                admins = db.scalars(
                    select(User).where(
                        User.role == "admin", User.enabled.is_(True), User.password != ""
                    )
                ).all()
                if len(admins) == 1:
                    raise HTTPException(409, "Keep at least one enabled administrator")
            if not body.enabled:
                from services.notifications.models import Destination, Outbox

                destinations = select(Destination.id).where(Destination.user_id == user_id)
                db.execute(
                    update(Outbox)
                    .where(
                        Outbox.destination_id.in_(destinations),
                        Outbox.status.in_(["QUEUED", "RETRY"]),
                    )
                    .values(status="CANCELLED", error="ACCOUNT_DISABLED")
                )
            target.role, target.enabled = body.role, body.enabled
            revoke(db, user_id)
            db.execute(delete(OneTimeToken).where(OneTimeToken.user_id == user_id))
            return user_view(target)

    @app.delete("/api/v1/admin/users/{user_id}/sessions")
    def revoke_all(user_id: str, user=admin_dependency):
        with locked(sessions) as db:
            revoke(db, user_id)
        return {"ok": True}

    @app.post("/api/v1/admin/users/{user_id}/totp/reset")
    def reset_totp(user_id: str, user=admin_dependency):
        if user_id == user.id:
            raise HTTPException(409, "Use local CLI --reset-totp for self-reset")
        with locked(sessions) as db:
            target = db.get(User, user_id)
            if not target:
                raise HTTPException(404, "Unknown user")
            target.totp_secret = None
            target.totp_pending_secret = None
            target.totp_enabled = False
            target.totp_enrolled_at = None
            target.totp_last_step = None
            db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user_id))
            revoke(db, user_id)
            db.execute(delete(OneTimeToken).where(OneTimeToken.user_id == user_id))
            db.add(AuditRecord(action="account.totp_reset", subject=user_id, created_at=utcnow()))
        return {"ok": True}

    @app.post("/api/v1/admin/users/{user_id}/recovery")
    def recovery(user_id: str, user=admin_dependency):
        with locked(sessions) as db:
            target = db.get(User, user_id)
            if not target or not target.enabled:
                raise HTTPException(404, "Unknown enabled user")
            return {"token": issue(db, target, "recovery", 1800), "expires_in": 1800}

    @app.post("/api/v1/auth/recover")
    def redeem(body: Redeem):
        with locked(sessions) as db:
            token = db.get(OneTimeToken, digest(body.token))
            if (
                not token
                or token.kind not in ("invite", "recovery")
                or token.expires <= time.time()
            ):
                raise HTTPException(400, "Invalid or expired link")
            user = db.get(User, token.user_id)
            if not user or not user.enabled:
                raise HTTPException(400, "Invalid or expired link")
            user.password = password_hash(body.password)
            revoke(db, user.id)
            db.execute(delete(OneTimeToken).where(OneTimeToken.user_id == user.id))
            db.add(AuditRecord(action="account.password_set", subject=user.id, created_at=utcnow()))
        return {"ok": True}

    return current, role
