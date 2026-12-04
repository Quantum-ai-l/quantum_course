"""Тесты занятия, попытки, прогресс, кабинет, глоссарий, библиотека и файлы через HTTP.

Запросы идут в настоящую БД внутри транзакции теста (всё откатывается);
пользователь подставляется вместо проверки JWT, хранилище S3 — словарём в памяти.
"""

import uuid
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession

from app.api.deps import _load_user
from app.db.session import get_session
from app.main import app
from app.models import User
from app.models.common import UserRole
from app.services import storage

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


class Client:
    def __init__(self, http: httpx.AsyncClient, session: AsyncSession, state: dict[str, User]):
        self.http, self.session, self.state = http, session, state

    async def user(self, role: UserRole = UserRole.student) -> User:
        u = User(
            id=uuid.uuid4(),
            email=f"u{uuid.uuid4().hex[:8]}@test.kz",
            full_name="Тест",
            role=role,
        )
        self.session.add(u)
        await self.session.flush()
        return u

    def act_as(self, user: User) -> None:
        self.state["user"] = user


@pytest.fixture
async def client(db: AsyncConnection, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[Client]:
    session = AsyncSession(
        bind=db, join_transaction_mode="create_savepoint", expire_on_commit=False
    )
    state: dict[str, User] = {}
    objects: dict[str, bytes] = {}

    async def put(bucket: str, key: str, data: bytes, mime: str) -> None:
        objects[key] = data

    async def get(bucket: str, key: str) -> bytes:
        return objects[key]

    monkeypatch.setattr(storage, "put_object", put)
    monkeypatch.setattr(storage, "get_object", get)

    async def _session() -> AsyncIterator[AsyncSession]:
        yield session
        await session.flush()

    async def _user() -> User | None:
        return state.get("user")

    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[_load_user] = _user
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        c = Client(http, session, state)
        c.act_as(await c.user(UserRole.admin))
        yield c
    app.dependency_overrides.clear()
    await session.close()


async def _published_course(c: Client) -> dict[str, Any]:
    """Курс из одного опубликованного занятия с текстом."""
    h = c.http
    code = f"T{uuid.uuid4().hex[:4]}"
    r = await h.post(
        f"{API}/admin/disciplines", json={"code": code, "slug": code.lower(), "title_ru": "Курс"}
    )
    assert r.status_code == 201, r.text
    course = (await h.get(f"{API}/admin/disciplines/{r.json()['id']}")).json()
    lesson_id = (
        await h.post(
            f"{API}/admin/modules/{course['modules'][0]['id']}/lessons", json={"title_ru": "Урок"}
        )
    ).json()["id"]
    blocks = [
        {"type": "heading", "level": 2, "text": "Начало"},
        {"type": "paragraph", "text": "Текст"},
    ]
    r = await h.put(f"{API}/admin/lessons/{lesson_id}/blocks?locale=ru", json={"blocks": blocks})
    assert r.status_code == 200, r.text
    await h.put(f"{API}/admin/lessons/{lesson_id}/status", json={"status": "published"})
    assert (await h.post(f"{API}/admin/disciplines/{course['id']}/publish")).status_code == 200
    course = (await h.get(f"{API}/admin/disciplines/{course['id']}")).json()
    return {"id": course["id"], "slug": course["slug"], "lesson": course["lessons"][0]}


def _question(prompt: str, correct: int = 0, ids: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "id": (ids or {}).get("id"),
        "prompts": {"ru": prompt, "kk": "", "en": f"{prompt} en"},
        "explanations": {"ru": "Потому что", "kk": "", "en": ""},
        "options": [
            {"id": (ids or {}).get("options", [None, None, None])[k], "texts": {"ru": t}}
            for k, t in enumerate(["А", "Б", "В"])
        ],
        "correct": correct,
    }


async def test_quiz_attempt_progress_and_dashboard(client: Client) -> None:
    c, h = client, client.http
    course = await _published_course(c)
    lesson = course["lesson"]

    # тест занятия: проверка русских текстов, сохранение
    bad = _question("")
    r = await h.put(f"{API}/admin/lessons/{lesson['id']}/quiz", json={"questions": [bad]})
    assert r.status_code == 422 and r.json()["code"] == "QUIZ_INVALID"
    r = await h.put(
        f"{API}/admin/lessons/{lesson['id']}/quiz",
        json={"questions": [_question("Первый", 1), _question("Второй", 0)]},
    )
    assert r.status_code == 200, r.text
    quiz = r.json()
    assert [q["correct"] for q in quiz["questions"]] == [1, 0]
    assert quiz["questions"][0]["prompts"]["en"] == "Первый en"

    student = await c.user()
    c.act_as(student)
    page = (
        await h.get(f"{API}/disciplines/{course['slug']}/lessons/{lesson['slug']}?locale=en")
    ).json()
    assert page["quiz_id"] == quiz["id"]

    # попытка: вопросы без верного ответа, ответ на английском
    r = await h.post(f"{API}/quizzes/{quiz['id']}/attempts?locale=en")
    assert r.status_code == 201, r.text
    attempt = r.json()
    assert attempt["questions"][0]["prompt"] == "Первый en"
    assert "correct" not in str(attempt["questions"][0]["options"])
    q1, q2 = attempt["questions"]
    r = await h.post(
        f"{API}/quiz-attempts/{attempt['id']}/answers",
        json={"question_id": q1["id"], "option_id": q1["options"][1]["id"]},
    )
    assert r.json()["is_correct"] is True and r.json()["explanation"] == "Потому что"
    r = await h.post(
        f"{API}/quiz-attempts/{attempt['id']}/answers",
        json={"question_id": q1["id"], "option_id": q1["options"][0]["id"]},
    )
    assert r.status_code == 409 and r.json()["code"] == "QUESTION_ALREADY_ANSWERED"

    # повторный старт продолжает ту же попытку
    again = (await h.post(f"{API}/quizzes/{quiz['id']}/attempts")).json()
    assert again["id"] == attempt["id"] and again["questions"][0]["answer"]["is_correct"]

    # чужая попытка не видна
    c.act_as(await c.user())
    r = await h.post(f"{API}/quiz-attempts/{attempt['id']}/finish")
    assert r.status_code == 404
    c.act_as(student)

    # дочитал до конца, но тест не завершён — занятие ещё не пройдено
    r = await h.put(
        f"{API}/lessons/{lesson['id']}/progress",
        json={"last_anchor": "nachalo", "time_spent_delta": 90, "reached_end": True},
    )
    assert r.json()["status"] == "in_progress"

    await h.post(
        f"{API}/quiz-attempts/{attempt['id']}/answers",
        json={"question_id": q2["id"], "option_id": q2["options"][2]["id"]},
    )
    done = (await h.post(f"{API}/quiz-attempts/{attempt['id']}/finish")).json()
    assert done["finished"] and (done["score"], done["max_score"]) == (1, 2)
    r = await h.post(f"{API}/quiz-attempts/{attempt['id']}/finish")
    assert r.status_code == 409 and r.json()["code"] == "QUIZ_ALREADY_FINISHED"

    progress = (await h.get(f"{API}/me/disciplines/{course['slug']}/progress")).json()
    assert progress["enrolled"] and progress["completed"] == [lesson["number"]]

    dash = (await h.get(f"{API}/me/dashboard")).json()
    assert [(x["discipline"]["slug"], x["done"], x["total"]) for x in dash["courses"]] == [
        (course["slug"], 1, 1)
    ]
    assert dash["continue"] is None  # последнее занятие курса пройдено
    assert dash["stats"]["lessons_done"] == 1
    assert dash["stats"]["quizzes_passed"] == 0  # 1 из 2 ниже порога 0.6
    assert dash["recent_quizzes"][0]["score"] == 1
    results = (await h.get(f"{API}/me/quiz-results?discipline={course['slug']}")).json()
    assert results[0]["attempts"] == 1

    # администратор меняет верный ответ у вопроса с ответами: старый скрыт, создан новый
    c.act_as(await c.user(UserRole.admin))
    edited = _question("Первый (новый)", 2)
    first = quiz["questions"][0]
    edited["id"] = first["id"]
    edited["options"] = [
        {"id": o["id"], "texts": {"ru": t}} for o, t in zip(first["options"], "АБВ", strict=True)
    ]
    same = _question("Второй, новый текст", 0)
    second = quiz["questions"][1]
    same["id"] = second["id"]
    same["options"] = [
        {"id": o["id"], "texts": {"ru": t}} for o, t in zip(second["options"], "АБВ", strict=True)
    ]
    r = await h.put(f"{API}/admin/lessons/{lesson['id']}/quiz", json={"questions": [edited, same]})
    assert r.status_code == 200, r.text
    new = r.json()["questions"]
    assert new[0]["id"] != first["id"] and new[1]["id"] == second["id"]
    assert new[1]["prompts"]["ru"] == "Второй, новый текст"

    # в старой попытке видны вопросы, на которые отвечали
    c.act_as(student)
    latest = (await h.get(f"{API}/quizzes/{quiz['id']}/attempts/latest")).json()
    assert latest["id"] == attempt["id"] and len(latest["questions"]) == 2
    fresh = (await h.post(f"{API}/quizzes/{quiz['id']}/attempts")).json()
    assert fresh["id"] != attempt["id"]
    assert [q["prompt"] for q in fresh["questions"]] == ["Первый (новый)", "Второй, новый текст"]


async def test_guest_and_drafts(client: Client) -> None:
    c, h = client, client.http
    course = await _published_course(c)
    c.state.pop("user")
    r = await h.put(f"{API}/lessons/{course['lesson']['id']}/progress", json={})
    assert r.status_code == 401
    # черновик занятия недоступен пользователю
    c.act_as(await c.user(UserRole.admin))
    await h.put(f"{API}/admin/lessons/{course['lesson']['id']}/status", json={"status": "draft"})
    c.act_as(await c.user())
    r = await h.put(f"{API}/lessons/{course['lesson']['id']}/progress", json={})
    assert r.status_code == 404


async def test_terms_library_and_files(client: Client) -> None:
    c, h = client, client.http
    course = await _published_course(c)
    slug = f"t-{uuid.uuid4().hex[:6]}"
    body = {
        "slug": slug,
        "terms": {"ru": "Кубит", "en": "Qubit"},
        "definitions": {"ru": "Единица", "en": ""},
    }
    r = await h.post(f"{API}/admin/terms", json=body)
    assert r.status_code == 422  # английский термин без определения
    body["definitions"]["en"] = "Unit"
    r = await h.post(f"{API}/admin/terms", json=body)
    assert r.status_code == 201, r.text
    term = r.json()
    assert (await h.post(f"{API}/admin/terms", json=body)).json()["code"] == "SLUG_TAKEN"

    # термин в тексте занятия: удалить и сменить slug нельзя
    lesson_id = course["lesson"]["id"]
    blocks = [{"type": "paragraph", "text": f"Это [[термин:{slug}|кубит]]."}]
    r = await h.put(f"{API}/admin/lessons/{lesson_id}/blocks?locale=ru", json={"blocks": blocks})
    assert r.status_code == 200, r.text
    r = await h.delete(f"{API}/admin/terms/{term['id']}")
    assert r.status_code == 409 and r.json()["code"] == "TERM_IN_USE"
    r = await h.patch(f"{API}/admin/terms/{term['id']}", json={**body, "slug": f"{slug}-x"})
    assert r.status_code == 409
    r = await h.patch(
        f"{API}/admin/terms/{term['id']}",
        json={**body, "terms": {"ru": "Кубит!"}, "definitions": {"ru": "Новая"}},
    )
    assert r.json()["terms"] == {"kk": "", "ru": "Кубит!", "en": ""} and r.json()["lessons"] == 1

    # рисунок: файл загружается и попадает в занятие
    r = await h.post(f"{API}/files", files={"file": ("рисунок.png", PNG, "image/png")})
    assert r.status_code == 201, r.text
    image = r.json()
    assert image["mime_type"] == "image/png"
    r = await h.post(f"{API}/files", files={"file": ("x.exe", b"MZ\x90\x00\x03", "image/png")})
    assert r.status_code == 422 and r.json()["code"] == "FILE_TYPE_NOT_ALLOWED"
    figure = {"type": "figure", "file_id": image["id"], "alt": "Схема", "caption": "Рис. 1"}
    r = await h.put(
        f"{API}/admin/lessons/{lesson_id}/blocks?locale=ru",
        json={"blocks": [*blocks, figure]},
    )
    assert r.status_code == 200, r.text
    assert f'src="/api/v1/files/{image["id"]}"' in r.json()["html"]
    got = (await h.get(f"{API}/admin/lessons/{lesson_id}/blocks?locale=ru")).json()["blocks"][1]
    assert got["file_id"] == image["id"] and got["alt"] == "Схема"
    no_alt = {**figure, "alt": ""}
    r = await h.put(f"{API}/admin/lessons/{lesson_id}/blocks?locale=ru", json={"blocks": [no_alt]})
    assert r.status_code == 422

    # рисунок занятия виден гостю; файл, который нигде не используется, — нет
    c.state.pop("user")
    r = await h.get(f"{API}/files/{image['id']}")
    assert r.status_code == 200 and r.content == PNG
    c.act_as(await c.user(UserRole.admin))
    other = (await h.post(f"{API}/files", files={"file": ("a.json", b'{"00": 10}')})).json()
    c.act_as(await c.user())
    assert (await h.get(f"{API}/files/{other['id']}")).status_code == 404

    # библиотека
    c.act_as(await c.user(UserRole.admin))
    item = {
        "kind": "textbook",
        "discipline_id": course["id"],
        "title": "Учебник",
        "year": 2020,
        "url": "javascript:alert(1)",
    }
    assert (await h.post(f"{API}/admin/library", json=item)).status_code == 422
    item["url"] = "https://example.org"
    r = await h.post(f"{API}/admin/library", json=item)
    assert r.status_code == 201, r.text
    item_id = r.json()["id"]
    r = await h.patch(f"{API}/admin/library/{item_id}", json={**item, "title": "Новый"})
    assert r.json()["title"] == "Новый"
    public = (await h.get(f"{API}/library?discipline={course['slug']}")).json()
    assert [x["title"] for x in public] == ["Новый"]
    assert (await h.delete(f"{API}/admin/library/{item_id}")).status_code == 204

    # не администратор
    c.act_as(await c.user())
    assert (await h.get(f"{API}/admin/terms")).status_code == 403
    assert (await h.post(f"{API}/files", files={"file": ("a.png", PNG)})).status_code == 403
