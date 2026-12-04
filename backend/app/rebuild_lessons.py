"""Пересобрать все шаги и поиск занятий: python -m app.rebuild_lessons

Нужно после миграции 0006 (кеш шагов она не собирает) и после изменения правил сборки
(контракт ТЗ бэкенда, 7.2). Без этого шаг собирается сам при первом чтении.
"""

import asyncio

import sqlalchemy as sa

from app.db.session import SessionLocal, engine
from app.models import LessonBlock, LessonStep
from app.services.lessons import rebuild_search, rebuild_step, sync_terms


async def main() -> None:
    async with SessionLocal() as s, s.begin():
        pairs = (
            await s.execute(sa.select(LessonBlock.step_id, LessonBlock.locale).distinct())
        ).all()
        for step_id, locale in pairs:
            await rebuild_step(s, step_id, locale)
        lessons = (await s.scalars(sa.select(LessonStep.lesson_id).distinct())).all()
        for lesson_id in lessons:
            await rebuild_search(s, lesson_id)
            await sync_terms(s, lesson_id)
    await engine.dispose()
    print(f"rebuild: шагов {len(pairs)}, занятий {len(lessons)}")


if __name__ == "__main__":
    asyncio.run(main())
