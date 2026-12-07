"""Зависимости API: текущий пользователь и проверка роли.

Токен выпускает Better Auth; роль и блокировка читаются из базы, а не из токена,
поэтому смена роли и блокировка действуют сразу (ТЗ бэкенда, раздел 4.3).
"""

import uuid
from collections.abc import Callable, Coroutine
from typing import Annotated, Any

import jwt
from fastapi import Depends, Request

from app.core.errors import AppError
from app.core.security import JWKSUnavailable, decode_access_token
from app.db.session import SessionDep
from app.models import User
from app.models.common import UserRole

_UNAUTH = {"WWW-Authenticate": "Bearer"}


def _bearer(request: Request) -> str | None:
    header = request.headers.get("Authorization", "")
    scheme, _, token = header.partition(" ")
    return token if scheme.lower() == "bearer" and token else None


async def _load_user(session: SessionDep, request: Request) -> User | None:
    token = _bearer(request)
    if token is None:
        return None
    try:
        payload = await decode_access_token(token)
        user_id = uuid.UUID(str(payload["sub"]))
    except JWKSUnavailable:
        raise AppError(503, "AUTH_UNAVAILABLE", "Cannot verify token right now") from None
    except jwt.ExpiredSignatureError:
        raise AppError(401, "AUTH_TOKEN_EXPIRED", "Token expired", headers=_UNAUTH) from None
    except (jwt.InvalidTokenError, ValueError):
        raise AppError(401, "AUTH_INVALID_TOKEN", "Invalid token", headers=_UNAUTH) from None
    user = await session.get(User, user_id)
    if user is None:
        raise AppError(401, "AUTH_INVALID_TOKEN", "User not found", headers=_UNAUTH)
    if user.banned_at is not None:
        raise AppError(401, "AUTH_BANNED", "User is banned", headers=_UNAUTH)
    return user


async def optional_user(
    user: Annotated[User | None, Depends(_load_user)],
) -> User | None:
    return user


async def current_user(user: Annotated[User | None, Depends(_load_user)]) -> User:
    if user is None:
        raise AppError(401, "NOT_AUTHENTICATED", "Sign in required", headers=_UNAUTH)
    return user


CurrentUser = Annotated[User, Depends(current_user)]
OptionalUser = Annotated[User | None, Depends(optional_user)]


def require_roles(*roles: UserRole) -> Callable[..., Coroutine[Any, Any, User]]:
    async def _check(user: CurrentUser) -> User:
        if user.role not in roles:
            raise AppError(403, "FORBIDDEN", "Not enough rights")
        return user

    return _check


AdminUser = Annotated[User, Depends(require_roles(UserRole.admin))]
# админка курсов: администратор и преподаватель; права на конкретный курс — services/permissions
StaffUser = Annotated[User, Depends(require_roles(UserRole.admin, UserRole.teacher))]


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None
