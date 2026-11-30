"""Пересобрать все занятия из блоков: python -m app.rebuild_lessons

Нужно один раз для базы, заполненной до появления сборки на сервере, и после
изменения правил сборки (контракт ТЗ бэкенда, 7.2).
"""

import asyncio

import sqlalchemy as sa

from app.db.session import SessionLocal, engine
from app.models import LessonBlock
from app.services.lessons import rebuild


async def main() -> None:
    async with SessionLocal() as s, s.begin():
        pairs = (
            await s.execute(sa.select(LessonBlock.lesson_id, LessonBlock.locale).distinct())
        ).all()
        for lesson_id, locale in pairs:
            await rebuild(s, lesson_id, locale)
    await engine.dispose()
    print(f"rebuild: собрано {len(pairs)}")


if __name__ == "__main__":
    asyncio.run(main())
