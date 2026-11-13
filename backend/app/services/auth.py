"""Регистрация, подтверждение почты, вход, ротация refresh-токенов, сброс пароля.

ТЗ бэкенда, раздел 4. Сервис не знает про HTTP: он получает данные и бросает AppError.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from pathlib import Path

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import ratelimit
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    hash_password,
    new_token,
    token_hash,
    verify_password,
)
from app.db.ids import uuid7
from app.db.session import SessionLocal, after_commit
from app.models import AuthSession, AuthToken, User
from app.models.common import TokenPurpose, UserRole, UserStatus
from app.services import audit, mail

MIN_PASSWORD_LEN = 10
VERIFY_TTL = timedelta(hours=24)
RESET_TTL = timedelta(hours=1)
LOGIN_MAX_FAILURES = 10
LOGIN_WINDOW_SEC = 15 * 60


@dataclass
class Tokens:
    access_token: str
    expires_in: int
    refresh_token: str
    user: User


def _now() -> datetime:
    return datetime.now(UTC)


@lru_cache
def _common_passwords() -> frozenset[str]:
    path = Path(__file__).resolve().parent.parent / "core" / "common_passwords.txt"
    return frozenset(line.strip().lower() for line in path.read_text("utf-8").splitlines())


def check_password_policy(password: str) -> None:
    if len(password) < MIN_PASSWORD_LEN:
        raise AppError(422, "PASSWORD_TOO_SHORT", "Password is too short",
                       errors=[{"field": "password", "code": "PASSWORD_TOO_SHORT"}])
    if password.lower() in _common_passwords():
        raise AppError(422, "PASSWORD_TOO_COMMON", "Password is too common",
                       errors=[{"field": "password", "code": "PASSWORD_TOO_COMMON"}])


def _check_email_domain(email: str) -> None:
    domain = email.rsplit("@", 1)[-1].lower()
    if domain not in get_settings().allowed_domains:
        raise AppError(422, "EMAIL_DOMAIN_NOT_ALLOWED", "Email domain is not allowed",
                       errors=[{"field": "email", "code": "EMAIL_DOMAIN_NOT_ALLOWED"}])


async def _user_by_email(s: AsyncSession, email: str) -> User | None:
    stmt = select(User).where(User.email == email, User.deleted_at.is_(None))
    return (await s.execute(stmt)).scalar_one_or_none()


async def _issue_token(s: AsyncSession, user: User, purpose: TokenPurpose, ttl: timedelta) -> str:
    raw = new_token()
    s.add(AuthToken(id=uuid7(), user_id=user.id, purpose=purpose,
                    token_hash=token_hash(raw), expires_at=_now() + ttl))
    return raw


async def _consume_token(s: AsyncSession, raw: str, purpose: TokenPurpose) -> AuthToken:
    stmt = select(AuthToken).where(AuthToken.token_hash == token_hash(raw),
                                   AuthToken.purpose == purpose).with_for_update()
    tok = (await s.execute(stmt)).scalar_one_or_none()
    if tok is None or tok.used_at is not None or tok.expires_at <= _now():
        raise AppError(400, "TOKEN_INVALID", "Link is invalid or expired")
    tok.used_at = _now()
    return tok


# ---------- регистрация ----------


async def register(
    s: AsyncSession, email: str, password: str, full_name: str, locale: str
) -> User:
    email = email.strip()
    _check_email_domain(email)
    check_password_policy(password)
    if await _user_by_email(s, email) is not None:
        raise AppError(409, "EMAIL_TAKEN", "Email is already registered",
                       errors=[{"field": "email", "code": "EMAIL_TAKEN"}])
    # Самостоятельная регистрация всегда даёт роль student (ТЗ, 4).
    user = User(id=uuid7(), email=email, password_hash=hash_password(password),
                full_name=full_name.strip(), role=UserRole.student,
                status=UserStatus.pending, locale=locale)
    s.add(user)
    await s.flush()
    raw = await _issue_token(s, user, TokenPurpose.verify_email, VERIFY_TTL)
    email, name, locale = user.email, user.full_name, user.locale
    after_commit(s, lambda: mail.send_token_email("verify_email", email, name, locale, raw))
    return user


async def verify_email(s: AsyncSession, raw: str) -> None:
    tok = await _consume_token(s, raw, TokenPurpose.verify_email)
    user = await s.get(User, tok.user_id)
    if user is None:
        raise AppError(400, "TOKEN_INVALID", "Link is invalid or expired")
    if user.status == UserStatus.pending:
        user.status = UserStatus.active
        user.email_verified_at = _now()


# ---------- вход и сессии ----------


async def _new_session(
    s: AsyncSession, user: User, user_agent: str | None, ip: str | None
) -> Tokens:
    raw = new_token()
    s.add(AuthSession(
        id=uuid7(), user_id=user.id, token_hash=token_hash(raw),
        user_agent=(user_agent or "")[:500] or None, ip=ip,
        expires_at=_now() + timedelta(days=get_settings().refresh_token_ttl_days),
    ))
    access, ttl = create_access_token(user.id, user.role.value)
    return Tokens(access_token=access, expires_in=ttl, refresh_token=raw, user=user)


async def login(
    s: AsyncSession, email: str, password: str, ip: str | None, user_agent: str | None
) -> Tokens:
    key = f"login-fail:{email.strip().lower()}:{ip or '-'}"
    if await ratelimit.hits(key) >= LOGIN_MAX_FAILURES:
        raise AppError(429, "TOO_MANY_ATTEMPTS", "Too many sign-in attempts",
                       headers={"Retry-After": str(LOGIN_WINDOW_SEC)})

    user = await _user_by_email(s, email.strip())
    if not verify_password(user.password_hash if user else None, password) or user is None:
        await ratelimit.hit(key, LOGIN_WINDOW_SEC)
        raise AppError(401, "INVALID_CREDENTIALS", "Invalid email or password")
    if user.status == UserStatus.pending:
        raise AppError(403, "EMAIL_NOT_VERIFIED", "Email is not verified")
    if user.status == UserStatus.blocked:
        raise AppError(403, "USER_BLOCKED", "User is blocked")

    await ratelimit.reset(key)
    user.last_login_at = _now()
    if user.role == UserRole.admin:
        await audit.record(s, "admin_login", user.id, "user", user.id, ip=ip)
    return await _new_session(s, user, user_agent, ip)


async def refresh(
    s: AsyncSession, raw: str | None, ip: str | None, user_agent: str | None
) -> Tokens:
    if not raw:
        raise AppError(401, "NOT_AUTHENTICATED", "No refresh token")
    stmt = select(AuthSession).where(AuthSession.token_hash == token_hash(raw)).with_for_update()
    sess = (await s.execute(stmt)).scalar_one_or_none()
    if sess is None:
        raise AppError(401, "NOT_AUTHENTICATED", "Session not found")
    if sess.revoked_at is not None:
        # Повторное использование отозванного токена — его украли: отзываем все сессии.
        # Отдельная транзакция: основная откатится вместе с ошибкой 401.
        async with SessionLocal() as s2, s2.begin():
            await revoke_all(s2, sess.user_id)
        raise AppError(401, "TOKEN_REUSED", "Session was revoked")
    if sess.expires_at <= _now():
        raise AppError(401, "SESSION_EXPIRED", "Session expired")
    user = await s.get(User, sess.user_id)
    if user is None or user.deleted_at is not None or user.status != UserStatus.active:
        raise AppError(401, "NOT_AUTHENTICATED", "User is not active")
    sess.revoked_at = _now()  # ротация: старый refresh больше не действует
    return await _new_session(s, user, user_agent, ip)


async def logout(s: AsyncSession, raw: str | None) -> None:
    if not raw:
        return
    await s.execute(
        update(AuthSession)
        .where(AuthSession.token_hash == token_hash(raw), AuthSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )


async def revoke_all(s: AsyncSession, user_id: uuid.UUID) -> None:
    await s.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=_now())
    )


# ---------- пароль ----------


async def forgot_password(s: AsyncSession, email: str) -> None:
    """Ответ одинаковый, есть такая почта или нет — это решает API, здесь просто ничего."""
    user = await _user_by_email(s, email.strip())
    if user is None or user.status != UserStatus.active:
        return
    raw = await _issue_token(s, user, TokenPurpose.reset_password, RESET_TTL)
    email, name, locale = user.email, user.full_name, user.locale
    after_commit(s, lambda: mail.send_token_email("reset_password", email, name, locale, raw))


async def reset_password(s: AsyncSession, raw: str, password: str) -> None:
    check_password_policy(password)
    tok = await _consume_token(s, raw, TokenPurpose.reset_password)
    user = await s.get(User, tok.user_id)
    if user is None:
        raise AppError(400, "TOKEN_INVALID", "Link is invalid or expired")
    user.password_hash = hash_password(password)
    await revoke_all(s, user.id)


async def change_password(s: AsyncSession, user: User, current: str, new: str) -> None:
    if not verify_password(user.password_hash, current):
        raise AppError(422, "WRONG_PASSWORD", "Current password is wrong",
                       errors=[{"field": "current_password", "code": "WRONG_PASSWORD"}])
    check_password_policy(new)
    user.password_hash = hash_password(new)
