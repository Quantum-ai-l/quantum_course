"""Проверка JWT, выпущенного Better Auth (ТЗ бэкенда, раздел 4.3).

Better Auth подписывает токен ключом Ed25519 (EdDSA) и публикует открытые ключи
по адресу AUTH_JWKS_URL. Ключи кешируются на час; при незнакомом `kid` список
перечитывается сразу (ключ могли сменить), но не чаще раза в 30 секунд.
"""

import asyncio
import time
from typing import Any

import httpx
import jwt

from app.core.config import get_settings

ALGORITHMS = ["EdDSA"]  # HS256 и `none` не принимаются
_CACHE_TTL = 3600
_MIN_REFRESH_INTERVAL = 30


class JWKSUnavailable(Exception):
    """Ключи не удалось получить — это ошибка сервера, а не клиента."""


class _JWKSCache:
    def __init__(self) -> None:
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at = 0.0
        self._lock = asyncio.Lock()

    def set_keys(self, jwks: dict[str, Any]) -> None:
        """Заменить набор ключей (используется и в тестах)."""
        keys: dict[str, jwt.PyJWK] = {}
        for item in jwks.get("keys", []):
            try:
                keys[item["kid"]] = jwt.PyJWK(item)
            except (KeyError, jwt.PyJWKError):
                continue  # неизвестный тип ключа пропускаем
        self._keys = keys
        self._fetched_at = time.monotonic()

    async def _refresh(self) -> None:
        url = get_settings().auth_jwks_url
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                res = await client.get(url)
                res.raise_for_status()
                self.set_keys(res.json())
        except (httpx.HTTPError, ValueError) as exc:
            raise JWKSUnavailable(str(exc)) from exc

    async def get(self, kid: str) -> jwt.PyJWK | None:
        age = time.monotonic() - self._fetched_at
        if kid in self._keys and age < _CACHE_TTL:
            return self._keys[kid]
        async with self._lock:
            age = time.monotonic() - self._fetched_at
            stale = age >= _CACHE_TTL
            unknown = kid not in self._keys and age >= _MIN_REFRESH_INTERVAL
            if stale or unknown or not self._keys:
                await self._refresh()
        return self._keys.get(kid)


jwks_cache = _JWKSCache()


async def decode_access_token(token: str) -> dict[str, Any]:
    """Бросает jwt.InvalidTokenError (в т. ч. ExpiredSignatureError) или JWKSUnavailable."""
    header = jwt.get_unverified_header(token)
    if header.get("alg") not in ALGORITHMS:
        raise jwt.InvalidAlgorithmError("Unsupported algorithm")
    kid = header.get("kid")
    if not isinstance(kid, str):
        raise jwt.InvalidTokenError("No key id")
    key = await jwks_cache.get(kid)
    if key is None:
        raise jwt.InvalidTokenError("Unknown key")
    settings = get_settings()
    return jwt.decode(
        token,
        key.key,
        algorithms=ALGORITHMS,
        issuer=settings.auth_issuer,
        audience=settings.auth_audience,
        options={"require": ["sub", "exp", "iss", "aud"]},
    )
