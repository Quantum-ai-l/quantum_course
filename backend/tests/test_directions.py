"""Направления и уровень курса (ТЗ бэкенда, 7.1 п. 7 и раздел 8; БД 1.8)."""

import uuid
from typing import Any

from conftest import API, Client

from app.models import DisciplineAuthor
from app.models.common import UserRole


async def _course(
    c: Client,
    *,
    direction: str | None = "algorithms",
    level: str | None = "advanced",
    title: str = "Курс",
    publish: bool = True,
) -> dict[str, Any]:
    h = c.http
    code = f"D{uuid.uuid4().hex[:5]}"
    r = await h.post(
        f"{API}/admin/disciplines", json={"code": code, "slug": code.lower(), "title_ru": title}
    )
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    course = (await h.get(f"{API}/admin/disciplines/{cid}")).json()
    r = await h.post(
        f"{API}/admin/modules/{course['modules'][0]['id']}/lessons", json={"title_ru": "Урок"}
    )
    lid = r.json()["id"]
    r = await h.put(
        f"{API}/admin/lessons/{lid}/steps",
        json={"steps": [{"kind": "theory", "titles": {"ru": "Начало"}}]},
    )
    step = r.json()["steps"][0]["id"]
    blocks = [{"type": "paragraph", "text": "Текст"}]
    await h.put(f"{API}/admin/steps/{step}/blocks?locale=ru", json={"blocks": blocks})
    await h.put(f"{API}/admin/lessons/{lid}/status", json={"status": "published"})
    r = await h.patch(
        f"{API}/admin/disciplines/{cid}", json={"direction": direction, "level": level}
    )
    assert r.status_code == 200, r.text
    if publish:
        r = await h.post(f"{API}/admin/disciplines/{cid}/publish")
        assert r.status_code == 200, r.text
    return {"id": cid, "code": code, "slug": code.lower()}


async def test_directions_courses_count(client: Client) -> None:
    h = client.http
    before = {d["slug"]: d["courses_count"] for d in (await h.get(f"{API}/directions")).json()}
    assert list(before) == ["fundamentals", "algorithms", "qml", "programming", "hardware"]
    await _course(client, direction="qml", level="beginner")
    await _course(client, direction="qml", level="beginner", publish=False)  # черновик не считается
    after = (await h.get(f"{API}/directions?locale=en")).json()
    by = {d["slug"]: d for d in after}
    assert by["qml"]["courses_count"] == before["qml"] + 1
    assert by["qml"]["title"] == "Quantum machine learning"
    assert (await h.get(f"{API}/directions?locale=kk")).json()[0]["title"] == (
        "Кванттық есептеулер негіздері"
    )


async def test_catalog_filters_and_fields(client: Client) -> None:
    h = client.http
    a = await _course(client, direction="algorithms", level="advanced", title="Уникальныйалго")
    b = await _course(client, direction="hardware", level="beginner", title="Уникальныйжелезо")

    def codes(rows: list[dict[str, Any]]) -> set[str]:
        return {r["code"] for r in rows}

    rows = (await h.get(f"{API}/disciplines?level=advanced&direction=algorithms")).json()
    assert a["code"] in codes(rows) and b["code"] not in codes(rows)
    item = next(r for r in rows if r["code"] == a["code"])
    assert item["level"] == "advanced"
    assert item["direction"] == {"slug": "algorithms", "title": "Квантовые алгоритмы"}
    assert item["authors"] == []  # владелец — администратор
    rows = (await h.get(f"{API}/disciplines?level=beginner&direction=hardware")).json()
    assert b["code"] in codes(rows) and a["code"] not in codes(rows)
    assert (await h.get(f"{API}/disciplines?level=expert")).status_code == 422
    # SpinQ: у этих курсов лабораторных на устройстве нет
    rows = (await h.get(f"{API}/disciplines?spinq=true")).json()
    assert a["code"] not in codes(rows)
    assert a["code"] in codes((await h.get(f"{API}/disciplines?spinq=false")).json())


async def test_catalog_search_by_author_and_direction(client: Client) -> None:
    h = client.http
    teacher = await client.user(UserRole.teacher)
    teacher.full_name = "Зиядбеков Уникум"
    await client.session.flush()
    client.act_as(teacher)
    teacher.can_create_courses = True
    await client.session.flush()
    own = await _course(client, direction="programming", level="beginner", publish=False)
    admin = await client.user(UserRole.admin)
    client.act_as(admin)
    assert (await h.post(f"{API}/admin/disciplines/{own['id']}/publish")).status_code == 200
    other = await _course(client, direction="hardware", level="beginner")

    rows = (await h.get(f"{API}/disciplines?q=зиядбеков")).json()
    assert [r["code"] for r in rows] == [own["code"]]
    assert rows[0]["authors"] == ["Зиядбеков Уникум"]

    client.session.add(
        DisciplineAuthor(
            discipline_id=uuid.UUID(other["id"]), display_name="Мадияр Особый", position=1
        )
    )
    await client.session.flush()
    rows = (await h.get(f"{API}/disciplines?q=особый")).json()
    assert [r["code"] for r in rows] == [other["code"]]
    assert rows[0]["authors"] == ["Мадияр Особый"]

    rows = (await h.get(f"{API}/disciplines?q=оборудование&locale=ru")).json()
    assert other["code"] in {r["code"] for r in rows}
    rows = (await h.get(f"{API}/disciplines?q=Quantum hardware&locale=en")).json()
    assert other["code"] in {r["code"] for r in rows}


async def test_publish_requires_direction_and_level(client: Client) -> None:
    h = client.http
    c = await _course(client, direction=None, level=None, publish=False)
    r = await h.post(f"{API}/admin/disciplines/{c['id']}/publish")
    assert r.status_code == 422
    errors = r.json()["errors"]
    assert {"field": "direction", "code": "required"} in errors
    assert {"field": "level", "code": "required"} in errors
    d = (await h.get(f"{API}/admin/disciplines/{c['id']}")).json()
    assert d["direction"] is None and d["level"] is None
    r = await h.patch(f"{API}/admin/disciplines/{c['id']}", json={"level": "beginner"})
    assert r.status_code == 200
    errors = (await h.post(f"{API}/admin/disciplines/{c['id']}/publish")).json()["errors"]
    assert errors == [{"field": "direction", "code": "required"}]


async def test_patch_unknown_direction(client: Client) -> None:
    h = client.http
    c = await _course(client, publish=False)
    r = await h.patch(f"{API}/admin/disciplines/{c['id']}", json={"direction": "nope"})
    assert r.status_code == 422
    assert r.json()["errors"] == [{"field": "direction", "code": "unknown"}]
    assert (
        await h.patch(f"{API}/admin/disciplines/{c['id']}", json={"level": "x"})
    ).status_code == 422
    d = (await h.get(f"{API}/admin/disciplines/{c['id']}")).json()
    assert d["direction"] == "algorithms" and d["level"] == "advanced"
    rows = (await h.get(f"{API}/admin/disciplines")).json()
    assert next(x for x in rows if x["id"] == c["id"])["direction"] == "algorithms"
    # null снимает значения
    await h.patch(f"{API}/admin/disciplines/{c['id']}", json={"direction": None, "level": None})
    d = (await h.get(f"{API}/admin/disciplines/{c['id']}")).json()
    assert d["direction"] is None and d["level"] is None
