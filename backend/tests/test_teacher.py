"""Преподаватель — автор курсов (ТЗ бэкенда, раздел 5; БД 1.7): создание и лимит, чужие курсы,
проверка курса администратором, права на остальные разделы админки."""

import uuid
from typing import Any

from conftest import API, Client

from app.models import User
from app.models.common import UserRole


async def _teacher(c: Client, *, can_create: bool = True, limit: int | None = None) -> User:
    u = await c.user(UserRole.teacher)
    u.can_create_courses = can_create
    u.course_limit = limit
    await c.session.flush()
    return u


async def _new_course(c: Client) -> str:
    code = f"T{uuid.uuid4().hex[:5]}"
    r = await c.http.post(
        f"{API}/admin/disciplines", json={"code": code, "slug": code.lower(), "title_ru": "Курс"}
    )
    assert r.status_code == 201, r.text
    cid = str(r.json()["id"])
    r = await c.http.patch(
        f"{API}/admin/disciplines/{cid}", json={"direction": "fundamentals", "level": "beginner"}
    )
    assert r.status_code == 200, r.text
    return cid


async def _lesson(c: Client, course: str) -> dict[str, str]:
    """Занятие с одним шагом теории; возвращает id занятия, шага и модуля."""
    h = c.http
    module = (await h.get(f"{API}/admin/disciplines/{course}")).json()["modules"][0]["id"]
    lid = (await h.post(f"{API}/admin/modules/{module}/lessons", json={"title_ru": "Урок"})).json()[
        "id"
    ]
    r = await h.put(
        f"{API}/admin/lessons/{lid}/steps",
        json={"steps": [{"kind": "theory", "titles": {"ru": "Раздел"}}]},
    )
    step = r.json()["steps"][0]["id"]
    r = await h.put(
        f"{API}/admin/steps/{step}/blocks?locale=ru",
        json={"blocks": [{"type": "paragraph", "text": "Текст"}]},
    )
    assert r.status_code == 200, r.text
    return {"lesson": lid, "step": step, "module": module}


# ---------- создание и лимит ----------


async def test_teacher_without_permission_cannot_create(client: Client) -> None:
    client.act_as(await _teacher(client, can_create=False))
    r = await client.http.post(
        f"{API}/admin/disciplines", json={"code": "X1", "slug": "x1", "title_ru": "Курс"}
    )
    assert r.status_code == 403 and r.json()["code"] == "FORBIDDEN"


async def test_course_limit(client: Client) -> None:
    teacher = await _teacher(client, limit=1)
    client.act_as(teacher)
    first = await _new_course(client)
    r = await client.http.post(
        f"{API}/admin/disciplines", json={"code": "X2", "slug": "x2", "title_ru": "Второй"}
    )
    assert r.status_code == 403 and r.json()["code"] == "COURSE_LIMIT"
    assert r.json()["errors"] == [{"created": 1, "limit": 1}]
    me = (await client.http.get(f"{API}/admin/me")).json()
    assert (me["courses_created"], me["course_limit"], me["can_create_courses"]) == (1, 1, True)

    # удалённый курс освобождает место
    assert (await client.http.delete(f"{API}/admin/disciplines/{first}")).status_code == 204
    await _new_course(client)


async def test_no_limit_means_unlimited_and_owner_is_creator(client: Client) -> None:
    teacher = await _teacher(client, limit=None)
    client.act_as(teacher)
    ids = [await _new_course(client) for _ in range(3)]
    listed = (await client.http.get(f"{API}/admin/disciplines")).json()
    assert {d["id"] for d in listed} == set(ids)
    assert all(d["owner"] == teacher.full_name for d in listed)


async def test_teacher_cannot_delete_published_once_course(client: Client) -> None:
    h = client.http
    teacher = await _teacher(client)
    client.act_as(teacher)
    course = await _new_course(client)
    client.act_as(await client.user(UserRole.admin))
    assert (await h.post(f"{API}/admin/disciplines/{course}/publish")).status_code == 200
    assert (await h.post(f"{API}/admin/disciplines/{course}/unpublish")).status_code == 200
    client.act_as(teacher)
    assert (await h.delete(f"{API}/admin/disciplines/{course}")).status_code == 403


# ---------- чужие курсы и закрытые разделы ----------


async def test_foreign_course_is_404_for_teacher(client: Client) -> None:
    h = client.http
    course = await _new_course(client)  # создаёт администратор
    ids = await _lesson(client, course)
    client.act_as(await _teacher(client))
    lesson, step = ids["lesson"], ids["step"]
    checks: list[Any] = [
        h.get(f"{API}/admin/disciplines/{course}"),
        h.get(f"{API}/admin/lessons/{lesson}/steps"),
        h.patch(f"{API}/admin/lessons/{lesson}", json={"duration_min": 10}),
        h.put(f"{API}/admin/lessons/{lesson}/steps", json={"steps": []}),
        h.get(f"{API}/admin/steps/{step}/blocks"),
        h.put(f"{API}/admin/steps/{step}/blocks", json={"blocks": []}),
        h.get(f"{API}/admin/lessons/{lesson}/preview"),
        h.post(f"{API}/admin/modules/{ids['module']}/lessons", json={"title_ru": "Х"}),
        h.get(f"{API}/admin/lessons/{lesson}/quiz"),
        h.post(f"{API}/admin/disciplines/{course}/reorder", json={"modules": []}),
        h.delete(f"{API}/admin/disciplines/{course}"),
    ]
    for pending in checks:
        r = await pending
        assert r.status_code == 404, (r.request.url, r.status_code)
    assert (await h.get(f"{API}/admin/disciplines")).json() == []


async def test_teacher_has_no_access_to_other_admin_sections(client: Client) -> None:
    h = client.http
    course = await _new_course(client)
    client.act_as(await _teacher(client))
    for method, url, body in [
        ("GET", "/admin/users", None),
        ("PATCH", f"/admin/users/{uuid.uuid4()}", {"role": "admin"}),
        ("POST", "/admin/terms", {"slug": "t", "terms": {}, "definitions": {}}),
        ("GET", "/admin/library", None),
        ("GET", "/admin/stats/hard-questions", None),
        ("POST", f"/admin/disciplines/{course}/publish", None),
        ("POST", f"/admin/disciplines/{course}/unpublish", None),
        ("POST", f"/admin/disciplines/{course}/return", {"comment": "x"}),
    ]:
        r = await h.request(method, f"{API}{url}", json=body)
        assert r.status_code == 403, (url, r.status_code)
    # чтение глоссария для панели «Термин» разрешено
    assert (await h.get(f"{API}/admin/terms")).status_code == 200


async def test_student_is_not_staff(client: Client) -> None:
    client.act_as(await client.user(UserRole.student))
    assert (await client.http.get(f"{API}/admin/me")).status_code == 403
    assert (await client.http.get(f"{API}/admin/disciplines")).status_code == 403


# ---------- проверка курса ----------


async def test_review_flow(client: Client) -> None:
    h = client.http
    teacher = await _teacher(client)
    admin = client.state["user"]
    client.act_as(teacher)
    course = await _new_course(client)
    ids = await _lesson(client, course)

    assert (await h.post(f"{API}/admin/disciplines/{course}/submit-review")).status_code == 200
    d = (await h.get(f"{API}/admin/disciplines/{course}")).json()
    assert d["list_status"] == "review" and d["review_requested_at"]
    # на проверке: чтение можно, правка — 409
    assert (await h.get(f"{API}/admin/lessons/{ids['lesson']}/steps")).status_code == 200
    for r in [
        await h.patch(f"{API}/admin/disciplines/{course}", json={"sequential": False}),
        await h.patch(f"{API}/admin/lessons/{ids['lesson']}", json={"duration_min": 5}),
        await h.put(f"{API}/admin/steps/{ids['step']}/blocks", json={"blocks": []}),
        await h.post(f"{API}/admin/disciplines/{course}/submit-review"),
        await h.delete(f"{API}/admin/disciplines/{course}"),
    ]:
        assert r.status_code == 409 and r.json()["code"] == "COURSE_ON_REVIEW", r.text
    # публиковать преподаватель не может
    assert (await h.post(f"{API}/admin/disciplines/{course}/publish")).status_code == 403

    client.act_as(admin)
    review = (await h.get(f"{API}/admin/disciplines?status=review")).json()
    assert [x["id"] for x in review] == [course]
    r = await h.post(f"{API}/admin/disciplines/{course}/return", json={"comment": "  "})
    assert r.status_code == 422
    r = await h.post(f"{API}/admin/disciplines/{course}/return", json={"comment": "Дополните"})
    assert r.status_code == 200, r.text
    assert (await h.get(f"{API}/admin/disciplines?status=review")).json() == []

    # после возврата курс снова правится; комментарий виден
    client.act_as(teacher)
    d = (await h.get(f"{API}/admin/disciplines/{course}")).json()
    assert (d["list_status"], d["review_comment"]) == ("returned", "Дополните")
    r = await h.patch(f"{API}/admin/disciplines/{course}", json={"sequential": False})
    assert r.status_code == 200, r.text
    # повторная отправка очищает комментарий
    assert (await h.post(f"{API}/admin/disciplines/{course}/submit-review")).status_code == 200
    d = (await h.get(f"{API}/admin/disciplines/{course}")).json()
    assert d["review_comment"] is None and d["list_status"] == "review"

    # возврат курса не на проверке — 409
    client.act_as(admin)
    assert (await h.post(f"{API}/admin/disciplines/{course}/publish")).status_code == 200
    d = (await h.get(f"{API}/admin/disciplines/{course}")).json()
    assert d["list_status"] == "published"
    assert d["review_requested_at"] is None and d["review_comment"] is None
    r = await h.post(f"{API}/admin/disciplines/{course}/return", json={"comment": "Ещё"})
    assert r.status_code == 409 and r.json()["code"] == "NOT_ON_REVIEW"


async def test_admin_cannot_submit_review(client: Client) -> None:
    course = await _new_course(client)
    r = await client.http.post(f"{API}/admin/disciplines/{course}/submit-review")
    assert r.status_code == 403


# ---------- пользователи ----------


async def test_users_list_and_course_permission(client: Client) -> None:
    h = client.http
    teacher = await _teacher(client, can_create=False)
    listed = (await h.get(f"{API}/admin/users?q={teacher.email}")).json()
    assert [u["id"] for u in listed] == [str(teacher.id)] and listed[0]["courses_created"] == 0

    r = await h.patch(
        f"{API}/admin/users/{teacher.id}", json={"can_create_courses": True, "course_limit": 2}
    )
    assert r.status_code == 200, r.text
    assert (r.json()["can_create_courses"], r.json()["course_limit"]) == (True, 2)
    # лимит можно снять: null — без ограничений
    r = await h.patch(f"{API}/admin/users/{teacher.id}", json={"course_limit": None})
    assert r.json()["course_limit"] is None and r.json()["can_create_courses"] is True

    # смена роли на student сбрасывает разрешение
    r = await h.patch(f"{API}/admin/users/{teacher.id}", json={"role": "student"})
    assert r.status_code == 200 and r.json()["can_create_courses"] is False
    # студенту разрешение не выдаётся
    r = await h.patch(f"{API}/admin/users/{teacher.id}", json={"can_create_courses": True})
    assert r.status_code == 422
    r = await h.patch(
        f"{API}/admin/users/{teacher.id}", json={"role": "teacher", "can_create_courses": True}
    )
    assert r.status_code == 200 and r.json()["can_create_courses"] is True
    r = await h.patch(f"{API}/admin/users/{teacher.id}", json={"course_limit": 0})
    assert r.status_code == 422
    # себе роль менять нельзя
    me = client.state["user"]
    r = await h.patch(f"{API}/admin/users/{me.id}", json={"role": "student"})
    assert r.status_code == 409 and r.json()["code"] == "SELF_CHANGE"
