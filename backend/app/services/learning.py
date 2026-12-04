"""Обучение пользователя (ТЗ бэкенда, 8; БД, 4.5): запись на курс, прогресс, кабинет.

Занятие пройдено, когда пользователь дошёл до конца страницы и завершил тест, если он есть.
Пройденное занятие остаётся пройденным, даже если позже в нём появится тест.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Enrollment, Lesson, LessonProgress, QuizAttempt
from app.models.common import ProgressStatus
from app.services.quizzes import visible_quiz_id

MAX_DELTA_SEC = 300  # фронт шлёт прогресс раз в 30 с; больше 5 минут за раз не засчитываем


async def enroll(session: AsyncSession, user_id: uuid.UUID, discipline_id: uuid.UUID) -> bool:
    """Записать на курс; True — запись новая."""
    result = await session.execute(
        insert(Enrollment)
        .values(user_id=user_id, discipline_id=discipline_id)
        .on_conflict_do_nothing(index_elements=["user_id", "discipline_id"])
    )
    return bool(result.rowcount)  # type: ignore[attr-defined]


async def _quiz_done(session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID) -> bool:
    quiz_id = await visible_quiz_id(session, lesson_id)
    if quiz_id is None:
        return True
    return bool(
        await session.scalar(
            sa.select(QuizAttempt.id)
            .where(
                QuizAttempt.quiz_id == quiz_id,
                QuizAttempt.user_id == user_id,
                QuizAttempt.finished_at.is_not(None),
            )
            .limit(1)
        )
    )


async def _row(session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID) -> LessonProgress:
    row = await session.get(LessonProgress, (user_id, lesson_id))
    if row is None:
        row = LessonProgress(
            user_id=user_id,
            lesson_id=lesson_id,
            status=ProgressStatus.in_progress,
            time_spent_sec=0,
            reached_end=False,
        )
        session.add(row)
    return row


async def _complete_if_ready(session: AsyncSession, row: LessonProgress) -> None:
    if row.status == ProgressStatus.completed:
        return
    if row.reached_end and await _quiz_done(session, row.user_id, row.lesson_id):
        row.status = ProgressStatus.completed
        row.completed_at = datetime.now(UTC)
    else:
        row.status = ProgressStatus.in_progress


async def update_progress(
    session: AsyncSession,
    user_id: uuid.UUID,
    lesson: Lesson,
    last_anchor: str | None,
    time_spent_delta: int,
    reached_end: bool,
) -> LessonProgress:
    await enroll(session, user_id, lesson.discipline_id)
    row = await _row(session, user_id, lesson.id)
    if last_anchor is not None:
        row.last_anchor = last_anchor[:120] or None
    row.time_spent_sec = (row.time_spent_sec or 0) + max(0, min(time_spent_delta, MAX_DELTA_SEC))
    row.reached_end = bool(row.reached_end) or reached_end
    row.updated_at = datetime.now(UTC)
    await _complete_if_ready(session, row)
    await session.flush()
    return row


async def quiz_finished(session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID) -> None:
    """После завершения теста занятие может стать пройденным."""
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None:
        return
    await enroll(session, user_id, lesson.discipline_id)
    row = await _row(session, user_id, lesson_id)
    row.updated_at = datetime.now(UTC)
    await _complete_if_ready(session, row)
    await session.flush()


def progress_out(row: LessonProgress | None) -> dict[str, Any]:
    if row is None:
        return {"status": "not_started", "last_anchor": None, "reached_end": False}
    return {
        "status": row.status.value,
        "last_anchor": row.last_anchor,
        "reached_end": row.reached_end,
    }
