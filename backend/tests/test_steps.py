"""Шаги занятия: шаг-вопрос в админке, ответы пользователя, состояния шагов, правило
«занятие пройдено», проверка перед публикацией (ТЗ общее, 3.2; ТЗ бэкенда, 7.1 и 7.4)."""

from typing import Any

from conftest import API, Client
from test_enrollment import _course
from test_learning import _question

from app.models.common import UserRole


async def _add_question_step(c: Client, lesson_id: str) -> dict[str, Any]:
    """Добавить в конец занятия шаг-вопрос; вернуть шаги из ответа PUT."""
    h = c.http
    steps = (await h.get(f"{API}/admin/lessons/{lesson_id}/steps")).json()["steps"]
    body = [{"id": s["id"], "kind": s["kind"], "titles": s["titles"]} for s in steps]
    r = await h.put(
        f"{API}/admin/lessons/{lesson_id}/steps",
        json={"steps": [*body, {"kind": "question", "titles": {}}]},
    )
    assert r.status_code == 200, r.text
    return dict(r.json())


async def test_question_step_flow(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c, modules=1)
    lesson = course["lessons"][0]

    # шаг-вопрос без вопроса — занятие нельзя опубликовать
    steps = (await _add_question_step(c, lesson["id"]))["steps"]
    assert [(s["number"], s["kind"]) for s in steps] == [(1, "theory"), (2, "question")]
    qstep = steps[1]["id"]
    r = await h.put(f"{API}/admin/lessons/{lesson['id']}/status", json={"status": "published"})
    assert r.status_code == 422 and r.json()["errors"] == [
        {"field": "steps.2", "code": "stepNoQuestion"}
    ]
    # блоки у шага-вопроса не бывают
    r = await h.get(f"{API}/admin/steps/{qstep}/blocks")
    assert r.status_code == 409 and r.json()["code"] == "STEP_KIND_MISMATCH"

    r = await h.put(f"{API}/admin/steps/{qstep}/question", json=_question("Сколько?", 1))
    assert r.status_code == 200, r.text
    question = r.json()["question"]
    assert question["prompts"]["en"] == "Сколько? en" and question["correct"] == 1
    r = await h.put(f"{API}/admin/lessons/{lesson['id']}/status", json={"status": "published"})
    assert r.status_code == 200, r.text
    preview = (await h.get(f"{API}/admin/lessons/{lesson['id']}/preview?step=2")).json()
    assert preview["kind"] == "question" and len(preview["question"]["options"]) == 3

    # тот же вопрос с новым текстом и верным вариантом: id вариантов сохраняются
    edited = _question("Сколько же?", 2)
    edited["options"] = [{"id": o["id"], "texts": o["texts"]} for o in question["options"]]
    r = await h.put(f"{API}/admin/steps/{qstep}/question", json=edited)
    assert r.status_code == 200, r.text
    after = r.json()["question"]
    assert after["id"] == question["id"] and after["correct"] == 2
    options = [o["id"] for o in after["options"]]

    # гость видит список шагов и сам вопрос, но ответить не может
    page_url = f"{API}/disciplines/{course['slug']}/lessons/{lesson['slug']}"
    c.state.pop("user")
    page = (await h.get(page_url)).json()
    assert [s["kind"] for s in page["steps"]] == ["theory", "question"]
    assert page["steps"][1]["state"] is None and "quiz" in page["lesson"]["parts"]
    step = (await h.get(f"{page_url}/steps/2?locale=kk")).json()
    assert step["question"]["prompt"] == "Сколько же?" and step["fallback_locale"] == "ru"
    assert "correct" not in str(step["question"]) and step["can_answer"] is False
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"option_id": options[2]})
    assert r.status_code == 401

    student = await c.user()
    c.act_as(student)
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"option_id": options[2]})
    assert r.status_code == 403 and r.json()["code"] == "ENROLLMENT_REQUIRED"
    assert (await h.post(f"{API}/disciplines/{course['id']}/enroll")).status_code == 200

    # неверный ответ: объяснение есть, верного варианта нет; шаг «пробовал»
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"option_id": options[0]})
    assert r.status_code == 200, r.text
    wrong = r.json()
    assert wrong["is_correct"] is False and wrong["explanation"] == "Потому что"
    assert wrong["correct_option_id"] is None and wrong["solved"] is False
    assert wrong["lesson_status"] == "in_progress"
    page = (await h.get(page_url)).json()
    assert [s["state"] for s in page["steps"]] == ["new", "tried"] and page["last_step"] == 2
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"option_id": lesson["id"]})
    assert r.status_code == 422

    # верный ответ решает шаг; занятие пройдено, когда открыта и теория
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"option_id": options[2]})
    right = r.json()
    assert right["is_correct"] and right["correct_option_id"] == options[2]
    assert right["solved"] and right["lesson_status"] == "in_progress"
    theory = (await h.get(f"{page_url}/steps/1")).json()
    r = await h.put(f"{API}/lessons/{lesson['id']}/progress", json={"step_id": theory["id"]})
    assert r.json() == {"status": "completed", "last_step": 1}

    # после неверной попытки решённый шаг остаётся решённым; последний ответ виден в шаге
    await h.post(f"{API}/steps/{qstep}/answers", json={"option_id": options[1]})
    step = (await h.get(f"{page_url}/steps/2")).json()
    assert step["solved"] and step["answer"]["is_correct"] is False
    assert step["answer"]["option_id"] == options[1] and step["can_answer"]
    page = (await h.get(page_url)).json()
    assert [s["state"] for s in page["steps"]] == ["viewed", "solved"]
    assert page["status"] == "completed"

    # шаг чужого занятия в прогрессе — 404; несуществующий номер шага — 404
    r = await h.put(f"{API}/lessons/{lesson['id']}/progress", json={"step_id": lesson["id"]})
    assert r.status_code == 404
    assert (await h.get(f"{page_url}/steps/9")).status_code == 404

    # удалить шаг-вопрос можно и с ответами — ответы уходят вместе с ним
    c.act_as(await c.user(UserRole.admin))
    r = await h.put(
        f"{API}/admin/lessons/{lesson['id']}/steps",
        json={"steps": [{"id": theory["id"], "kind": "theory", "titles": {"ru": "Раздел"}}]},
    )
    assert r.status_code == 200 and len(r.json()["steps"]) == 1

    # новый шаг в пройденном занятии: отметка «пройдено» снимается, пока шаг не пройден
    await _add_question_step(c, lesson["id"])
    c.act_as(student)
    page = (await h.get(page_url)).json()
    assert page["status"] == "in_progress"
    assert [s["state"] for s in page["steps"]] == ["viewed", "new"]


async def test_text_question_step(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c, modules=1)
    lesson = course["lessons"][0]
    qstep = (await _add_question_step(c, lesson["id"]))["steps"][1]["id"]
    body = {
        "kind": "text",
        "prompts": {"ru": "Какой вентиль?"},
        "explanations": {"ru": "Адамара"},
        "accepted": [{"text": "H", "locale": None}, {"text": "Адамара", "locale": "ru"}],
    }
    r = await h.put(f"{API}/admin/steps/{qstep}/question", json=body)
    assert r.status_code == 200, r.text

    c.act_as(await c.user())
    await h.post(f"{API}/disciplines/{course['id']}/enroll")
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"text": "X"})
    assert r.json()["is_correct"] is False and r.json()["accepted"] is None
    r = await h.post(f"{API}/steps/{qstep}/answers", json={"text": "  адамара "})
    assert r.json()["is_correct"] and "H" in r.json()["accepted"]
    r = await h.post(f"{API}/steps/{qstep}/answers", json={})
    assert r.status_code == 422
