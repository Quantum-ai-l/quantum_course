"""Зависимости API: текущий пользователь и проверка роли."""

import uuid
from collections.abc import Callable, Coroutine
from typing import Annotated, Any

import jwt
from fastapi import Depends, Request

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.session import SessionDep
from app.models import User
from app.models.common import UserRole, UserStatus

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
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise AppError(401, "TOKEN_EXPIRED", "Access token expired", headers=_UNAUTH) from None
    except jwt.InvalidTokenError:
        raise AppError(401, "NOT_AUTHENTICATED", "Invalid token", headers=_UNAUTH) from None
    user = await session.get(User, uuid.UUID(payload["sub"]))
    if user is None or user.deleted_at is not None or user.status != UserStatus.active:
        raise AppError(401, "NOT_AUTHENTICATED", "User is not active", headers=_UNAUTH)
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


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None
