"""Проверка JWT Better Auth в FastAPI (ТЗ бэкенда, разделы 4.3, 13, 14).

Токены подписывает тестовый ключ Ed25519; набор ключей подменяется в кеше JWKS,
так что Next.js для тестов не нужен.
"""

import json
import os
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.core.security import jwks_cache
from app.main import app

API = "/api/v1"
KID = "test-key"
KEY = Ed25519PrivateKey.generate()
OTHER_KEY = Ed25519PrivateKey.generate()


def _jwk(private: Ed25519PrivateKey, kid: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(jwt.algorithms.OKPAlgorithm.to_jwk(private.public_key()))
    data.update(kid=kid, alg="EdDSA", use="sig")
    return data


@pytest.fixture(autouse=True)
def test_jwks() -> None:
    jwks_cache.set_keys({"keys": [_jwk(KEY, KID)]})


def _token(sub: str, *, key: Ed25519PrivateKey = KEY, kid: str = KID, **over: Any) -> str:
    s = get_settings()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": sub,
        "iss": s.auth_issuer,
        "aud": s.auth_audience,
        "iat": now,
        "exp": now + timedelta(minutes=15),
        "role": "student",
    }
    payload.update(over)
    payload = {k: v for k, v in payload.items() if v is not None}
    return jwt.encode(payload, key, algorithm="EdDSA", headers={"kid": kid})


@pytest.fixture
async def user_id() -> AsyncIterator[str]:
    """Пользователь в базе (как после регистрации через Better Auth)."""
    uid = str(uuid.uuid4())
    engine = create_async_engine(os.environ["DATABASE_URL"])
    async with engine.begin() as conn:
        await conn.execute(
            text("INSERT INTO users (id, email, full_name) VALUES (:id, :e, 'Тест')"),
            {"id": uid, "e": f"autotest-{uid[:8]}@example.com"},
        )
    try:
        yield uid
    finally:
        async with engine.begin() as conn:
            await conn.execute(text("DELETE FROM users WHERE id = :id"), {"id": uid})
        await engine.dispose()


async def _set(uid: str, sql: str) -> None:
    engine = create_async_engine(os.environ["DATABASE_URL"])
    async with engine.begin() as conn:
        await conn.execute(text(f"UPDATE users SET {sql} WHERE id = :id"), {"id": uid})
    await engine.dispose()


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def _me(client: AsyncClient, token: str | None) -> Any:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return await client.get(f"{API}/me", headers=headers)


async def test_valid_token_returns_profile(client: AsyncClient, user_id: str) -> None:
    r = await _me(client, _token(user_id))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["id"] == user_id
    assert body["role"] == "student"
    assert body["lab_access"] is False


async def test_no_token(client: AsyncClient) -> None:
    r = await _me(client, None)
    assert r.status_code == 401
    assert r.json()["code"] == "NOT_AUTHENTICATED"


async def test_expired_token(client: AsyncClient, user_id: str) -> None:
    past = datetime.now(UTC) - timedelta(minutes=1)
    r = await _me(client, _token(user_id, exp=past, iat=past - timedelta(minutes=15)))
    assert r.status_code == 401
    assert r.json()["code"] == "AUTH_TOKEN_EXPIRED"


@pytest.mark.parametrize(
    "over",
    [{"iss": "https://evil.example"}, {"aud": "https://evil.example"}, {"aud": None}],
    ids=["wrong-iss", "wrong-aud", "no-aud"],
)
async def test_wrong_claims(client: AsyncClient, user_id: str, over: dict[str, Any]) -> None:
    r = await _me(client, _token(user_id, **over))
    assert r.status_code == 401
    assert r.json()["code"] == "AUTH_INVALID_TOKEN"


async def test_foreign_key_signature(client: AsyncClient, user_id: str) -> None:
    """Токен подписан чужим ключом, но с нашим kid."""
    r = await _me(client, _token(user_id, key=OTHER_KEY))
    assert r.status_code == 401
    assert r.json()["code"] == "AUTH_INVALID_TOKEN"


async def test_unknown_kid_is_rejected(
    client: AsyncClient, user_id: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def no_refresh() -> None:  # JWKS «не знает» этого ключа
        return None

    monkeypatch.setattr(jwks_cache, "_refresh", no_refresh)
    r = await _me(client, _token(user_id, key=OTHER_KEY, kid="other"))
    assert r.status_code == 401
    assert r.json()["code"] == "AUTH_INVALID_TOKEN"


async def test_hs256_and_none_are_rejected(client: AsyncClient, user_id: str) -> None:
    s = get_settings()
    claims = {
        "sub": user_id,
        "iss": s.auth_issuer,
        "aud": s.auth_audience,
        "exp": datetime.now(UTC) + timedelta(minutes=5),
    }
    hs = jwt.encode(claims, "s" * 32, algorithm="HS256", headers={"kid": KID})
    none = jwt.encode(claims, None, algorithm="none", headers={"kid": KID})  # type: ignore[arg-type]
    for token in (hs, none):
        r = await _me(client, token)
        assert r.status_code == 401
        assert r.json()["code"] == "AUTH_INVALID_TOKEN"


async def test_unknown_user(client: AsyncClient) -> None:
    r = await _me(client, _token(str(uuid.uuid4())))
    assert r.status_code == 401
    assert r.json()["code"] == "AUTH_INVALID_TOKEN"


async def test_banned_user_rejected_immediately(client: AsyncClient, user_id: str) -> None:
    token = _token(user_id)
    assert (await _me(client, token)).status_code == 200
    await _set(user_id, "banned_at = now()")
    r = await _me(client, token)  # тот же, ещё не истёкший токен
    assert r.status_code == 401
    assert r.json()["code"] == "AUTH_BANNED"


async def test_role_comes_from_database(client: AsyncClient, user_id: str) -> None:
    """Токен говорит «admin», но в базе student — верит база."""
    r = await _me(client, _token(user_id, role="admin"))
    assert r.json()["role"] == "student"
    await _set(user_id, "role = 'admin', lab_access = true")
    r = await _me(client, _token(user_id))  # токен не перевыпускали
    assert r.json()["role"] == "admin"
    assert r.json()["lab_access"] is True
