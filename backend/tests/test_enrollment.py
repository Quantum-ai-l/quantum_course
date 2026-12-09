"""Запись на курс, модуль для ознакомления, модули по порядку, контрольные задания
(ТЗ общее, 3.1; ТЗ бэкенда, 7.4 и критерии приёмки)."""

import uuid
from typing import Any

from conftest import API, Client
from test_learning import _question

from app.models.common import UserRole
from app.services.quizzes import normalize_answer


async def _course(c: Client, modules: int = 2) -> dict[str, Any]:
    """Опубликованный курс: в каждом модуле одно занятие с текстом."""
    h = c.http
    code = f"E{uuid.uuid4().hex[:4]}"
    r = await h.post(
        f"{API}/admin/disciplines", json={"code": code, "slug": code.lower(), "title_ru": "Курс"}
    )
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    for n in range(2, modules + 1):
        r = await h.post(
            f"{API}/admin/disciplines/{cid}/modules", json={"titles": {"ru": f"Модуль {n}"}}
        )
        assert r.status_code == 201, r.text
    course = (await h.get(f"{API}/admin/disciplines/{cid}")).json()
    for m in course["modules"]:
        r = await h.post(
            f"{API}/admin/modules/{m['id']}/lessons", json={"title_ru": f"Урок {m['number']}"}
        )
        lid = r.json()["id"]
        r = await h.put(
            f"{API}/admin/lessons/{lid}/steps",
            json={"steps": [{"kind": "theory", "titles": {"ru": "Раздел"}}]},
        )
        step = r.json()["steps"][0]["id"]
        blocks = [{"type": "paragraph", "text": "Секрет"}]
        r = await h.put(f"{API}/admin/steps/{step}/blocks?locale=ru", json={"blocks": blocks})
        assert r.status_code == 200, r.text
        await h.put(f"{API}/admin/lessons/{lid}/status", json={"status": "published"})
    r = await h.patch(
        f"{API}/admin/disciplines/{cid}", json={"direction": "fundamentals", "level": "beginner"}
    )
    assert r.status_code == 200, r.text
    assert (await h.post(f"{API}/admin/disciplines/{cid}/publish")).status_code == 200
    return (await h.get(f"{API}/admin/disciplines/{cid}")).json()


def _text_question(prompt: str, *answers: str) -> dict[str, Any]:
    return {
        "kind": "text",
        "prompts": {"ru": prompt},
        "explanations": {"ru": "Так и есть"},
        "accepted": [{"text": a, "locale": None} for a in answers],
    }


async def _lesson(c: Client, course: dict[str, Any], number: int) -> dict[str, Any]:
    lesson = next(x for x in course["lessons"] if x["number"] == number)
    r = await c.http.get(f"{API}/disciplines/{course['slug']}/lessons/{lesson['slug']}")
    assert r.status_code == 200, r.text
    return dict(r.json())


async def _step(c: Client, course: dict[str, Any], number: int, step: int = 1) -> Any:
    lesson = next(x for x in course["lessons"] if x["number"] == number)
    return await c.http.get(
        f"{API}/disciplines/{course['slug']}/lessons/{lesson['slug']}/steps/{step}"
    )


async def _view(c: Client, lesson: dict[str, Any]) -> dict[str, Any]:
    """Открыть единственный шаг занятия (как фронт после показа шага)."""
    step = await _step_id(c, lesson)
    r = await c.http.put(f"{API}/lessons/{lesson['id']}/progress", json={"step_id": step})
    assert r.status_code == 200, r.text
    return dict(r.json())


async def _step_id(c: Client, lesson: dict[str, Any]) -> str:
    slug = lesson["discipline"]["slug"]
    r = await c.http.get(f"{API}/disciplines/{slug}/lessons/{lesson['lesson']['slug']}/steps/1")
    assert r.status_code == 200, r.text
    return str(r.json()["id"])


async def _attempt(c: Client, quiz_id: str, answers: list[dict[str, Any]]) -> dict[str, Any]:
    """Пройти попытку: answers — тело ответа на каждый вопрос по порядку."""
    h = c.http
    r = await h.post(f"{API}/quizzes/{quiz_id}/attempts")
    assert r.status_code == 201, r.text
    attempt = r.json()
    for q, body in zip(attempt["questions"], answers, strict=True):
        r = await h.post(
            f"{API}/quiz-attempts/{attempt['id']}/answers", json={"question_id": q["id"], **body}
        )
        assert r.status_code == 200, r.text
    r = await h.post(f"{API}/quiz-attempts/{attempt['id']}/finish")
    assert r.status_code == 200, r.text
    return dict(r.json())


def test_normalize_answer() -> None:
    assert normalize_answer("  Адамара ") == normalize_answer("адамара")
    assert normalize_answer("Ёлка") == "елка"
    assert (
        normalize_answer("0,64") == normalize_answer(".64") == normalize_answer("0.640") == "0.64"
    )
    assert normalize_answer("10") == "10" and normalize_answer("nan") == "nan"
    assert normalize_answer("вентиль  Адамара") == "вентиль адамара"


async def test_access_enroll_postpone(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c)

    # гость: модуль 1 для ознакомления открыт, модуль 2 — без текста
    c.state.pop("user")
    syllabus = (await h.get(f"{API}/disciplines/{course['slug']}")).json()
    assert [m["is_preview"] for m in syllabus["modules"]] == [True, False]
    assert syllabus["sequential"] is True
    first, second = await _lesson(c, course, 1), await _lesson(c, course, 2)
    assert first["access"] == "open" and first["steps"][0]["title"] == "Раздел"
    assert "Секрет" in (await _step(c, course, 1)).json()["html"]
    # список шагов виден всегда, содержимое — только при открытом доступе
    assert second["access"] == "login_required" and len(second["steps"]) == 1
    assert (await _step(c, course, 2)).status_code == 401
    assert second["lesson"]["title"] == "Урок 2" and second["prev"]["number"] == 1

    # вошёл, не записан: текста нет, чтение и прогресс не записывают на курс
    student = await c.user()
    c.act_as(student)
    second = await _lesson(c, course, 2)
    assert second["access"] == "enrollment_required"
    r = await _step(c, course, 2)
    assert r.status_code == 403 and r.json()["code"] == "ENROLLMENT_REQUIRED"
    r = await h.put(f"{API}/lessons/{first['id']}/progress", json={})
    assert r.status_code == 403 and r.json()["code"] == "ENROLLMENT_REQUIRED"
    progress = (await h.get(f"{API}/me/disciplines/{course['slug']}/progress")).json()
    assert progress["enrollment"] is None and not progress["enrolled"]

    # запись: модулей без заданий нет препятствий — открыты оба, но не пройдены
    r = await h.post(f"{API}/disciplines/{course['id']}/enroll")
    assert r.status_code == 200, r.text
    assert [m["status"] for m in r.json()["modules"]] == ["open", "open"]
    assert (await _lesson(c, course, 2))["access"] == "open"
    assert (await _view(c, first)) == {"status": "completed", "last_step": 1}

    # отложить: курс не в «Продолжить», прогресс на месте; вернуться — снова записан
    r = await h.post(f"{API}/disciplines/{course['id']}/postpone")
    assert r.json()["enrollment"] == "dropped"
    assert (await _lesson(c, course, 2))["access"] == "enrollment_required"
    dash = (await h.get(f"{API}/me/dashboard")).json()
    assert dash["continue"] is None
    assert [x["status"] for x in dash["courses"]] == ["dropped"]
    r = await h.post(f"{API}/disciplines/{course['id']}/enroll")
    assert r.json()["enrollment"] == "active" and r.json()["completed"] == [1]
    dash = (await h.get(f"{API}/me/dashboard")).json()
    assert dash["continue"]["lesson"]["number"] == 2

    # курс без заданий пройден, когда пройдены все занятия
    second = await _lesson(c, course, 2)
    await _view(c, second)
    progress = (await h.get(f"{API}/me/disciplines/{course['slug']}/progress")).json()
    assert progress["enrollment"] == "completed" and progress["completed_at"]

    # чужой курс отложить нельзя
    c.act_as(await c.user())
    assert (await h.post(f"{API}/disciplines/{course['id']}/postpone")).status_code == 404


async def test_modules_in_order_and_control_tasks(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c, modules=3)
    m1, m2, m3 = course["modules"]
    lesson1 = next(x for x in course["lessons"] if x["number"] == 1)

    # контрольный тест занятия 1 и отдельное задание модуля 1 с коротким ответом
    r = await h.put(
        f"{API}/admin/lessons/{lesson1['id']}/quiz",
        json={"questions": [_question("Вопрос", 1)]},
    )
    assert r.status_code == 200 and r.json()["is_control"] is True
    lesson_quiz = r.json()["id"]
    r = await h.post(f"{API}/admin/modules/{m1['id']}/tasks", json={"titles": {"ru": ""}})
    assert r.status_code == 422
    r = await h.post(
        f"{API}/admin/modules/{m1['id']}/tasks", json={"titles": {"ru": "Контрольная 1"}}
    )
    assert r.status_code == 201, r.text
    task = r.json()["id"]
    bad = {"titles": {"ru": "Контрольная 1"}, "questions": [_text_question("Пусто")]}
    r = await h.put(f"{API}/admin/quizzes/{task}", json=bad)
    assert r.status_code == 422 and r.json()["errors"][0]["code"] == "acceptedRequired"
    body = {
        "titles": {"ru": "Контрольная 1", "en": "Test 1"},
        "questions": [
            _text_question("Какой вентиль создаёт суперпозицию?", "Адамара", "H"),
            _text_question("Вероятность?", "0.64"),
        ],
    }
    r = await h.put(f"{API}/admin/quizzes/{task}", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["questions"][0]["accepted"][0]["text"] in ("Адамара", "H")
    listed = (await h.get(f"{API}/admin/modules/{m1['id']}/tasks")).json()
    assert [(t["titles"]["en"], t["questions"]) for t in listed] == [("Test 1", 2)]

    syllabus = (await h.get(f"{API}/disciplines/{course['slug']}")).json()
    assert [t["kind"] for t in syllabus["modules"][0]["tasks"]] == ["lesson", "task"]

    student = await c.user()
    c.act_as(student)
    # до записи задания недоступны
    r = await h.post(f"{API}/quizzes/{task}/attempts")
    assert r.status_code == 403 and r.json()["code"] == "ENROLLMENT_REQUIRED"
    state = (await h.post(f"{API}/disciplines/{course['id']}/enroll")).json()
    assert [m["status"] for m in state["modules"]] == ["open", "locked", "locked"]

    # модуль 2 закрыт: текста нет, есть список несданного; тесты — 403
    page = await _lesson(c, course, 2)
    assert page["access"] == "module_locked"
    assert (await _step(c, course, 2)).json()["code"] == "MODULE_LOCKED"
    assert page["unlock"]["module"] == 1
    assert [t["kind"] for t in page["unlock"]["tasks"]] == ["lesson", "task"]
    r = await h.get(f"{API}/disciplines/{course['slug']}/modules/2/tasks")
    assert r.status_code == 403 and r.json()["code"] == "MODULE_LOCKED"

    # контрольное: во время попытки верный ответ не приходит
    r = await h.post(f"{API}/quizzes/{task}/attempts")
    attempt = r.json()
    assert attempt["is_control"] and attempt["questions"][0]["kind"] == "text"
    assert attempt["questions"][0]["options"] == []
    r = await h.post(
        f"{API}/quiz-attempts/{attempt['id']}/answers",
        json={"question_id": attempt["questions"][0]["id"], "text": "  адамара "},
    )
    assert r.json() == {
        "is_correct": None,
        "correct_option_id": None,
        "accepted": None,
        "explanation": None,
    }
    r = await h.post(
        f"{API}/quiz-attempts/{attempt['id']}/answers",
        json={"question_id": attempt["questions"][1]["id"], "text": "0,5"},
    )
    assert r.json()["is_correct"] is None
    done = (await h.post(f"{API}/quiz-attempts/{attempt['id']}/finish")).json()
    assert done["passed"] is False and done["score"] == 1  # 1 из 2 ниже 60%
    assert done["questions"][1]["answer"]["accepted"] is None
    assert done["questions"][1]["answer"]["is_correct"] is None

    # второй раз: «0,64» засчитан, задание сдано, но модуль 2 ждёт ещё тест занятия
    done = await _attempt(c, task, [{"text": "H"}, {"text": "0,64"}])
    assert done["passed"] and done["unlocked_module"] is None
    assert done["questions"][1]["answer"]["accepted"] == ["0.64"]  # после сдачи — видно
    tasks = (await h.get(f"{API}/disciplines/{course['slug']}/modules/1/tasks")).json()["tasks"]
    assert [(t["passed"], t["attempts"]) for t in tasks] == [(False, 0), (True, 2)]

    # тест занятия с отметкой «контрольный»: верный вариант тоже скрыт до сдачи
    attempt = (await h.post(f"{API}/quizzes/{lesson_quiz}/attempts")).json()
    q = attempt["questions"][0]
    r = await h.post(
        f"{API}/quiz-attempts/{attempt['id']}/answers",
        json={"question_id": q["id"], "option_id": q["options"][1]["id"]},
    )
    assert r.json()["is_correct"] is None and r.json()["correct_option_id"] is None
    done = (await h.post(f"{API}/quiz-attempts/{attempt['id']}/finish")).json()
    assert done["passed"] and done["unlocked_module"] == {
        "number": 2,
        "first_lesson": next(x["slug"] for x in course["lessons"] if x["number"] == 2),
    }
    assert (await _lesson(c, course, 2))["access"] == "open"

    # у модуля 2 заданий нет — модуль 3 открылся сразу; занятия не пройдены — никто не «пройден»
    progress = (await h.get(f"{API}/me/disciplines/{course['slug']}/progress")).json()
    assert [m["status"] for m in progress["modules"]] == ["open", "open", "open"]

    # новое задание в модуле 1 не закрывает открытые модули
    c.act_as(await c.user(UserRole.admin))
    r = await h.post(f"{API}/admin/modules/{m1['id']}/tasks", json={"titles": {"ru": "Ещё"}})
    extra = r.json()["id"]
    await h.put(
        f"{API}/admin/quizzes/{extra}",
        json={"titles": {"ru": "Ещё"}, "questions": [_question("Новый", 0)]},
    )
    # удалить задание с попытками нельзя, без попыток — можно
    assert (await h.delete(f"{API}/admin/quizzes/{task}")).status_code == 409
    c.act_as(student)
    assert (await _lesson(c, course, 3))["access"] == "open"
    # …но модуль 1 снова не пройден; занятия не пройдены — курс не пройден, хотя задания сданы
    progress = (await h.get(f"{API}/me/disciplines/{course['slug']}/progress")).json()
    assert [m["status"] for m in progress["modules"]] == ["open", "open", "open"]
    assert progress["enrollment"] == "active"

    # другой пользователь: модуль 2 закрыт; после выключения «по порядку» — открыты все
    other = await c.user()
    c.act_as(other)
    await h.post(f"{API}/disciplines/{course['id']}/enroll")
    assert (await _lesson(c, course, 2))["access"] == "module_locked"
    c.act_as(await c.user(UserRole.admin))
    r = await h.patch(f"{API}/admin/disciplines/{course['id']}", json={"sequential": False})
    assert r.status_code == 200
    c.act_as(other)
    assert (await _lesson(c, course, 3))["access"] == "open"
    assert m2 and m3


async def test_preview_module_setting(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c)
    m1, m2 = course["modules"]
    r = await h.patch(f"{API}/admin/modules/{m1['id']}", json={"is_preview": False})
    assert r.status_code == 200
    await h.patch(f"{API}/admin/modules/{m2['id']}", json={"is_preview": True})
    admin_view = (await h.get(f"{API}/admin/disciplines/{course['id']}")).json()
    assert [m["is_preview"] for m in admin_view["modules"]] == [False, True]
    c.state.pop("user")
    assert (await _lesson(c, course, 1))["access"] == "login_required"
    assert (await _lesson(c, course, 2))["access"] == "open"


async def _module_statuses(c: Client, course: dict[str, Any]) -> list[str]:
    r = await c.http.get(f"{API}/me/disciplines/{course['slug']}/progress")
    return [m["status"] for m in r.json()["modules"]]


async def test_module_without_tasks_completed_by_lessons(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c)
    c.act_as(await c.user())
    r = await h.post(f"{API}/disciplines/{course['id']}/enroll")
    # заданий нет: следующий модуль открыт, но ни один модуль не пройден
    assert [m["status"] for m in r.json()["modules"]] == ["open", "open"]
    # пройдены занятия модуля — он пройден, второй ещё нет
    await _view(c, await _lesson(c, course, 1))
    assert await _module_statuses(c, course) == ["completed", "open"]
    await _view(c, await _lesson(c, course, 2))
    assert await _module_statuses(c, course) == ["completed", "completed"]


async def test_module_task_passed_lessons_left(client: Client) -> None:
    c, h = client, client.http
    course = await _course(c)
    m1 = course["modules"][0]
    r = await h.post(f"{API}/admin/modules/{m1['id']}/tasks", json={"titles": {"ru": "Зачёт"}})
    task = r.json()["id"]
    r = await h.put(
        f"{API}/admin/quizzes/{task}",
        json={"titles": {"ru": "Зачёт"}, "questions": [_text_question("Вопрос?", "да")]},
    )
    assert r.status_code == 200, r.text
    c.act_as(await c.user())
    await h.post(f"{API}/disciplines/{course['id']}/enroll")
    assert await _module_statuses(c, course) == ["open", "locked"]
    done = await _attempt(c, task, [{"text": "да"}])
    assert done["passed"]
    # задание сдано, модуль 2 открыт, но занятие модуля 1 не пройдено — он не «пройден»
    assert await _module_statuses(c, course) == ["open", "open"]
    await _view(c, await _lesson(c, course, 1))
    assert await _module_statuses(c, course) == ["completed", "open"]
