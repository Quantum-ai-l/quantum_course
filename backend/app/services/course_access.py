"""Доступ к курсу и открытие модулей (ТЗ общее, 3.1; ТЗ бэкенда, 7.4; БД, 4.4–4.5).

Одна точка правды для всех эндпоинтов занятия, теста и задания:
- гость и незаписанный пользователь видят только модуль для ознакомления (`is_preview`);
- записанный — открытые модули (`module_progress`); при «модулях по порядку» следующий модуль
  открывается, когда сданы все контрольные задания текущего, без них — сразу;
- открытый модуль не закрывается;
- курс пройден, когда сданы все контрольные задания (если их нет — пройдены все занятия).
"""

import math
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import (
    Discipline,
    Enrollment,
    Lesson,
    LessonProgress,
    LessonTranslation,
    Module,
    ModuleProgress,
    Quiz,
    QuizAttempt,
    QuizQuestion,
    QuizTranslation,
    User,
)
from app.models.common import EnrollmentStatus, ProgressStatus, PublishStatus, UserRole

Access = Literal["open", "login_required", "enrollment_required", "module_locked"]


# ---------- контрольные задания ----------


@dataclass
class Task:
    """Контрольное задание: отдельное задание модуля или контрольный тест занятия."""

    quiz_id: uuid.UUID
    module_id: uuid.UUID
    kind: Literal["task", "lesson"]
    pass_ratio: float
    questions: int
    position: int
    titles: dict[str, str] = field(default_factory=dict)
    lesson: Lesson | None = None
    lesson_titles: dict[str, str] = field(default_factory=dict)

    @property
    def need(self) -> int:
        """Сколько верных ответов нужно для сдачи при текущем числе вопросов."""
        return max(1, math.ceil(self.pass_ratio * self.questions - 1e-9))


@dataclass
class Result:
    score: int
    max_score: int
    attempts: int

    @property
    def ratio(self) -> float:
        return self.score / self.max_score if self.max_score else 0.0


def _with_questions() -> Any:
    return sa.exists().where(QuizQuestion.quiz_id == Quiz.id, QuizQuestion.is_hidden.is_(False))


async def control_tasks(session: AsyncSession, discipline_id: uuid.UUID) -> list[Task]:
    """Все контрольные задания курса с хотя бы одним видимым вопросом, по модулям и порядку."""
    counts = (
        sa.select(QuizQuestion.quiz_id, sa.func.count().label("n"))
        .where(QuizQuestion.is_hidden.is_(False))
        .group_by(QuizQuestion.quiz_id)
        .subquery()
    )
    own = (
        await session.execute(
            sa.select(Quiz, counts.c.n)
            .join(Module, Module.id == Quiz.module_id)
            .join(counts, counts.c.quiz_id == Quiz.id)
            .where(Module.discipline_id == discipline_id)
            .order_by(Quiz.position)
        )
    ).all()
    of_lessons = (
        await session.execute(
            sa.select(Quiz, counts.c.n, Lesson)
            .join(Lesson, Lesson.id == Quiz.lesson_id)
            .join(counts, counts.c.quiz_id == Quiz.id)
            .where(
                Lesson.discipline_id == discipline_id,
                Lesson.status == PublishStatus.published,
                Lesson.deleted_at.is_(None),
                Quiz.is_control,
            )
            .order_by(Lesson.number)
        )
    ).all()
    tasks: list[Task] = []
    for lq, n, lesson in of_lessons:
        tasks.append(
            Task(
                lq.id,
                lesson.module_id,
                "lesson",
                float(lq.pass_ratio),
                n,
                lesson.number,
                {},
                lesson,
            )
        )
    for q, n in own:
        assert q.module_id is not None
        tasks.append(
            Task(q.id, q.module_id, "task", float(q.pass_ratio), n, 1000 + (q.position or 0))
        )
    ids = [t.quiz_id for t in tasks if t.kind == "task"]
    if ids:
        for tr in await session.scalars(
            sa.select(QuizTranslation).where(QuizTranslation.quiz_id.in_(ids))
        ):
            next(t for t in tasks if t.quiz_id == tr.quiz_id).titles[tr.locale] = tr.title
    lesson_ids = [t.lesson.id for t in tasks if t.lesson]
    if lesson_ids:
        for ltr in await session.scalars(
            sa.select(LessonTranslation).where(LessonTranslation.lesson_id.in_(lesson_ids))
        ):
            for t in tasks:
                if t.lesson and t.lesson.id == ltr.lesson_id:
                    t.lesson_titles[ltr.locale] = ltr.title
    tasks.sort(key=lambda t: t.position)
    return tasks


async def best_results(
    session: AsyncSession, user_id: uuid.UUID, quiz_ids: list[uuid.UUID]
) -> dict[uuid.UUID, Result]:
    """Лучшая завершённая попытка по каждому тесту (по доле верных) и число попыток."""
    if not quiz_ids:
        return {}
    out: dict[uuid.UUID, Result] = {}
    for a in await session.scalars(
        sa.select(QuizAttempt).where(
            QuizAttempt.user_id == user_id,
            QuizAttempt.quiz_id.in_(quiz_ids),
            QuizAttempt.finished_at.is_not(None),
        )
    ):
        r = Result(a.score or 0, a.max_score or 0, 1)
        old = out.get(a.quiz_id)
        if old is None:
            out[a.quiz_id] = r
        else:
            if r.ratio > old.ratio:
                old.score, old.max_score = r.score, r.max_score
            old.attempts += 1
    return out


def passed(task: Task, result: Result | None) -> bool:
    return result is not None and result.max_score > 0 and result.ratio >= task.pass_ratio - 1e-9


async def quiz_passed(session: AsyncSession, user_id: uuid.UUID, quiz: Quiz) -> bool:
    """Сдан ли тест: лучшая завершённая попытка не ниже порога."""
    r = (await best_results(session, user_id, [quiz.id])).get(quiz.id)
    return r is not None and r.max_score > 0 and r.ratio >= float(quiz.pass_ratio) - 1e-9


# ---------- состояние курса для пользователя ----------


@dataclass
class ModuleState:
    module: Module
    unlocked: bool
    completed: bool
    tasks: list[Task]


@dataclass
class CourseState:
    discipline: Discipline
    user: User | None
    enrollment: Enrollment | None
    modules: list[ModuleState]
    results: dict[uuid.UUID, Result]
    newly_unlocked: list[Module] = field(default_factory=list)

    @property
    def is_admin(self) -> bool:
        return self.user is not None and self.user.role == UserRole.admin

    @property
    def enrolled(self) -> bool:
        """Записан и курс не отложен."""
        return self.enrollment is not None and self.enrollment.status != EnrollmentStatus.dropped

    def module(self, module_id: uuid.UUID) -> ModuleState | None:
        return next((m for m in self.modules if m.module.id == module_id), None)

    def access(self, module_id: uuid.UUID) -> Access:
        """Доступ к занятиям модуля (ТЗ бэкенда, 7.4)."""
        m = self.module(module_id)
        if self.is_admin or (m is not None and m.module.is_preview):
            return "open"
        if self.user is None:
            return "login_required"
        if not self.enrolled:
            return "enrollment_required"
        return "open" if m is not None and m.unlocked else "module_locked"

    def can_take_quizzes(self, module_id: uuid.UUID) -> Access:
        """Тесты и задания — только записанному (администратору — всегда)."""
        if self.is_admin:
            return "open"
        if self.user is None:
            return "login_required"
        if not self.enrolled:
            return "enrollment_required"
        m = self.module(module_id)
        if m is not None and (m.unlocked or m.module.is_preview):
            return "open"
        return "module_locked"

    def require_quizzes(self, module_id: uuid.UUID) -> None:
        access = self.can_take_quizzes(module_id)
        if access == "login_required":
            raise AppError(401, "UNAUTHORIZED", "Sign in required")
        if access == "enrollment_required":
            raise AppError(403, "ENROLLMENT_REQUIRED", "Enroll in the course first")
        if access == "module_locked":
            raise AppError(403, "MODULE_LOCKED", "Module is locked")

    def unlock_info(self, module_id: uuid.UUID, locale: str) -> dict[str, Any] | None:
        """Что сдать, чтобы открыть модуль: несданные задания предыдущего модуля."""
        idx = next((i for i, m in enumerate(self.modules) if m.module.id == module_id), None)
        if idx is None or idx == 0:
            return None
        prev = self.modules[idx - 1]
        return {
            "module": prev.module.number,
            "tasks": [
                task_out(t, self.results.get(t.quiz_id), locale)
                for t in prev.tasks
                if not passed(t, self.results.get(t.quiz_id))
            ],
        }

    def module_status(self, m: ModuleState) -> Literal["locked", "open", "completed"]:
        if self.is_admin and not m.unlocked:
            return "open"
        if not m.unlocked:
            return "locked"
        return "completed" if m.completed else "open"


def _pick(rows: dict[str, str], locale: str) -> str:
    return rows.get(locale) or rows.get("ru") or ""


def task_out(t: Task, r: Result | None, locale: str) -> dict[str, Any]:
    return {
        "quiz_id": str(t.quiz_id),
        "kind": t.kind,
        "title": _pick(t.titles, locale) if t.kind == "task" else _pick(t.lesson_titles, locale),
        "lesson": {"number": t.lesson.number, "slug": t.lesson.slug} if t.lesson else None,
        "questions": t.questions,
        "need": t.need,
        "passed": passed(t, r),
        "best": {"score": r.score, "max_score": r.max_score} if r else None,
        "attempts": r.attempts if r else 0,
    }


async def _modules(session: AsyncSession, discipline_id: uuid.UUID) -> list[Module]:
    return list(
        await session.scalars(
            sa.select(Module).where(Module.discipline_id == discipline_id).order_by(Module.number)
        )
    )


async def _all_lessons_done(session: AsyncSession, user_id: uuid.UUID, d: Discipline) -> bool:
    left = await session.scalar(
        sa.select(sa.func.count())
        .select_from(Lesson)
        .outerjoin(
            LessonProgress,
            sa.and_(LessonProgress.lesson_id == Lesson.id, LessonProgress.user_id == user_id),
        )
        .where(
            Lesson.discipline_id == d.id,
            Lesson.status == PublishStatus.published,
            Lesson.deleted_at.is_(None),
            sa.or_(
                LessonProgress.status.is_(None), LessonProgress.status != ProgressStatus.completed
            ),
        )
    )
    return not left


async def course_state(
    session: AsyncSession, d: Discipline, user: User | None, sync: bool = True
) -> CourseState:
    """Состояние курса для пользователя. sync — открыть модули, которые уже пора открыть
    (после сдачи задания, при записи, после того как администратор добавил модуль)."""
    modules = await _modules(session, d.id)
    tasks = await control_tasks(session, d.id)
    by_module: dict[uuid.UUID, list[Task]] = defaultdict(list)
    for t in tasks:
        by_module[t.module_id].append(t)

    enrollment = await session.get(Enrollment, (user.id, d.id)) if user else None
    results = await best_results(session, user.id, [t.quiz_id for t in tasks]) if user else {}
    rows: dict[uuid.UUID, ModuleProgress] = {}
    if user and modules:
        rows = {
            r.module_id: r
            for r in await session.scalars(
                sa.select(ModuleProgress).where(
                    ModuleProgress.user_id == user.id,
                    ModuleProgress.module_id.in_([m.id for m in modules]),
                )
            )
        }
    # сколько занятий не пройдено в каждом модуле (опубликованные, не удалённые)
    lessons_left: dict[uuid.UUID, int] = {}
    if user and modules:
        lessons_left = {
            mid: n
            for mid, n in (
                await session.execute(
                    sa.select(Lesson.module_id, sa.func.count())
                    .select_from(Lesson)
                    .outerjoin(
                        LessonProgress,
                        sa.and_(
                            LessonProgress.lesson_id == Lesson.id,
                            LessonProgress.user_id == user.id,
                        ),
                    )
                    .where(
                        Lesson.discipline_id == d.id,
                        Lesson.status == PublishStatus.published,
                        Lesson.deleted_at.is_(None),
                        sa.or_(
                            LessonProgress.status.is_(None),
                            LessonProgress.status != ProgressStatus.completed,
                        ),
                    )
                    .group_by(Lesson.module_id)
                )
            )
        }
    state = CourseState(d, user, enrollment, [], results)
    active = enrollment is not None and enrollment.status != EnrollmentStatus.dropped
    now = datetime.now(UTC)

    def unlock(m: Module) -> None:
        row = ModuleProgress(user_id=user.id, module_id=m.id, unlocked_at=now)  # type: ignore[union-attr]
        session.add(row)
        rows[m.id] = row
        state.newly_unlocked.append(m)

    for i, m in enumerate(modules):
        if sync and active and m.id not in rows and (not d.sequential or i == 0):
            unlock(m)
        row = rows.get(m.id)
        mtasks = by_module.get(m.id, [])
        done = all(passed(t, results.get(t.quiz_id)) for t in mtasks)
        # следующий модуль открывается, когда сданы все контрольные задания этого
        gate = row is not None and done
        # пройден — задания сданы и занятия пройдены; считается на сейчас: добавленное позже
        # задание или занятие снова делает модуль непройденным (открытым он остаётся);
        # completed_at — только дата первого прохождения
        completed = gate and not lessons_left.get(m.id, 0)
        if row is not None and sync and active and completed and row.completed_at is None:
            row.completed_at = now
        if sync and active and gate and i + 1 < len(modules):
            nxt = modules[i + 1]
            if nxt.id not in rows:
                unlock(nxt)
        state.modules.append(ModuleState(m, row is not None, completed, mtasks))

    if sync and active and enrollment is not None and modules:
        # курс пройден: сданы все контрольные задания и пройдены все занятия
        finished = all(ms.completed for ms in state.modules) and await _all_lessons_done(
            session, enrollment.user_id, d
        )
        if finished and enrollment.status != EnrollmentStatus.completed:
            enrollment.status = EnrollmentStatus.completed
            enrollment.completed_at = now
        elif not finished and enrollment.status == EnrollmentStatus.completed:
            # в курс добавили занятие или задание — курс снова в работе
            enrollment.status = EnrollmentStatus.active
            enrollment.completed_at = None
    if state.newly_unlocked or session.dirty:
        await session.flush()
    return state


async def enroll(session: AsyncSession, user: User, d: Discipline) -> CourseState:
    """«Записаться на курс» или «Вернуться к курсу» (для отложенного)."""
    e = await session.get(Enrollment, (user.id, d.id))
    if e is None:
        session.add(Enrollment(user_id=user.id, discipline_id=d.id, status=EnrollmentStatus.active))
        await session.flush()
    elif e.status == EnrollmentStatus.dropped:
        # пройденный раньше курс снова станет пройденным при пересчёте
        e.status = EnrollmentStatus.active
        e.completed_at = None
        await session.flush()
    return await course_state(session, d, user)


async def postpone(session: AsyncSession, user: User, d: Discipline) -> None:
    """«Отложить курс»: уходит из «Моих курсов», прогресс и попытки остаются."""
    e = await session.get(Enrollment, (user.id, d.id))
    if e is None:
        raise AppError(404, "NOT_FOUND", "Not enrolled")
    e.status = EnrollmentStatus.dropped
    await session.flush()
