"""Прогресс занятий (ТЗ бэкенда, 8; БД, 4.5).

Занятие пройдено, когда пользователь дошёл до конца страницы и завершил тест, если он есть.
Пройденное занятие остаётся пройденным, даже если позже в нём появится тест.
Прогресс пишется только записанному на курс: чтение занятия само на курс не записывает
(запись и открытие модулей — services/course_access.py).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Discipline, Lesson, LessonProgress, QuizAttempt, User
from app.models.common import ProgressStatus
from app.services import course_access
from app.services.quizzes import visible_quiz_id

MAX_DELTA_SEC = 300  # фронт шлёт прогресс раз в 30 с; больше 5 минут за раз не засчитываем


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


async def _complete_if_ready(session: AsyncSession, row: LessonProgress) -> bool:
    """True — занятие только что стало пройденным."""
    if row.status == ProgressStatus.completed:
        return False
    if row.reached_end and await _quiz_done(session, row.user_id, row.lesson_id):
        row.status = ProgressStatus.completed
        row.completed_at = datetime.now(UTC)
        return True
    row.status = ProgressStatus.in_progress
    return False


async def _lesson_completed(session: AsyncSession, user: User, lesson: Lesson) -> None:
    """Курс без контрольных заданий пройден, когда пройдены все занятия — пересчитать."""
    d = await session.get(Discipline, lesson.discipline_id)
    if d is not None:
        await course_access.course_state(session, d, user)


async def update_progress(
    session: AsyncSession,
    user: User,
    lesson: Lesson,
    last_anchor: str | None,
    time_spent_delta: int,
    reached_end: bool,
) -> LessonProgress:
    row = await _row(session, user.id, lesson.id)
    if last_anchor is not None:
        row.last_anchor = last_anchor[:120] or None
    row.time_spent_sec = (row.time_spent_sec or 0) + max(0, min(time_spent_delta, MAX_DELTA_SEC))
    row.reached_end = bool(row.reached_end) or reached_end
    row.updated_at = datetime.now(UTC)
    done = await _complete_if_ready(session, row)
    await session.flush()
    if done:
        await _lesson_completed(session, user, lesson)
    return row


async def quiz_finished(session: AsyncSession, user: User, lesson_id: uuid.UUID) -> None:
    """После завершения теста занятие может стать пройденным."""
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None:
        return
    row = await _row(session, user.id, lesson_id)
    row.updated_at = datetime.now(UTC)
    done = await _complete_if_ready(session, row)
    await session.flush()
    if done:
        await _lesson_completed(session, user, lesson)


def progress_out(row: LessonProgress | None) -> dict[str, Any]:
    if row is None:
        return {"status": "not_started", "last_anchor": None, "reached_end": False}
    return {
        "status": row.status.value,
        "last_anchor": row.last_anchor,
        "reached_end": row.reached_end,
    }
