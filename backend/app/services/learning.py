"""Прогресс занятий и шагов (ТЗ общее, 3.2; ТЗ бэкенда, 7.4 и 8; БД 1.5, 4.5).

Занятие пройдено, когда открыты все шаги теории, решены все шаги-вопросы и завершён
контрольный тест занятия, если он есть. Если шаги добавили или удалили, отметка «пройдено»
пересчитывается (recheck_completed). Прогресс пишется только записанному на курс:
чтение занятия само на курс не записывает (запись и модули — services/course_access.py).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import (
    Discipline,
    Lesson,
    LessonProgress,
    LessonStep,
    QuizAnswer,
    QuizAttempt,
    StepAnswer,
    StepProgress,
    User,
)
from app.models.common import ProgressStatus, StepKind
from app.services import course_access
from app.services import quizzes as qs
from app.services.quizzes import visible_quiz_id

MAX_DELTA_SEC = 300  # фронт шлёт прогресс раз в 30 с; больше 5 минут за раз не засчитываем

StepState = Literal["new", "viewed", "tried", "solved"]


async def _quiz_done(session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID) -> bool:
    quiz_id = await visible_quiz_id(session, lesson_id)
    if quiz_id is None:
        return True
    # засчитывается завершённая попытка с ответами на все вопросы (не «Начать → Завершить»)
    answered = (
        sa.select(sa.func.count())
        .select_from(QuizAnswer)
        .where(QuizAnswer.attempt_id == QuizAttempt.id)
        .scalar_subquery()
    )
    return bool(
        await session.scalar(
            sa.select(QuizAttempt.id)
            .where(
                QuizAttempt.quiz_id == quiz_id,
                QuizAttempt.user_id == user_id,
                QuizAttempt.finished_at.is_not(None),
                QuizAttempt.max_score > 0,
                answered >= QuizAttempt.max_score,
            )
            .limit(1)
        )
    )


async def step_states(
    session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID
) -> dict[uuid.UUID, StepState]:
    """Состояние каждого шага занятия для полоски шагов."""
    steps = list(
        await session.execute(
            sa.select(
                LessonStep.id, LessonStep.kind, StepProgress.viewed_at, StepProgress.solved_at
            )
            .outerjoin(
                StepProgress,
                sa.and_(StepProgress.step_id == LessonStep.id, StepProgress.user_id == user_id),
            )
            .where(LessonStep.lesson_id == lesson_id)
        )
    )
    tried = set(
        (
            await session.scalars(
                sa.select(StepAnswer.step_id)
                .join(LessonStep, LessonStep.id == StepAnswer.step_id)
                .where(
                    StepAnswer.user_id == user_id,
                    LessonStep.lesson_id == lesson_id,
                    StepAnswer.is_correct.is_(False),
                )
                .distinct()
            )
        ).all()
    )
    out: dict[uuid.UUID, StepState] = {}
    for sid, kind, viewed, solved in steps:
        if kind == StepKind.question and solved is not None:
            out[sid] = "solved"
        elif kind == StepKind.question and sid in tried:
            out[sid] = "tried"
        elif viewed is not None:
            out[sid] = "viewed"
        else:
            out[sid] = "new"
    return out


async def _steps_done(session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID) -> bool:
    """Открыты все шаги теории и решены все шаги-вопросы."""
    left = await session.scalar(
        sa.select(sa.func.count())
        .select_from(LessonStep)
        .outerjoin(
            StepProgress,
            sa.and_(StepProgress.step_id == LessonStep.id, StepProgress.user_id == user_id),
        )
        .where(
            LessonStep.lesson_id == lesson_id,
            sa.or_(
                StepProgress.step_id.is_(None),
                sa.and_(LessonStep.kind == StepKind.question, StepProgress.solved_at.is_(None)),
            ),
        )
    )
    return not left


async def _row(session: AsyncSession, user_id: uuid.UUID, lesson_id: uuid.UUID) -> LessonProgress:
    row = await session.get(LessonProgress, (user_id, lesson_id))
    if row is None:
        row = LessonProgress(
            user_id=user_id,
            lesson_id=lesson_id,
            status=ProgressStatus.in_progress,
            time_spent_sec=0,
        )
        session.add(row)
    return row


async def _complete_if_ready(session: AsyncSession, row: LessonProgress) -> bool:
    """True — занятие только что стало пройденным."""
    if row.status == ProgressStatus.completed:
        return False
    await session.flush()
    if await _steps_done(session, row.user_id, row.lesson_id) and await _quiz_done(
        session, row.user_id, row.lesson_id
    ):
        row.status = ProgressStatus.completed
        row.completed_at = datetime.now(UTC)
        return True
    row.status = ProgressStatus.in_progress
    return False


async def recheck_completed(session: AsyncSession, lesson_id: uuid.UUID) -> int:
    """Состав шагов занятия изменился: у кого занятие отмечено пройденным, но новые шаги
    не открыты или вопросы не решены — вернуть в «в процессе». Состояние модулей и курса
    пересчитается при следующем обращении к курсу (course_state). Возвращает число строк."""
    await session.flush()
    rows = await session.scalars(
        sa.select(LessonProgress).where(
            LessonProgress.lesson_id == lesson_id,
            LessonProgress.status == ProgressStatus.completed,
        )
    )
    n = 0
    for row in rows:
        if await _steps_done(session, row.user_id, lesson_id) and await _quiz_done(
            session, row.user_id, lesson_id
        ):
            continue
        row.status = ProgressStatus.in_progress
        row.completed_at = None
        n += 1
    await session.flush()
    return n


async def _lesson_completed(session: AsyncSession, user: User, lesson: Lesson) -> None:
    """Курс без контрольных заданий пройден, когда пройдены все занятия — пересчитать."""
    d = await session.get(Discipline, lesson.discipline_id)
    if d is not None:
        await course_access.course_state(session, d, user)


async def _finish(session: AsyncSession, user: User, lesson: Lesson, row: LessonProgress) -> None:
    row.updated_at = datetime.now(UTC)
    done = await _complete_if_ready(session, row)
    await session.flush()
    if done:
        await _lesson_completed(session, user, lesson)


async def _viewed(session: AsyncSession, user_id: uuid.UUID, step_id: uuid.UUID) -> None:
    await session.execute(
        insert(StepProgress)
        .values(user_id=user_id, step_id=step_id, viewed_at=sa.func.now())
        .on_conflict_do_nothing(index_elements=["user_id", "step_id"])
    )


async def update_progress(
    session: AsyncSession,
    user: User,
    lesson: Lesson,
    step: LessonStep | None,
    time_spent_delta: int,
) -> LessonProgress:
    """Показан шаг (открыт, становится последним) и/или активное время."""
    row = await _row(session, user.id, lesson.id)
    if step is not None:
        await _viewed(session, user.id, step.id)
        row.last_step_id = step.id
    row.time_spent_sec = (row.time_spent_sec or 0) + max(0, min(time_spent_delta, MAX_DELTA_SEC))
    await _finish(session, user, lesson, row)
    return row


@dataclass
class StepAnswerResult:
    answer: StepAnswer
    question: qs.QuestionData
    solved: bool
    lesson_status: ProgressStatus


async def answer_step(
    session: AsyncSession,
    user: User,
    lesson: Lesson,
    step: LessonStep,
    option_id: uuid.UUID | None,
    text: str | None,
    locale: str,
) -> StepAnswerResult:
    """Ответ на шаг-вопрос: попыток сколько угодно, первый верный решает шаг."""
    q = (await qs.load_step_questions(session, [step.id])).get(step.id)
    if q is None:
        raise AppError(404, "NOT_FOUND", "Step has no question")
    is_correct = qs.check(q, option_id, text, locale)
    a = StepAnswer(
        id=uuid7(),
        user_id=user.id,
        step_id=step.id,
        option_id=option_id if q.kind == "single" else None,
        text_answer=" ".join((text or "").split())[:100] if q.kind == "text" else None,
        is_correct=is_correct,
    )
    session.add(a)
    await _viewed(session, user.id, step.id)
    await session.flush()
    progress = await session.get(StepProgress, (user.id, step.id))
    assert progress is not None
    await session.refresh(progress)
    if is_correct and progress.solved_at is None:
        progress.solved_at = datetime.now(UTC)
    row = await _row(session, user.id, lesson.id)
    row.last_step_id = step.id
    await _finish(session, user, lesson, row)
    return StepAnswerResult(a, q, progress.solved_at is not None, row.status)


async def last_answer(
    session: AsyncSession, user_id: uuid.UUID, step_id: uuid.UUID
) -> StepAnswer | None:
    return await session.scalar(
        sa.select(StepAnswer)
        .where(StepAnswer.user_id == user_id, StepAnswer.step_id == step_id)
        # UUID v7 растёт со временем — различает ответы с одинаковым answered_at
        .order_by(StepAnswer.answered_at.desc(), StepAnswer.id.desc())
        .limit(1)
    )


async def quiz_finished(session: AsyncSession, user: User, lesson_id: uuid.UUID) -> None:
    """После завершения контрольного теста занятие может стать пройденным."""
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None:
        return
    await _finish(session, user, lesson, await _row(session, user.id, lesson_id))


async def last_step_number(session: AsyncSession, row: LessonProgress | None) -> int | None:
    if row is None or row.last_step_id is None:
        return None
    return await session.scalar(
        sa.select(LessonStep.position).where(LessonStep.id == row.last_step_id)
    )


async def progress_out(session: AsyncSession, row: LessonProgress | None) -> dict[str, Any]:
    return {
        "status": row.status.value if row else "not_started",
        "last_step": await last_step_number(session, row),
    }
