"""Критерии приёмки этапа 1 по аутентификации (ТЗ бэкенда, раздел 14)."""

import os
import re
import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.main import app
from app.services import mail

API = "/api/v1"
PASSWORD = "Kvant-Proba-2026"


@pytest.fixture
def outbox(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, str]]:
    """Письма не уходят в очередь, а собираются в список."""
    sent: list[dict[str, str]] = []
    monkeypatch.setattr(
        mail, "send_email", lambda to, subject, body: sent.append({"to": to, "body": body})
    )
    return sent


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    # уборка: тестовые пользователи удаляются (сессии и токены — каскадом)
    engine = create_async_engine(os.environ["DATABASE_URL"])
    async with engine.begin() as conn:
        await conn.execute(text("DELETE FROM users WHERE email LIKE 'autotest-%'"))
    await engine.dispose()


def _email() -> str:
    return f"autotest-{uuid.uuid4().hex[:10]}@kaznu.kz"


def _token_from(body: str) -> str:
    match = re.search(r"token=([\w\-%]+)", body)
    assert match, body
    return match.group(1)


async def _registered_active(client: AsyncClient, outbox: list[dict[str, str]]) -> str:
    email = _email()
    r = await client.post(f"{API}/auth/register",
                          json={"email": email, "password": PASSWORD, "full_name": "Тест"})
    assert r.status_code == 201, r.text
    token = _token_from(outbox[-1]["body"])
    r = await client.post(f"{API}/auth/verify-email", json={"token": token})
    assert r.status_code == 204, r.text
    return email


async def test_full_registration_and_refresh_rotation(
    client: AsyncClient, outbox: list[dict[str, str]]
) -> None:
    email = _email()
    r = await client.post(f"{API}/auth/register",
                          json={"email": email, "password": PASSWORD, "full_name": "Тест Тестов"})
    assert r.status_code == 201, r.text
    assert len(outbox) == 1 and outbox[0]["to"] == email
    assert "/ru/verify-email?token=" in outbox[0]["body"]

    # до подтверждения почты вход запрещён
    r = await client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 403 and r.json()["code"] == "EMAIL_NOT_VERIFIED"

    token = _token_from(outbox[0]["body"])
    r = await client.post(f"{API}/auth/verify-email", json={"token": token})
    assert r.status_code == 204
    # ссылка одноразовая
    r = await client.post(f"{API}/auth/verify-email", json={"token": token})
    assert r.status_code == 400 and r.json()["code"] == "TOKEN_INVALID"

    r = await client.post(f"{API}/auth/login", json={"email": email.upper(), "password": PASSWORD})
    assert r.status_code == 200, r.text
    access = r.json()["access_token"]
    assert r.json()["user"]["role"] == "student"
    first_refresh = client.cookies.get("refresh_token")
    assert first_refresh
    assert "httponly" in r.headers["set-cookie"].lower()

    r = await client.get(f"{API}/me", headers={"Authorization": f"Bearer {access}"})
    assert r.status_code == 200 and r.json()["email"] == email

    # refresh выдаёт новую пару
    r = await client.post(f"{API}/auth/refresh")
    assert r.status_code == 200, r.text
    second_refresh = client.cookies.get("refresh_token")
    assert second_refresh and second_refresh != first_refresh

    # повторное использование старого refresh отзывает все сессии
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test",
                           cookies={"refresh_token": first_refresh}) as thief:
        r = await thief.post(f"{API}/auth/refresh")
    assert r.status_code == 401 and r.json()["code"] == "TOKEN_REUSED"
    r = await client.post(f"{API}/auth/refresh")
    assert r.status_code == 401, "новая сессия тоже должна быть отозвана"


async def test_registration_rules(client: AsyncClient, outbox: list[dict[str, str]]) -> None:
    def body(email: str, password: str = PASSWORD) -> dict[str, str]:
        return {"email": email, "password": password, "full_name": "Тест"}

    r = await client.post(f"{API}/auth/register", json=body("autotest-x@gmail.com"))
    assert r.status_code == 422 and r.json()["code"] == "EMAIL_DOMAIN_NOT_ALLOWED"
    r = await client.post(f"{API}/auth/register", json=body(_email(), "short"))
    assert r.status_code == 422 and r.json()["code"] == "PASSWORD_TOO_SHORT"
    r = await client.post(f"{API}/auth/register", json=body(_email(), "qwerty12345"))
    assert r.status_code == 422 and r.json()["code"] == "PASSWORD_TOO_COMMON"

    email = _email()
    assert (await client.post(f"{API}/auth/register", json=body(email))).status_code == 201
    r = await client.post(f"{API}/auth/register", json=body(email.upper()))
    assert r.status_code == 409 and r.json()["code"] == "EMAIL_TAKEN"
    assert r.headers["content-type"].startswith("application/problem+json")


async def test_login_lockout_after_10_failures(
    client: AsyncClient, outbox: list[dict[str, str]]
) -> None:
    email = await _registered_active(client, outbox)
    for _ in range(10):
        wrong = {"email": email, "password": "wrong-pass-1"}
        r = await client.post(f"{API}/auth/login", json=wrong)
        assert r.status_code == 401 and r.json()["code"] == "INVALID_CREDENTIALS"
    # даже верный пароль не пускает, пока действует блокировка
    r = await client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 429 and r.json()["code"] == "TOO_MANY_ATTEMPTS"


async def test_password_reset(client: AsyncClient, outbox: list[dict[str, str]]) -> None:
    # неизвестная почта: тот же ответ, письма нет
    before = len(outbox)
    r = await client.post(f"{API}/auth/password/forgot", json={"email": _email()})
    assert r.status_code == 204 and len(outbox) == before

    email = await _registered_active(client, outbox)
    r = await client.post(f"{API}/auth/password/forgot", json={"email": email})
    assert r.status_code == 204
    token = _token_from(outbox[-1]["body"])
    assert "/ru/reset-password?token=" in outbox[-1]["body"]

    new_password = "Novyi-Parol-2026"
    reset = {"token": token, "password": new_password}
    r = await client.post(f"{API}/auth/password/reset", json=reset)
    assert r.status_code == 204, r.text
    reset = {"token": token, "password": new_password}
    r = await client.post(f"{API}/auth/password/reset", json=reset)
    assert r.status_code == 400 and r.json()["code"] == "TOKEN_INVALID"

    r = await client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 401
    r = await client.post(f"{API}/auth/login", json={"email": email, "password": new_password})
    assert r.status_code == 200


async def test_logout_and_protected_routes(
    client: AsyncClient, outbox: list[dict[str, str]]
) -> None:
    r = await client.get(f"{API}/me")
    assert r.status_code == 401 and r.json()["code"] == "NOT_AUTHENTICATED"
    r = await client.get(f"{API}/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.status_code == 401

    email = await _registered_active(client, outbox)
    r = await client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    access = r.json()["access_token"]
    auth_header = {"Authorization": f"Bearer {access}"}

    r = await client.patch(f"{API}/me", json={"locale": "kk"}, headers=auth_header)
    assert r.status_code == 200 and r.json()["locale"] == "kk"
    r = await client.get(f"{API}/me/sessions", headers=auth_header)
    assert r.status_code == 200 and len(r.json()) == 1
    r = await client.delete(f"{API}/me/sessions/{uuid.uuid4()}", headers=auth_header)
    assert r.status_code == 404

    assert (await client.post(f"{API}/auth/logout")).status_code == 204
    r = await client.post(f"{API}/auth/refresh")
    assert r.status_code == 401
