"""Редактор дисциплины через HTTP (ТЗ бэкенда, 8): создание, порядок, удаление, публикация.

Запросы идут в настоящую БД внутри транзакции теста (всё откатывается);
пользователь подставляется вместо проверки JWT.
"""

import uuid
from collections.abc import AsyncIterator

import httpx
import pytest
import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

from app.api.deps import _load_user
from app.db.session import get_session
from app.main import app
from app.models import Lesson, User
from app.models.common import UserRole

API = "/api/v1/admin"


@pytest.fixture
async def client(db: AsyncConnection) -> AsyncIterator[tuple[httpx.AsyncClient, AsyncSession]]:
    session = AsyncSession(
        bind=db, join_transaction_mode="create_savepoint", expire_on_commit=False
    )
    admin = User(
        id=uuid.uuid4(),
        email=f"a{uuid.uuid4().hex[:6]}@test.kz",
        full_name="Админ",
        role=UserRole.admin,
    )
    session.add(admin)
    await session.flush()
    state = {"user": admin}

    async def _session() -> AsyncIterator[AsyncSession]:
        yield session
        await session.flush()

    async def _user() -> User:
        return state["user"]

    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[_load_user] = _user
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        c.state = state  # type: ignore[attr-defined]
        yield c, session
    app.dependency_overrides.clear()
    await session.close()


async def _course(c: httpx.AsyncClient) -> tuple[str, str]:
    code = f"T{uuid.uuid4().hex[:4]}"
    r = await c.post(
        f"{API}/disciplines", json={"code": code, "slug": code.lower(), "title_ru": "Тестовый курс"}
    )
    assert r.status_code == 201, r.text
    d = (await c.get(f"{API}/disciplines/{r.json()['id']}")).json()
    return d["id"], d["modules"][0]["id"]


async def test_structure_reorder_delete_and_publish(
    client: tuple[httpx.AsyncClient, AsyncSession],
) -> None:
    c, session = client
    course, m1 = await _course(c)
    m2 = (
        await c.post(
            f"{API}/disciplines/{course}/modules", json={"titles": {"ru": "Второй", "kk": "Екінші"}}
        )
    ).json()["id"]
    a = (await c.post(f"{API}/modules/{m1}/lessons", json={"title_ru": "А"})).json()["id"]
    b = (await c.post(f"{API}/modules/{m2}/lessons", json={"title_ru": "Б"})).json()["id"]
    x = (await c.post(f"{API}/modules/{m1}/lessons", json={"title_ru": "В"})).json()["id"]

    # новое занятие встаёт в конец своего модуля: номера сквозные по модулям
    d = (await c.get(f"{API}/disciplines/{course}")).json()
    assert [(item["titles"]["ru"], item["number"]) for item in d["lessons"]] == [
        ("А", 1),
        ("В", 2),
        ("Б", 3),
    ]
    assert d["modules"][1]["titles"] == {"kk": "Екінші", "ru": "Второй", "en": ""}

    # перетаскивание: «Б» в первый модуль перед «А», модули местами
    r = await c.post(
        f"{API}/disciplines/{course}/reorder",
        json={"modules": [{"id": m2, "lessons": []}, {"id": m1, "lessons": [b, a, x]}]},
    )
    assert r.status_code == 200, r.text
    d = (await c.get(f"{API}/disciplines/{course}")).json()
    assert [m["id"] for m in d["modules"]] == [m2, m1]
    assert [(item["titles"]["ru"], item["number"], item["module_id"]) for item in d["lessons"]] == [
        ("Б", 1, m1),
        ("А", 2, m1),
        ("В", 3, m1),
    ]
    # неполный порядок отклоняется
    r = await c.post(
        f"{API}/disciplines/{course}/reorder", json={"modules": [{"id": m1, "lessons": [a]}]}
    )
    assert r.status_code == 422 and r.json()["code"] == "REORDER_MISMATCH"

    # удаление занятия освобождает номер и slug
    slug_a = next(item["slug"] for item in d["lessons"] if item["id"] == a)
    assert (await c.delete(f"{API}/lessons/{a}")).status_code == 204
    d = (await c.get(f"{API}/disciplines/{course}")).json()
    assert [(item["titles"]["ru"], item["number"]) for item in d["lessons"]] == [("Б", 1), ("В", 2)]
    deleted = await session.get(Lesson, uuid.UUID(a), populate_existing=True)
    assert (
        deleted is not None
        and deleted.deleted_at is not None
        and deleted.number < 0
        and deleted.slug != slug_a
    )

    # пустой модуль удаляется; последний — нет
    assert (await c.delete(f"{API}/modules/{m2}")).status_code == 204
    r = await c.delete(f"{API}/modules/{m1}")
    assert r.status_code == 409 and r.json()["code"] == "LAST_MODULE"

    # публикация требует русских текстов; переводы и снятие с публикации
    r = await c.patch(f"{API}/disciplines/{course}", json={"titles": {"ru": "", "kk": "Курс"}})
    assert r.status_code == 422
    r = await c.patch(
        f"{API}/disciplines/{course}",
        json={
            "titles": {"ru": "Курс", "kk": "Курс kk", "en": ""},
            "direction": "fundamentals",
            "level": "beginner",
        },
    )
    assert r.status_code == 200
    assert (await c.post(f"{API}/disciplines/{course}/publish")).json() == {"status": "published"}
    d = (await c.get(f"{API}/disciplines/{course}")).json()
    assert d["titles"] == {"kk": "Курс kk", "ru": "Курс", "en": ""}
    actions = (
        (
            await session.execute(
                sa.text("SELECT action FROM audit_log WHERE entity_id = :id"), {"id": course}
            )
        )
        .scalars()
        .all()
    )
    assert "publish_discipline" in actions


async def test_not_admin_is_forbidden(client: tuple[httpx.AsyncClient, AsyncSession]) -> None:
    c, session = client
    user = User(
        id=uuid.uuid4(),
        email=f"u{uuid.uuid4().hex[:6]}@test.kz",
        full_name="Пользователь",
        role=UserRole.student,
    )
    session.add(user)
    await session.flush()
    c.state["user"] = user  # type: ignore[attr-defined]
    r = await c.get(f"{API}/disciplines")
    assert r.status_code == 403 and r.json()["code"] == "FORBIDDEN"
