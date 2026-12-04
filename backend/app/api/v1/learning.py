"""Обучение и тесты (ТЗ бэкенда, 8): запись на курс, прогресс, кабинет, попытки тестов.

Всё — только свои записи: чужая попытка по id отдаёт 404, а не 403 (ТЗ бэкенда, 5).
"""

import uuid
from typing import Any

import sqlalchemy as sa
from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.api.v1.catalog import Locale, _translations, pick
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import SessionDep
from app.models import (
    Discipline,
    DisciplineTranslation,
    Enrollment,
    Lab,
    LabSubmission,
    LabTranslation,
    Lesson,
    LessonProgress,
    LessonTranslation,
    Module,
    ModuleTranslation,
    Quiz,
    QuizAttempt,
    User,
)
from app.models.common import ProgressStatus, PublishStatus, SubmissionStatus, UserRole
from app.services import learning
from app.services import quizzes as qs

router = APIRouter(tags=["learning"])


# ---------- запись на курс и прогресс ----------


async def _published_discipline(session: AsyncSession, discipline_id: uuid.UUID) -> Discipline:
    d = await session.get(Discipline, discipline_id)
    if d is None or d.deleted_at is not None or d.status != PublishStatus.published:
        raise AppError(404, "NOT_FOUND", "Discipline not found")
    return d


async def _published_lesson(session: AsyncSession, lesson_id: uuid.UUID) -> Lesson:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None or lesson.status != PublishStatus.published:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    await _published_discipline(session, lesson.discipline_id)
    return lesson


@router.post("/disciplines/{discipline_id}/enroll")
async def enroll(
    discipline_id: uuid.UUID, session: SessionDep, user: CurrentUser
) -> dict[str, Any]:
    await _published_discipline(session, discipline_id)
    created = await learning.enroll(session, user.id, discipline_id)
    return {"enrolled": True, "created": created}


class ProgressIn(BaseModel):
    last_anchor: str | None = Field(default=None, max_length=120)
    time_spent_delta: int = Field(default=0, ge=0, le=3600)
    reached_end: bool = False


@router.put("/lessons/{lesson_id}/progress")
async def put_progress(
    lesson_id: uuid.UUID, body: ProgressIn, session: SessionDep, user: CurrentUser
) -> dict[str, Any]:
    lesson = await _published_lesson(session, lesson_id)
    row = await learning.update_progress(
        session, user.id, lesson, body.last_anchor, body.time_spent_delta, body.reached_end
    )
    return learning.progress_out(row)


@router.get("/me/disciplines/{slug}/progress")
async def my_discipline_progress(
    slug: str, session: SessionDep, user: CurrentUser
) -> dict[str, Any]:
    """Прогресс по курсу: записан ли, какие занятия пройдены и начаты — для навигации курса."""
    d = await session.scalar(
        sa.select(Discipline).where(Discipline.slug == slug, Discipline.deleted_at.is_(None))
    )
    if d is None:
        raise AppError(404, "NOT_FOUND", "Discipline not found")
    enrolled = await session.get(Enrollment, (user.id, d.id)) is not None
    rows = await session.execute(
        sa.select(Lesson.number, Lesson.slug, LessonProgress.status, LessonProgress.last_anchor)
        .join(LessonProgress, LessonProgress.lesson_id == Lesson.id)
        .where(
            LessonProgress.user_id == user.id,
            Lesson.discipline_id == d.id,
            Lesson.status == PublishStatus.published,
            Lesson.deleted_at.is_(None),
        )
        .order_by(Lesson.number)
    )
    lessons = [
        {"number": n, "slug": s, "status": st.value, "last_anchor": a} for n, s, st, a in rows
    ]
    return {
        "enrolled": enrolled,
        "completed": [x["number"] for x in lessons if x["status"] == "completed"],
        "lessons": lessons,
    }


# ---------- кабинет ----------


async def _discipline_info(
    session: AsyncSession, ids: list[uuid.UUID], locale: str
) -> dict[uuid.UUID, dict[str, Any]]:
    if not ids:
        return {}
    tr = await _translations(session, DisciplineTranslation, "discipline_id", ids)
    rows = await session.scalars(sa.select(Discipline).where(Discipline.id.in_(ids)))
    return {
        d.id: {"slug": d.slug, "code": d.code, "title": pick(tr[d.id], locale).title} for d in rows
    }


@router.get("/me/dashboard")
async def dashboard(
    session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    progress = (
        (
            await session.execute(
                sa.text(
                    "SELECT v.* FROM v_discipline_progress v "
                    "JOIN disciplines d ON d.id = v.discipline_id "
                    "WHERE v.user_id = :u AND d.deleted_at IS NULL AND d.status = 'published' "
                    "ORDER BY v.last_activity DESC NULLS LAST"
                ),
                {"u": user.id},
            )
        )
        .mappings()
        .all()
    )
    disc_ids = [p["discipline_id"] for p in progress]
    info = await _discipline_info(session, disc_ids, locale)
    labs_total = dict(
        (
            await session.execute(
                sa.select(Lab.discipline_id, sa.func.count())
                .where(Lab.discipline_id.in_(disc_ids), Lab.status == PublishStatus.published)
                .group_by(Lab.discipline_id)
            )
        )
        .tuples()
        .all()
    )
    by_id: dict[uuid.UUID, dict[str, Any]] = {}
    for p in progress:
        did = p["discipline_id"]
        if did not in info:
            continue
        by_id[did] = {
            "discipline": info[did],
            "done": p["lessons_completed"],
            "total": p["lessons_total"],
            "quiz_avg": float(p["quiz_avg"]) if p["quiz_avg"] is not None else None,
            "labs_accepted": p["labs_accepted"],
            "labs_total": labs_total.get(did, 0),
            "last_activity": p["last_activity"].isoformat() if p["last_activity"] else None,
        }
    courses = list(by_id.values())

    return {
        "continue": await _continue(session, user, locale, by_id),
        "courses": courses,
        "labs": await _labs(session, user, disc_ids, info, locale),
        "recent_quizzes": await _recent_quizzes(session, user, locale),
        "stats": await _stats(session, user),
    }


async def _continue(
    session: AsyncSession, user: User, locale: str, courses: dict[uuid.UUID, dict[str, Any]]
) -> dict[str, Any] | None:
    """Последнее начатое занятие; если оно пройдено — следующее занятие курса."""
    last = (
        await session.execute(
            sa.select(LessonProgress, Lesson)
            .join(Lesson, Lesson.id == LessonProgress.lesson_id)
            .join(Discipline, Discipline.id == Lesson.discipline_id)
            .where(
                LessonProgress.user_id == user.id,
                Lesson.status == PublishStatus.published,
                Lesson.deleted_at.is_(None),
                Discipline.status == PublishStatus.published,
            )
            .order_by(LessonProgress.updated_at.desc())
            .limit(1)
        )
    ).first()
    if last is None:
        return None
    row, lesson = last
    anchor = row.last_anchor
    if row.status == ProgressStatus.completed:
        nxt = await session.scalar(
            sa.select(Lesson)
            .where(
                Lesson.discipline_id == lesson.discipline_id,
                Lesson.number > lesson.number,
                Lesson.status == PublishStatus.published,
                Lesson.deleted_at.is_(None),
            )
            .order_by(Lesson.number)
            .limit(1)
        )
        if nxt is None:
            return None
        lesson, anchor = nxt, None
    title = pick(
        (await _translations(session, LessonTranslation, "lesson_id", [lesson.id]))[lesson.id],
        locale,
    )
    module = await session.get(Module, lesson.module_id)
    mtitle = pick(
        (await _translations(session, ModuleTranslation, "module_id", [lesson.module_id]))[
            lesson.module_id
        ],
        locale,
    )
    course = courses.get(lesson.discipline_id)
    if course is None:
        return None
    return {
        "discipline": course["discipline"],
        "module": {
            "number": module.number if module else 0,
            "title": mtitle.title if mtitle else "",
        },
        "lesson": {"number": lesson.number, "slug": lesson.slug, "title": title.title},
        "anchor": anchor,
        "done": course["done"],
        "total": course["total"],
    }


async def _labs(
    session: AsyncSession,
    user: User,
    disc_ids: list[uuid.UUID],
    info: dict[uuid.UUID, dict[str, Any]],
    locale: str,
) -> list[dict[str, Any]]:
    """Лабораторные курсов пользователя со статусом его работы."""
    if not disc_ids:
        return []
    labs = list(
        await session.scalars(
            sa.select(Lab)
            .where(Lab.discipline_id.in_(disc_ids), Lab.status == PublishStatus.published)
            .order_by(Lab.number)
        )
    )
    tr = await _translations(session, LabTranslation, "lab_id", [x.id for x in labs])
    subs = {
        s.lab_id: s
        for s in await session.scalars(
            sa.select(LabSubmission).where(
                LabSubmission.user_id == user.id, LabSubmission.lab_id.in_([x.id for x in labs])
            )
        )
    }
    out = []
    for lab in labs:
        sub = subs.get(lab.id)
        state = (
            "not_started"
            if sub is None
            else "accepted"
            if sub.status == SubmissionStatus.accepted
            else "draft"
        )
        out.append(
            {
                "id": str(lab.id),
                "number": lab.number,
                "title": pick(tr[lab.id], locale).title if tr[lab.id] else "",
                "discipline": info[lab.discipline_id],
                "state": state,
                "step": sub.current_step if sub else 1,
            }
        )
    return out


async def _recent_quizzes(session: AsyncSession, user: User, locale: str) -> list[dict[str, Any]]:
    rows = (
        await session.execute(
            sa.select(QuizAttempt, Lesson)
            .join(Quiz, Quiz.id == QuizAttempt.quiz_id)
            .join(Lesson, Lesson.id == Quiz.lesson_id)
            .where(QuizAttempt.user_id == user.id, QuizAttempt.finished_at.is_not(None))
            .order_by(QuizAttempt.finished_at.desc())
            .limit(4)
        )
    ).all()
    ltr = await _translations(session, LessonTranslation, "lesson_id", [x.id for _, x in rows])
    info = await _discipline_info(session, list({x.discipline_id for _, x in rows}), locale)
    return [
        {
            "attempt_id": str(a.id),
            "discipline": info[lesson.discipline_id],
            "lesson": {
                "number": lesson.number,
                "slug": lesson.slug,
                "title": pick(ltr[lesson.id], locale).title,
            },
            "score": a.score,
            "max_score": a.max_score,
            "finished_at": a.finished_at.isoformat() if a.finished_at else None,
        }
        for a, lesson in rows
    ]


async def _stats(session: AsyncSession, user: User) -> dict[str, Any]:
    lessons_done = await session.scalar(
        sa.select(sa.func.count()).where(
            LessonProgress.user_id == user.id, LessonProgress.status == ProgressStatus.completed
        )
    )
    seconds = await session.scalar(
        sa.select(sa.func.coalesce(sa.func.sum(LessonProgress.time_spent_sec), 0)).where(
            LessonProgress.user_id == user.id
        )
    )
    # тест сдан, если лучшая попытка не ниже порога теста
    passed = await session.scalar(
        sa.select(sa.func.count(sa.distinct(QuizAttempt.quiz_id)))
        .join(Quiz, Quiz.id == QuizAttempt.quiz_id)
        .where(
            QuizAttempt.user_id == user.id,
            QuizAttempt.finished_at.is_not(None),
            QuizAttempt.max_score > 0,
            sa.cast(QuizAttempt.score, sa.Numeric) / QuizAttempt.max_score >= Quiz.pass_ratio,
        )
    )
    labs = await session.scalar(
        sa.select(sa.func.count()).where(
            LabSubmission.user_id == user.id, LabSubmission.status == SubmissionStatus.accepted
        )
    )
    return {
        "lessons_done": lessons_done or 0,
        "quizzes_passed": passed or 0,
        "labs_accepted": labs or 0,
        "hours": round((seconds or 0) / 3600, 1),
    }


@router.get("/me/quiz-results")
async def quiz_results(
    session: SessionDep, user: CurrentUser, discipline: str = ""
) -> list[dict[str, Any]]:
    """Лучшие результаты по тестам занятий."""
    stmt = (
        sa.select(
            Lesson.number,
            Lesson.slug,
            Discipline.slug,
            sa.func.max(QuizAttempt.score),
            sa.func.max(QuizAttempt.max_score),
            sa.func.count(QuizAttempt.id),
        )
        .join(Quiz, Quiz.id == QuizAttempt.quiz_id)
        .join(Lesson, Lesson.id == Quiz.lesson_id)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .where(QuizAttempt.user_id == user.id, QuizAttempt.finished_at.is_not(None))
        .group_by(Lesson.number, Lesson.slug, Discipline.slug)
        .order_by(Discipline.slug, Lesson.number)
    )
    if discipline:
        stmt = stmt.where(Discipline.slug == discipline)
    return [
        {
            "discipline": d,
            "lesson_number": n,
            "lesson_slug": s,
            "best_score": best,
            "max_score": mx,
            "attempts": cnt,
        }
        for n, s, d, best, mx, cnt in await session.execute(stmt)
    ]


# ---------- попытки тестов ----------


async def _quiz_for_user(session: AsyncSession, quiz_id: uuid.UUID, user: User) -> Quiz:
    """Тест опубликованного занятия (или лабораторной); администратору — любой."""
    quiz = await session.get(Quiz, quiz_id)
    if quiz is None:
        raise AppError(404, "NOT_FOUND", "Quiz not found")
    if user.role == UserRole.admin:
        return quiz
    if quiz.lesson_id:
        await _published_lesson(session, quiz.lesson_id)
    elif quiz.lab_id:
        lab = await session.get(Lab, quiz.lab_id)
        if lab is None or lab.status != PublishStatus.published:
            raise AppError(404, "NOT_FOUND", "Quiz not found")
    return quiz


async def _attempt(session: AsyncSession, attempt_id: uuid.UUID, user: User) -> QuizAttempt:
    a = await session.get(QuizAttempt, attempt_id)
    if a is None or a.user_id != user.id:
        raise AppError(404, "NOT_FOUND", "Attempt not found")
    return a


async def _attempt_out(session: AsyncSession, a: QuizAttempt, locale: str) -> dict[str, Any]:
    questions = await qs.questions_for_attempt(session, a)
    return qs.attempt_out(a, questions, await qs.answers_of(session, a.id), locale)


@router.get("/quizzes/{quiz_id}/attempts/latest")
async def latest_attempt(
    quiz_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Последняя попытка (незавершённая продолжается, завершённая показывает итог)."""
    await _quiz_for_user(session, quiz_id, user)
    a = await session.scalar(
        sa.select(QuizAttempt)
        .where(QuizAttempt.quiz_id == quiz_id, QuizAttempt.user_id == user.id)
        .order_by(QuizAttempt.started_at.desc())
        .limit(1)
    )
    if a is None:
        raise AppError(404, "NOT_FOUND", "No attempts yet")
    return await _attempt_out(session, a, locale)


@router.post("/quizzes/{quiz_id}/attempts", status_code=201)
async def start_attempt(
    quiz_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Начать попытку; незавершённая попытка продолжается, а не создаётся заново."""
    quiz = await _quiz_for_user(session, quiz_id, user)
    if not await qs.load_questions(session, quiz.id):
        raise AppError(404, "NOT_FOUND", "Quiz has no questions")
    a = await session.scalar(
        sa.select(QuizAttempt).where(
            QuizAttempt.quiz_id == quiz.id,
            QuizAttempt.user_id == user.id,
            QuizAttempt.finished_at.is_(None),
        )
    )
    if a is None:
        a = QuizAttempt(id=uuid7(), quiz_id=quiz.id, user_id=user.id)
        session.add(a)
        await session.flush()
        await session.refresh(a)
    return await _attempt_out(session, a, locale)


class AnswerIn(BaseModel):
    question_id: uuid.UUID
    option_id: uuid.UUID


@router.post("/quiz-attempts/{attempt_id}/answers")
async def post_answer(
    attempt_id: uuid.UUID,
    body: AnswerIn,
    session: SessionDep,
    user: CurrentUser,
    locale: Locale = "ru",
) -> dict[str, Any]:
    a = await _attempt(session, attempt_id, user)
    answer, q = await qs.answer(session, a, body.question_id, body.option_id)
    correct = next((oid for oid, ok, _ in q.options if ok), None)
    return {
        "is_correct": answer.is_correct,
        "correct_option_id": str(correct) if correct else None,
        "explanation": q.explanations.get(locale) or q.explanations.get("ru", ""),
    }


@router.post("/quiz-attempts/{attempt_id}/finish")
async def finish_attempt(
    attempt_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    a = await _attempt(session, attempt_id, user)
    await qs.finish(session, a)
    quiz = await session.get(Quiz, a.quiz_id)
    if quiz and quiz.lesson_id:
        await learning.quiz_finished(session, user.id, quiz.lesson_id)
    return await _attempt_out(session, a, locale)
