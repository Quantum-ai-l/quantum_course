"""Обучение и тесты (ТЗ бэкенда, 8): запись на курс, прогресс, кабинет, попытки тестов.

Всё — только свои записи: чужая попытка по id отдаёт 404, а не 403 (ТЗ бэкенда, 5).
Доступ к занятиям, тестам и заданиям — services/course_access.py (ТЗ бэкенда, 7.4).
"""

import uuid
from typing import Any

import sqlalchemy as sa
from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.api.v1.catalog import Locale, _translations, pick, step_answer_out
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import SessionDep
from app.models import (
    Discipline,
    DisciplineTranslation,
    Lab,
    LabSubmission,
    LabTranslation,
    Lesson,
    LessonProgress,
    LessonStep,
    LessonTranslation,
    Module,
    ModuleTranslation,
    Quiz,
    QuizAttempt,
    User,
)
from app.models.common import (
    EnrollmentStatus,
    ProgressStatus,
    PublishStatus,
    SubmissionStatus,
    UserRole,
)
from app.services import course_access as ca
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


async def _by_slug(session: AsyncSession, slug: str) -> Discipline:
    d = await session.scalar(
        sa.select(Discipline).where(
            Discipline.slug == slug,
            Discipline.deleted_at.is_(None),
            Discipline.status == PublishStatus.published,
        )
    )
    if d is None:
        raise AppError(404, "NOT_FOUND", "Discipline not found")
    return d


async def _progress_out(
    session: AsyncSession, state: ca.CourseState, locale: str
) -> dict[str, Any]:
    """Состояние записи, занятий и модулей — для силлабуса и навигации курса."""
    assert state.user is not None
    rows = await session.execute(
        sa.select(Lesson.number, Lesson.slug, LessonProgress.status, LessonStep.position)
        .join(LessonProgress, LessonProgress.lesson_id == Lesson.id)
        .outerjoin(LessonStep, LessonStep.id == LessonProgress.last_step_id)
        .where(
            LessonProgress.user_id == state.user.id,
            Lesson.discipline_id == state.discipline.id,
            Lesson.status == PublishStatus.published,
            Lesson.deleted_at.is_(None),
        )
        .order_by(Lesson.number)
    )
    lessons = [{"number": n, "slug": s, "status": st.value, "last_step": a} for n, s, st, a in rows]
    e = state.enrollment
    return {
        "enrollment": e.status.value if e else None,
        "enrolled": state.enrolled,
        "completed_at": e.completed_at.isoformat() if e and e.completed_at else None,
        "completed": [x["number"] for x in lessons if x["status"] == "completed"],
        "lessons": lessons,
        "modules": [
            {
                "number": m.module.number,
                "status": state.module_status(m),
                "tasks": [ca.task_out(t, state.results.get(t.quiz_id), locale) for t in m.tasks],
            }
            for m in state.modules
        ],
    }


@router.post("/disciplines/{discipline_id}/enroll")
async def enroll(
    discipline_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """«Записаться на курс»; для отложенного — вернуть в «Мои курсы»."""
    d = await _published_discipline(session, discipline_id)
    state = await ca.enroll(session, user, d)
    return await _progress_out(session, state, locale)


@router.post("/disciplines/{discipline_id}/postpone")
async def postpone(
    discipline_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """«Отложить курс»: прогресс и попытки сохраняются."""
    d = await _published_discipline(session, discipline_id)
    await ca.postpone(session, user, d)
    return await _progress_out(session, await ca.course_state(session, d, user), locale)


class ProgressIn(BaseModel):
    step_id: uuid.UUID | None = None  # показанный шаг: отмечается открытым и становится последним
    time_spent_delta: int = Field(default=0, ge=0, le=3600)


async def _require_learning(session: AsyncSession, lesson: Lesson, user: User) -> None:
    """Прогресс и ответы — только записанному и в открытом модуле."""
    d = await session.get(Discipline, lesson.discipline_id)
    assert d is not None
    state = await ca.course_state(session, d, user, sync=False)
    state.require_quizzes(lesson.module_id)


@router.put("/lessons/{lesson_id}/progress")
async def put_progress(
    lesson_id: uuid.UUID, body: ProgressIn, session: SessionDep, user: CurrentUser
) -> dict[str, Any]:
    lesson = await _published_lesson(session, lesson_id)
    await _require_learning(session, lesson, user)
    step = None
    if body.step_id is not None:
        step = await session.get(LessonStep, body.step_id)
        if step is None or step.lesson_id != lesson.id:
            raise AppError(404, "NOT_FOUND", "Step not found")
    row = await learning.update_progress(session, user, lesson, step, body.time_spent_delta)
    return await learning.progress_out(session, row)


class StepAnswerIn(BaseModel):
    """Ответ на шаг-вопрос: вариант (single) или короткий текст (text)."""

    option_id: uuid.UUID | None = None
    text: str | None = Field(default=None, max_length=100)


@router.post("/steps/{step_id}/answers")
async def answer_step(
    step_id: uuid.UUID,
    body: StepAnswerIn,
    session: SessionDep,
    user: CurrentUser,
    locale: Locale = "ru",
) -> dict[str, Any]:
    """Попыток сколько угодно; объяснение — после каждого ответа, верный вариант — после
    верного ответа (ТЗ бэкенда, 7.4). Шаги-вопросы на открытие модулей не влияют."""
    step = await session.get(LessonStep, step_id)
    if step is None:
        raise AppError(404, "NOT_FOUND", "Step not found")
    lesson = await _published_lesson(session, step.lesson_id)
    await _require_learning(session, lesson, user)
    if step.kind.value != "question":
        raise AppError(409, "STEP_KIND_MISMATCH", "Step is not a question")
    r = await learning.answer_step(session, user, lesson, step, body.option_id, body.text, locale)
    return {
        **step_answer_out(r.question, r.answer.is_correct, locale),
        "solved": r.solved,
        "lesson_status": r.lesson_status.value,
    }


@router.get("/me/disciplines/{slug}/progress")
async def my_discipline_progress(
    slug: str, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Запись на курс, занятия и модули (`locked` / `open` / `completed`) с их заданиями."""
    d = await _by_slug(session, slug)
    return await _progress_out(session, await ca.course_state(session, d, user), locale)


@router.get("/disciplines/{slug}/modules/{number}/tasks")
async def module_tasks(
    slug: str, number: int, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Контрольные задания модуля: название, тип, сдано ли, лучший результат."""
    d = await _by_slug(session, slug)
    state = await ca.course_state(session, d, user)
    m = next((x for x in state.modules if x.module.number == number), None)
    if m is None:
        raise AppError(404, "NOT_FOUND", "Module not found")
    state.require_quizzes(m.module.id)
    title = pick(
        (await _translations(session, ModuleTranslation, "module_id", [m.module.id]))[m.module.id],
        locale,
    )
    dtr = pick(
        (await _translations(session, DisciplineTranslation, "discipline_id", [d.id]))[d.id],
        locale,
    )
    return {
        "discipline": {"id": str(d.id), "slug": d.slug, "code": d.code, "title": dtr.title},
        "module": {
            "number": m.module.number,
            "title": title.title if title else "",
            "status": state.module_status(m),
        },
        "tasks": [ca.task_out(t, state.results.get(t.quiz_id), locale) for t in m.tasks],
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
                    "SELECT v.*, e.status AS enrollment, e.completed_at "
                    "FROM v_discipline_progress v "
                    "JOIN disciplines d ON d.id = v.discipline_id "
                    "JOIN enrollments e ON e.user_id = v.user_id "
                    "AND e.discipline_id = v.discipline_id "
                    "WHERE v.user_id = :u AND d.deleted_at IS NULL AND d.status = 'published' "
                    "ORDER BY v.last_activity DESC NULLS LAST, e.enrolled_at DESC"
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
        ).all()
    )
    by_id: dict[uuid.UUID, dict[str, Any]] = {}
    for p in progress:
        did = p["discipline_id"]
        if did not in info:
            continue
        by_id[did] = {
            "id": str(did),
            "discipline": info[did],
            "status": p["enrollment"],
            "completed_at": p["completed_at"].isoformat() if p["completed_at"] else None,
            "done": p["lessons_completed"],
            "total": p["lessons_total"],
            "quiz_avg": float(p["quiz_avg"]) if p["quiz_avg"] is not None else None,
            "labs_accepted": p["labs_accepted"],
            "labs_total": labs_total.get(did, 0),
            "last_activity": p["last_activity"].isoformat() if p["last_activity"] else None,
        }
    courses = list(by_id.values())
    active = {k: v for k, v in by_id.items() if v["status"] != EnrollmentStatus.dropped.value}

    return {
        "continue": await _continue(session, user, locale, active),
        "courses": courses,
        "labs": await _labs(session, user, disc_ids, info, locale),
        "recent_quizzes": await _recent_quizzes(session, user, locale),
        "stats": await _stats(session, user),
    }


async def _continue(
    session: AsyncSession, user: User, locale: str, courses: dict[uuid.UUID, dict[str, Any]]
) -> dict[str, Any] | None:
    """Последнее начатое занятие; если оно пройдено — следующее занятие курса."""
    if not courses:
        return None
    last = (
        await session.execute(
            sa.select(LessonProgress, Lesson)
            .join(Lesson, Lesson.id == LessonProgress.lesson_id)
            .join(Discipline, Discipline.id == Lesson.discipline_id)
            .where(
                LessonProgress.user_id == user.id,
                Lesson.discipline_id.in_(list(courses)),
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
    step = await learning.last_step_number(session, row)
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
        lesson, step = nxt, None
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
        "step": step,
        "steps": await session.scalar(
            sa.select(sa.func.count()).where(LessonStep.lesson_id == lesson.id)
        ),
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


async def _quiz_for_user(
    session: AsyncSession, quiz_id: uuid.UUID, user: User
) -> tuple[Quiz, ca.CourseState | None]:
    """Тест занятия или задание модуля — записанному и в открытом модуле (ТЗ бэкенда, 7.4);
    тест анализа лабораторной — по правилам лабораторной. Администратору — любой."""
    quiz = await session.get(Quiz, quiz_id)
    if quiz is None:
        raise AppError(404, "NOT_FOUND", "Quiz not found")
    module_id: uuid.UUID | None = None
    discipline_id: uuid.UUID | None = None
    if quiz.lesson_id:
        lesson = await session.get(Lesson, quiz.lesson_id)
        if user.role != UserRole.admin:
            lesson = await _published_lesson(session, quiz.lesson_id)
        if lesson is not None:
            module_id, discipline_id = lesson.module_id, lesson.discipline_id
    elif quiz.module_id:
        module = await session.get(Module, quiz.module_id)
        if module is None:
            raise AppError(404, "NOT_FOUND", "Quiz not found")
        module_id, discipline_id = module.id, module.discipline_id
        if user.role != UserRole.admin:
            await _published_discipline(session, discipline_id)
    elif quiz.lab_id and user.role != UserRole.admin:
        lab = await session.get(Lab, quiz.lab_id)
        if lab is None or lab.status != PublishStatus.published:
            raise AppError(404, "NOT_FOUND", "Quiz not found")
    if module_id is None or discipline_id is None:
        return quiz, None
    d = await session.get(Discipline, discipline_id)
    assert d is not None
    state = await ca.course_state(session, d, user, sync=False)
    state.require_quizzes(module_id)
    return quiz, state


async def _attempt(session: AsyncSession, attempt_id: uuid.UUID, user: User) -> QuizAttempt:
    a = await session.get(QuizAttempt, attempt_id)
    if a is None or a.user_id != user.id:
        raise AppError(404, "NOT_FOUND", "Attempt not found")
    return a


async def _reveal(session: AsyncSession, quiz: Quiz, user: User) -> bool:
    """Во всех тестах верно/неверно и разбор — только после сдачи (лучшая попытка ≥ порога)."""
    return await ca.quiz_passed(session, user.id, quiz)


async def _attempt_out(
    session: AsyncSession, a: QuizAttempt, quiz: Quiz, user: User, locale: str
) -> dict[str, Any]:
    questions = await qs.questions_for_attempt(session, a)
    finished = a.finished_at is not None
    reveal = finished and await _reveal(session, quiz, user)
    out = qs.attempt_out(a, questions, await qs.answers_of(session, a.id), locale, reveal)
    out["is_control"] = quiz.is_control
    out["pass_ratio"] = float(quiz.pass_ratio)
    out["passed"] = (
        (bool(a.max_score) and (a.score or 0) / (a.max_score or 1) >= float(quiz.pass_ratio) - 1e-9)
        if finished
        else None
    )
    return out


@router.get("/quizzes/{quiz_id}/attempts/latest")
async def latest_attempt(
    quiz_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Последняя попытка (незавершённая продолжается, завершённая показывает итог)."""
    quiz, _ = await _quiz_for_user(session, quiz_id, user)
    a = await session.scalar(
        sa.select(QuizAttempt)
        .where(QuizAttempt.quiz_id == quiz_id, QuizAttempt.user_id == user.id)
        .order_by(QuizAttempt.started_at.desc())
        .limit(1)
    )
    if a is None:
        raise AppError(404, "NOT_FOUND", "No attempts yet")
    return await _attempt_out(session, a, quiz, user, locale)


@router.post("/quizzes/{quiz_id}/attempts", status_code=201)
async def start_attempt(
    quiz_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Начать попытку; незавершённая попытка продолжается, а не создаётся заново."""
    quiz, _ = await _quiz_for_user(session, quiz_id, user)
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
    return await _attempt_out(session, a, quiz, user, locale)


class AnswerIn(BaseModel):
    """Ответ по типу вопроса: вариант (single) или короткий текст (text)."""

    question_id: uuid.UUID
    option_id: uuid.UUID | None = None
    text: str | None = Field(default=None, max_length=100)


@router.post("/quiz-attempts/{attempt_id}/answers")
async def post_answer(
    attempt_id: uuid.UUID,
    body: AnswerIn,
    session: SessionDep,
    user: CurrentUser,
    locale: Locale = "ru",
) -> dict[str, Any]:
    a = await _attempt(session, attempt_id, user)
    quiz, _ = await _quiz_for_user(session, a.quiz_id, user)
    await _quiz_for_user(session, a.quiz_id, user)
    _, q = await qs.answer(session, a, body.question_id, body.option_id, body.text, locale)
    # попытка не завершена: верно/неверно и разбор не отдаём ни в каком тесте
    return {"is_correct": None, **qs.reveal_out(q, locale, False)}


@router.post("/quiz-attempts/{attempt_id}/finish")
async def finish_attempt(
    attempt_id: uuid.UUID, session: SessionDep, user: CurrentUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Завершить попытку. Контрольное задание пересчитывает модули: если сдача открыла
    следующий модуль, он приходит в `unlocked_module`."""
    a = await _attempt(session, attempt_id, user)
    quiz, state = await _quiz_for_user(session, a.quiz_id, user)
    await qs.finish(session, a)
    if quiz.lesson_id:
        await learning.quiz_finished(session, user, quiz.lesson_id)
    unlocked = None
    if quiz.is_control and state is not None:
        before = {m.module.id for m in state.modules if m.unlocked}
        fresh = await ca.course_state(session, state.discipline, user)
        opened = [m.module for m in fresh.modules if m.unlocked and m.module.id not in before]
        if opened:
            m = opened[0]
            first = await session.scalar(
                sa.select(Lesson)
                .where(
                    Lesson.module_id == m.id,
                    Lesson.status == PublishStatus.published,
                    Lesson.deleted_at.is_(None),
                )
                .order_by(Lesson.number)
                .limit(1)
            )
            unlocked = {"number": m.number, "first_lesson": first.slug if first else None}
    out = await _attempt_out(session, a, quiz, user, locale)
    out["unlocked_module"] = unlocked
    return out
