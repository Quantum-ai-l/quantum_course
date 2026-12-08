"""Загрузить занятие из JSON: python -m app.import_lesson app/content/qc101/02-qubit.json

Из контейнера (docker compose exec backend ...), путь — от каталога backend.
Всё в одной транзакции: при ошибке проверки блоков или вопросов ничего не сохраняется.
Шаги занятия заменяются целиком (вместе с блоками, вопросами и прогрессом студентов по
этим шагам); термины и схемы обновляются по ключам, поэтому повторный запуск даёт то же
состояние. Запись идёт через те же сервисы, что и редактор в админке.

Формат файла — см. app/content/qc101/02-qubit.json: discipline (код), number, duration_min,
title{ru,kk,en}, необязательно slug, module (номер) и module_title{ru,kk,en},
terms{slug: {locale: {term, definition}}}, circuits{ключ: {title, definition}},
steps[]: theory (title, blocks по языкам; у circuit-блока "circuit": "<ключ>")
или question (prompt, explanation, options[{ru,kk,en}], correct — номер верного с 0).
"""

import asyncio
import json
import sys
import uuid
from pathlib import Path
from typing import Any

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.content.build import BlockIn
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import SessionLocal, engine
from app.models import (
    Discipline,
    Lesson,
    LessonTranslation,
    Module,
    ModuleTranslation,
    Term,
    TermTranslation,
    User,
)
from app.models.circuits import Circuit
from app.models.common import UserRole
from app.services import lessons as ls
from app.services import quizzes as qs

LOCALES = ("ru", "kk", "en")


async def _upsert_terms(session: AsyncSession, terms: dict[str, Any]) -> None:
    for slug, by_locale in terms.items():
        term = await session.scalar(sa.select(Term).where(Term.slug == slug))
        if term is None:
            term = Term(id=uuid7(), slug=slug)
            session.add(term)
            await session.flush()
        for loc, tr in by_locale.items():
            row = await session.get(TermTranslation, (term.id, loc))
            if row is None:
                session.add(
                    TermTranslation(
                        term_id=term.id, locale=loc, term=tr["term"], definition=tr["definition"]
                    )
                )
            else:
                row.term = tr["term"]
                row.definition = tr["definition"]
    await session.flush()


async def _upsert_circuits(
    session: AsyncSession, lesson: Lesson, circuits: dict[str, Any]
) -> dict[str, uuid.UUID]:
    owner = await session.scalar(
        sa.select(User).where(User.role == UserRole.admin).order_by(User.created_at).limit(1)
    )
    if owner is None:
        raise SystemExit("Нет пользователя с ролью admin — схему некому назначить")
    ids: dict[str, uuid.UUID] = {}
    for key, c in circuits.items():
        row = await session.scalar(
            sa.select(Circuit).where(Circuit.lesson_id == lesson.id, Circuit.title == c["title"])
        )
        if row is None:
            row = Circuit(
                id=uuid7(),
                owner_id=owner.id,
                title=c["title"],
                num_qubits=c["definition"]["num_qubits"],
                definition=c["definition"],
                lesson_id=lesson.id,
                is_template=True,
            )
            session.add(row)
        else:
            row.num_qubits = c["definition"]["num_qubits"]
            row.definition = c["definition"]
            row.is_template = True
        ids[key] = row.id
    await session.flush()
    return ids


def _block(raw: dict[str, Any], circuit_ids: dict[str, uuid.UUID]) -> BlockIn:
    data = {k: v for k, v in raw.items() if k != "circuit"}
    if "circuit" in raw:
        data["circuit_id"] = str(circuit_ids[raw["circuit"]])
    return BlockIn(**data)


async def run(session: AsyncSession, data: dict[str, Any]) -> dict[str, int]:
    discipline = await session.scalar(
        sa.select(Discipline).where(Discipline.code == data["discipline"])
    )
    if discipline is None:
        raise SystemExit(f"Дисциплина {data['discipline']} не найдена")
    lesson = await session.scalar(
        sa.select(Lesson).where(
            Lesson.discipline_id == discipline.id, Lesson.number == data["number"]
        )
    )
    if lesson is None:
        raise SystemExit(f"Занятие {data['number']} дисциплины {data['discipline']} не найдено")
    admin_id = await session.scalar(
        sa.select(User.id).where(User.role == UserRole.admin).order_by(User.created_at).limit(1)
    )
    assert admin_id is not None

    # необязательно: перенести занятие в модуль курса и задать адрес
    if "module" in data:
        module = await session.scalar(
            sa.select(Module).where(
                Module.discipline_id == discipline.id, Module.number == data["module"]
            )
        )
        if module is None:
            raise SystemExit(f"Модуль {data['module']} не найден")
        lesson.module_id = module.id
        for loc, title in data.get("module_title", {}).items():
            mtr = await session.get(ModuleTranslation, (module.id, loc))
            if mtr is None:
                session.add(ModuleTranslation(module_id=module.id, locale=loc, title=title))
            else:
                mtr.title = title
    if "slug" in data:
        lesson.slug = data["slug"]

    lesson.duration_min = data["duration_min"]
    for loc in LOCALES:
        tr = await session.get(LessonTranslation, (lesson.id, loc))
        title = data["title"][loc]
        if tr is None:
            session.add(LessonTranslation(lesson_id=lesson.id, locale=loc, title=title))
        else:
            tr.title = title
    await session.flush()

    await _upsert_terms(session, data.get("terms", {}))
    circuit_ids = await _upsert_circuits(session, lesson, data.get("circuits", {}))

    steps = data["steps"]
    # id не передаём — старые шаги удаляются, новые создаются (идемпотентно)
    rows = await ls.replace_steps(
        session,
        lesson,
        [ls.StepIn(None, s["kind"], s.get("title", {})) for s in steps],
        admin_id,
        None,
    )
    for row, s in zip(rows, steps, strict=True):
        if s["kind"] == "theory":
            for loc in LOCALES:
                blocks = [_block(b, circuit_ids) for b in s["blocks"][loc]]
                await ls.replace_blocks(session, row, loc, blocks, admin_id, None)
        else:
            await qs.replace_step_question(
                session,
                row.id,
                qs.QuestionIn(
                    id=None,
                    prompts=s["prompt"],
                    explanations=s["explanation"],
                    options=[qs.OptionIn(None, o) for o in s["options"]],
                    correct=s["correct"],
                    kind="single",
                ),
            )
    # пересборка шагов — внутри replace_blocks; поиск и термины — один раз по итогу
    await ls.rebuild_search(session, lesson.id)
    await ls.sync_terms(session, lesson.id)
    return {"steps": len(rows)}


async def main(path: str) -> None:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    try:
        async with SessionLocal() as s, s.begin():
            result = await run(s, data)
    except AppError as e:
        print(f"Ошибка {e.code}: {e.title}")
        for err in e.errors or []:
            print("  ", err)
        await engine.dispose()
        raise SystemExit(1) from e
    await engine.dispose()
    print(f"import_lesson: занятие {data['number']}, шагов {result['steps']}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Использование: python -m app.import_lesson <путь к json>")
    asyncio.run(main(sys.argv[1]))
