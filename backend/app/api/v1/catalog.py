"""Каталог и контент (ТЗ бэкенда, 8): дисциплины, силлабус, занятие, глоссарий, библиотека.

Переводы: запрошенный язык, при его отсутствии — русский. У шага отдельно сообщается,
что он показан на русском (`fallback_locale`), чтобы фронт показал плашку «только на русском».
Занятие — список шагов (БД 1.5); содержимое шага — GET .../steps/{n}.
"""

import uuid
from collections import defaultdict
from typing import Annotated, Any

import sqlalchemy as sa
from fastapi import APIRouter, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser, OptionalUser
from app.content.build import build_lesson
from app.core.errors import AppError
from app.db.session import SessionDep
from app.models import (
    Device,
    DeviceRun,
    Direction,
    DirectionTranslation,
    Discipline,
    DisciplineAuthor,
    DisciplineTranslation,
    Lab,
    LabTranslation,
    LearningOutcome,
    LearningOutcomeTranslation,
    Lesson,
    LessonBlock,
    LessonContent,
    LessonProgress,
    LessonStep,
    LessonTerm,
    LessonTranslation,
    LibraryItem,
    Module,
    ModuleTranslation,
    Quiz,
    QuizQuestion,
    Term,
    TermTranslation,
    User,
)
from app.models.circuits import Circuit
from app.models.common import BlockType, CourseLevel, PublishStatus, StepKind, UserRole
from app.models.learning import StepProgress as StepProgressModel
from app.services import course_access as ca
from app.services import learning
from app.services import lessons as ls
from app.services import quizzes as qs

router = APIRouter(tags=["catalog"])
Locale = Annotated[str, Query(pattern="^(kk|ru|en)$")]


def cover_url(d: Discipline) -> str | None:
    return f"/api/v1/files/{d.cover_file_id}" if d.cover_file_id else None


def pick(rows: dict[str, Any], locale: str) -> Any:
    """Перевод на языке или русский."""
    return rows.get(locale) or rows.get("ru")


async def _translations(
    session: AsyncSession, model: Any, key: str, ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, Any]]:
    out: dict[uuid.UUID, dict[str, Any]] = defaultdict(dict)
    if ids:
        for row in await session.scalars(sa.select(model).where(getattr(model, key).in_(ids))):
            out[getattr(row, key)][row.locale] = row
    return out


async def _published(session: AsyncSession, slug: str) -> Discipline:
    d = await session.scalar(
        sa.select(Discipline).where(
            Discipline.slug == slug,
            Discipline.status == PublishStatus.published,
            Discipline.deleted_at.is_(None),
        )
    )
    if d is None:
        raise AppError(404, "NOT_FOUND", "Discipline not found")
    return d


async def _lessons(session: AsyncSession, discipline_id: uuid.UUID) -> list[Lesson]:
    return list(
        await session.scalars(
            sa.select(Lesson)
            .where(
                Lesson.discipline_id == discipline_id,
                Lesson.status == PublishStatus.published,
                Lesson.deleted_at.is_(None),
            )
            .order_by(Lesson.number)
        )
    )


async def _parts(session: AsyncSession, lessons: list[Lesson]) -> dict[uuid.UUID, list[str]]:
    """Части занятия для программы курса: теория, Python, Qiskit, PennyLane, тест, SpinQ."""
    ids = [lesson.id for lesson in lessons]
    parts: dict[uuid.UUID, list[str]] = {i: ["theory"] for i in ids}
    if not ids:
        return parts
    code = await session.execute(
        sa.select(
            LessonBlock.lesson_id,
            LessonBlock.code_python,
            LessonBlock.code_qiskit,
            LessonBlock.code_pennylane,
        ).where(
            LessonBlock.lesson_id.in_(ids),
            LessonBlock.type == BlockType.code,
            LessonBlock.locale == "ru",
        )
    )
    for lesson_id, py, q, p in code:
        if py and "python" not in parts[lesson_id]:
            parts[lesson_id].append("python")
        if q and "qiskit" not in parts[lesson_id]:
            parts[lesson_id].append("qiskit")
        if p and "pennylane" not in parts[lesson_id]:
            parts[lesson_id].append("pennylane")
    quiz_lessons = set(
        (
            await session.scalars(
                sa.select(Quiz.lesson_id)
                .join(QuizQuestion, QuizQuestion.quiz_id == Quiz.id)
                .where(Quiz.lesson_id.in_(ids), QuizQuestion.is_hidden.is_(False))
            )
        ).all()
    ) | set(
        (
            await session.scalars(
                sa.select(LessonStep.lesson_id).where(
                    LessonStep.lesson_id.in_(ids), LessonStep.kind == StepKind.question
                )
            )
        ).all()
    )
    for lesson_id in ids:
        if lesson_id in quiz_lessons:
            parts[lesson_id].append("quiz")
    for lab_lesson in await session.scalars(
        sa.select(Lab.lesson_id).where(Lab.lesson_id.in_(ids), Lab.requires_device)
    ):
        if lab_lesson and "device" not in parts[lab_lesson]:
            parts[lab_lesson].append("device")
    return parts


async def _content_locales(session: AsyncSession, lesson_ids: list[uuid.UUID]) -> list[str]:
    if not lesson_ids:
        return []
    rows = await session.scalars(
        sa.select(LessonContent.locale).where(LessonContent.lesson_id.in_(lesson_ids)).distinct()
    )
    order = ["kk", "ru", "en"]
    return sorted(set(rows), key=order.index)


@router.get("/directions")
async def list_directions(session: SessionDep, locale: Locale = "ru") -> list[dict[str, Any]]:
    """Направления по порядку; courses_count — опубликованные неудалённые курсы."""
    directions = list(await session.scalars(sa.select(Direction).order_by(Direction.position)))
    tr = await _translations(
        session, DirectionTranslation, "direction_id", [x.id for x in directions]
    )
    counts = {
        did: n
        for did, n in (
            await session.execute(
                sa.select(Discipline.direction_id, sa.func.count())
                .where(
                    Discipline.status == PublishStatus.published,
                    Discipline.deleted_at.is_(None),
                    Discipline.direction_id.is_not(None),
                )
                .group_by(Discipline.direction_id)
            )
        )
    }
    return [
        {
            "slug": x.slug,
            "title": pick(tr[x.id], locale).title,
            "courses_count": counts.get(x.id, 0),
        }
        for x in directions
    ]


@router.get("/disciplines")
async def list_disciplines(
    session: SessionDep,
    locale: Locale = "ru",
    q: str = "",
    lang: str = "",
    level: CourseLevel | None = None,
    direction: str = "",
    spinq: bool = False,
) -> list[dict[str, Any]]:
    query = sa.select(Discipline).where(
        Discipline.status == PublishStatus.published, Discipline.deleted_at.is_(None)
    )
    if level is not None:
        query = query.where(Discipline.level == level)
    if direction:
        query = query.where(
            Discipline.direction_id
            == sa.select(Direction.id).where(Direction.slug == direction).scalar_subquery()
        )
    ds = list(await session.scalars(query.order_by(Discipline.code)))
    ids = [d.id for d in ds]
    tr = await _translations(session, DisciplineTranslation, "discipline_id", ids)
    dir_ids = {d.direction_id for d in ds if d.direction_id}
    dirs = (
        {
            x.id: x
            for x in await session.scalars(sa.select(Direction).where(Direction.id.in_(dir_ids)))
        }
        if dir_ids
        else {}
    )
    dir_tr = await _translations(session, DirectionTranslation, "direction_id", list(dirs))
    owner_ids = {d.owner_id for d in ds if d.owner_id}
    owners = (
        {u.id: u for u in await session.scalars(sa.select(User).where(User.id.in_(owner_ids)))}
        if owner_ids
        else {}
    )
    authors_by: dict[uuid.UUID, list[str]] = defaultdict(list)
    if ids:
        for did, name in await session.execute(
            sa.select(DisciplineAuthor.discipline_id, DisciplineAuthor.display_name)
            .where(DisciplineAuthor.discipline_id.in_(ids))
            .order_by(DisciplineAuthor.position)
        ):
            authors_by[did].append(name)
    needle = q.strip().lower()
    out = []
    for d in ds:
        lessons = await _lessons(session, d.id)
        labs = list(
            await session.scalars(
                sa.select(Lab).where(
                    Lab.discipline_id == d.id, Lab.status == PublishStatus.published
                )
            )
        )
        uses_spinq = any(lab.requires_device for lab in labs)
        if spinq and not uses_spinq:
            continue
        langs = await _content_locales(session, [lesson.id for lesson in lessons])
        if lang and lang not in langs:
            continue
        t = pick(tr[d.id], locale)
        owner = owners.get(d.owner_id) if d.owner_id else None
        authors = authors_by.get(d.id) or (
            [owner.full_name] if owner and owner.role != UserRole.admin else []
        )
        dir_item = None
        if d.direction_id and d.direction_id in dirs:
            dir_item = {
                "slug": dirs[d.direction_id].slug,
                "title": pick(dir_tr[d.direction_id], locale).title,
            }
        if needle:
            haystack = [d.code, t.title, t.summary or "", *authors_by.get(d.id, [])]
            if owner:
                haystack.append(owner.full_name)
            if dir_item:
                haystack.append(dir_item["title"])
            if not any(needle in s.lower() for s in haystack):
                continue
        out.append(
            {
                "code": d.code,
                "slug": d.slug,
                "title": t.title,
                "summary": t.summary or "",
                "languages": langs,
                "lessons_count": len(lessons),
                "labs_count": len(labs),
                "uses_spinq": uses_spinq,
                "level": d.level.value if d.level else None,
                "direction": dir_item,
                "authors": authors,
                "cover_url": cover_url(d),
            }
        )
    return out


@router.get("/disciplines/{slug}")
async def syllabus(slug: str, session: SessionDep, locale: Locale = "ru") -> dict[str, Any]:
    d = await _published(session, slug)
    dtr = pick(
        (await _translations(session, DisciplineTranslation, "discipline_id", [d.id]))[d.id], locale
    )
    modules = list(
        await session.scalars(
            sa.select(Module).where(Module.discipline_id == d.id).order_by(Module.number)
        )
    )
    mtr = await _translations(session, ModuleTranslation, "module_id", [m.id for m in modules])
    lessons = await _lessons(session, d.id)
    ltr = await _translations(
        session, LessonTranslation, "lesson_id", [lesson.id for lesson in lessons]
    )
    parts = await _parts(session, lessons)
    module_no = {m.id: m.number for m in modules}
    outcomes = list(
        await session.scalars(
            sa.select(LearningOutcome)
            .where(LearningOutcome.discipline_id == d.id)
            .order_by(LearningOutcome.position)
        )
    )
    otr = await _translations(
        session, LearningOutcomeTranslation, "outcome_id", [o.id for o in outcomes]
    )
    authors = list(
        await session.scalars(
            sa.select(DisciplineAuthor)
            .where(DisciplineAuthor.discipline_id == d.id)
            .order_by(DisciplineAuthor.position)
        )
    )
    labs = list(
        await session.scalars(
            sa.select(Lab)
            .where(Lab.discipline_id == d.id, Lab.status == PublishStatus.published)
            .order_by(Lab.number)
        )
    )
    labtr = await _translations(session, LabTranslation, "lab_id", [lab.id for lab in labs])
    devices = dict(
        (
            await session.execute(
                sa.select(DeviceRun.id, Device.name)
                .join(Device, Device.id == DeviceRun.device_id)
                .where(
                    DeviceRun.id.in_(
                        [lab.demo_device_run_id for lab in labs if lab.demo_device_run_id]
                    )
                )
            )
        ).all()
    )
    lesson_no = {lesson.id: lesson.number for lesson in lessons}
    preview = {m.id for m in modules if m.is_preview}
    tasks = await ca.control_tasks(session, d.id)
    return {
        "id": str(d.id),
        "sequential": d.sequential,
        "code": d.code,
        "slug": d.slug,
        "updated_at": d.updated_at.isoformat(),
        "title": dtr.title,
        "summary": dtr.summary or "",
        "cover_url": cover_url(d),
        "languages": await _content_locales(session, [lesson.id for lesson in lessons]),
        "outcomes": [pick(otr[o.id], locale).text for o in outcomes if otr[o.id]],
        "modules": [
            {
                "number": m.number,
                "title": pick(mtr[m.id], locale).title,
                "is_preview": m.is_preview,
                # контрольные задания модуля — без результатов (они в /me/.../progress)
                "tasks": [
                    {
                        k: v
                        for k, v in ca.task_out(t, None, locale).items()
                        if k in ("quiz_id", "kind", "title", "lesson", "questions", "need")
                    }
                    for t in tasks
                    if t.module_id == m.id
                ],
            }
            for m in modules
        ],
        "lessons": [
            {
                "id": str(lesson.id),
                "number": lesson.number,
                "slug": lesson.slug,
                "module": module_no[lesson.module_id],
                "duration_min": lesson.duration_min,
                "is_preview": lesson.module_id in preview,
                "title": pick(ltr[lesson.id], locale).title,
                "parts": parts[lesson.id],
            }
            for lesson in lessons
        ],
        "labs": [
            {
                "id": str(lab.id),
                "number": lab.number,
                "title": pick(labtr[lab.id], locale).title,
                "goal": pick(labtr[lab.id], locale).goal or "",
                "lesson_number": lesson_no.get(lab.lesson_id) if lab.lesson_id else None,
                "requires_device": lab.requires_device,
                "device": devices.get(lab.demo_device_run_id) if lab.demo_device_run_id else None,
                "min_fidelity": float(lab.min_fidelity) if lab.min_fidelity is not None else None,
            }
            for lab in labs
        ],
        "authors": [{"name": a.display_name, "role": a.role or ""} for a in authors],
    }


async def _lesson_context(
    session: AsyncSession, slug: str, lesson_slug: str, user: Any
) -> tuple[Discipline, list[Lesson], Lesson, ca.CourseState]:
    d = await _published(session, slug)
    lessons = await _lessons(session, d.id)
    current = next((x for x in lessons if x.slug == lesson_slug), None)
    if current is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    # доступ — одна функция для всех эндпоинтов (ТЗ бэкенда, 7.4)
    return d, lessons, current, await ca.course_state(session, d, user)


@router.get("/disciplines/{slug}/lessons/{lesson_slug}")
async def lesson(
    slug: str, lesson_slug: str, session: SessionDep, user: OptionalUser, locale: Locale = "ru"
) -> dict[str, Any]:
    """Занятие: доступ, соседние занятия и список шагов — при любом доступе; состояние шагов
    и последний шаг — вошедшему. Содержимое шага — отдельным запросом."""
    d, lessons, current, state = await _lesson_context(session, slug, lesson_slug, user)
    i = lessons.index(current)
    ltr = await _translations(session, LessonTranslation, "lesson_id", [x.id for x in lessons])
    module = await session.get(Module, current.module_id)
    mtr = pick(
        (await _translations(session, ModuleTranslation, "module_id", [current.module_id]))[
            current.module_id
        ],
        locale,
    )
    dtr = pick(
        (await _translations(session, DisciplineTranslation, "discipline_id", [d.id]))[d.id], locale
    )
    access = state.access(current.module_id)
    locked = access != "open"

    steps = await ls.steps_of(session, current.id)
    titles = await ls.step_titles(session, [s.id for s in steps])
    states = await learning.step_states(session, user.id, current.id) if user else {}
    row = await session.get(LessonProgress, (user.id, current.id)) if user else None

    quiz_id = await qs.visible_quiz_id(session, current.id)

    def neighbour(x: Lesson | None) -> dict[str, Any] | None:
        if x is None:
            return None
        return {"number": x.number, "slug": x.slug, "title": pick(ltr[x.id], locale).title}

    parts = (await _parts(session, [current]))[current.id]
    return {
        "id": str(current.id),
        "discipline": {"id": str(d.id), "slug": d.slug, "code": d.code, "title": dtr.title},
        "module": {"number": module.number if module else 0, "title": mtr.title},
        "lesson": {
            "number": current.number,
            "slug": current.slug,
            "title": pick(ltr[current.id], locale).title,
            "duration_min": current.duration_min,
            "is_preview": bool(module and module.is_preview),
            "colab_url": current.colab_url,
            "parts": parts,
        },
        "prev": neighbour(lessons[i - 1] if i > 0 else None),
        "next": neighbour(lessons[i + 1] if i + 1 < len(lessons) else None),
        "steps": [
            {
                "number": s.position,
                "kind": s.kind.value,
                "title": pick(titles[s.id], locale),
                "state": states.get(s.id) if not locked and states else None,
            }
            for s in steps
        ],
        "last_step": await learning.last_step_number(session, row),
        "status": row.status.value if row else "not_started",
        "access": access,
        "locked": locked,
        "unlock": state.unlock_info(current.module_id, locale)
        if access == "module_locked"
        else None,
        "enrolled": state.enrolled,
        # тест занятия бывает только контрольным (БД 1.5)
        "quiz_id": str(quiz_id) if quiz_id else None,
        "quiz_is_control": bool(quiz_id),
    }


def _require_open(access: ca.Access) -> None:
    if access == "login_required":
        raise AppError(401, "UNAUTHORIZED", "Sign in required")
    if access == "enrollment_required":
        raise AppError(403, "ENROLLMENT_REQUIRED", "Enroll in the course first")
    if access == "module_locked":
        raise AppError(403, "MODULE_LOCKED", "Module is locked")


async def _step_terms(
    session: AsyncSession, slugs: list[str], locale: str
) -> dict[str, dict[str, str]]:
    if not slugs:
        return {}
    ids = dict(
        (await session.execute(sa.select(Term.slug, Term.id).where(Term.slug.in_(slugs)))).all()
    )
    ttr = await _translations(session, TermTranslation, "term_id", list(ids.values()))
    return {
        s: {"term": pick(ttr[tid], locale).term, "definition": pick(ttr[tid], locale).definition}
        for s, tid in ids.items()
        if ttr[tid]
    }


def step_answer_out(q: qs.QuestionData, is_correct: bool, locale: str) -> dict[str, Any]:
    """После ответа — объяснение всегда; верный вариант — только после верного ответа."""
    revealed = qs.reveal_out(q, locale, True)
    if not is_correct:
        revealed["correct_option_id"] = None
        revealed["accepted"] = None
    return {"is_correct": is_correct, **revealed}


@router.get("/disciplines/{slug}/lessons/{lesson_slug}/steps/{number}")
async def lesson_step(
    slug: str,
    lesson_slug: str,
    number: int,
    session: SessionDep,
    user: OptionalUser,
    locale: Locale = "ru",
) -> dict[str, Any]:
    """Шаг занятия по номеру: теория — HTML, термины и схемы; вопрос — текст и варианты без
    верного, вошедшему — его последний ответ. Только при доступе `open`."""
    d, _, current, state = await _lesson_context(session, slug, lesson_slug, user)
    _require_open(state.access(current.module_id))
    step = await session.scalar(
        sa.select(LessonStep).where(
            LessonStep.lesson_id == current.id, LessonStep.position == number
        )
    )
    if step is None:
        raise AppError(404, "NOT_FOUND", "Step not found")
    total = await session.scalar(
        sa.select(sa.func.count()).where(LessonStep.lesson_id == current.id)
    )
    title = pick((await ls.step_titles(session, [step.id]))[step.id], locale)
    out: dict[str, Any] = {
        "id": str(step.id),
        "number": step.position,
        "total": total,
        "kind": step.kind.value,
        "title": title,
    }
    if step.kind == StepKind.theory:
        built = await ls.step_html(session, step.id, locale)
        html, used = built if built else ("", locale)
        blocks = await ls.load_blocks(session, step.id, used)
        found = build_lesson([ls.row_to_block(b) for b in blocks])
        circuit_ids = [b.circuit_id for b in blocks if b.circuit_id]
        circuits = (
            {
                str(c.id): {"title": c.title, "definition": c.definition}
                for c in await session.scalars(
                    sa.select(Circuit).where(Circuit.id.in_(circuit_ids))
                )
            }
            if circuit_ids
            else {}
        )
        out.update(
            html=html,
            fallback_locale=used if used != locale else None,
            terms=await _step_terms(session, found.terms, locale),
            circuits=circuits,
        )
        return out
    q = (await qs.load_step_questions(session, [step.id])).get(step.id)
    if q is None:
        out.update(question=None)
        return out
    answer = None
    solved = False
    if user is not None:
        last = await learning.last_answer(session, user.id, step.id)
        if last is not None:
            answer = {
                "option_id": str(last.option_id) if last.option_id else None,
                "text": last.text_answer,
                **step_answer_out(q, last.is_correct, locale),
            }
        progress = await session.get(StepProgressModel, (user.id, step.id))
        solved = bool(progress and progress.solved_at)
    out.update(
        question={
            "id": str(q.id),
            "kind": q.kind,
            "prompt": qs._pick(q.prompts, locale),
            "options": [{"id": str(oid), "text": qs._pick(t, locale)} for oid, _, t in q.options],
        },
        fallback_locale="ru" if locale not in q.prompts and "ru" in q.prompts else None,
        answer=answer,
        solved=solved,
        # отвечать может только записанный (гость в модуле для ознакомления — только смотрит)
        can_answer=state.can_take_quizzes(current.module_id) == "open",
    )
    return out


async def _term_lessons(
    session: AsyncSession, term_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[dict[str, Any]]]:
    out: dict[uuid.UUID, list[dict[str, Any]]] = defaultdict(list)
    if not term_ids:
        return out
    rows = await session.execute(
        sa.select(LessonTerm.term_id, Lesson.number, Lesson.slug, Discipline.slug)
        .join(Lesson, Lesson.id == LessonTerm.lesson_id)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .where(
            LessonTerm.term_id.in_(term_ids),
            Lesson.status == PublishStatus.published,
            Discipline.status == PublishStatus.published,
        )
        .order_by(Lesson.number)
    )
    for term_id, number, lslug, dslug in rows:
        out[term_id].append({"number": number, "slug": lslug, "discipline": dslug})
    return out


def _term_out(
    t: Term, tr: dict[str, Any], lessons: list[dict[str, Any]], locale: str
) -> dict[str, Any]:
    mine = pick(tr, locale)
    return {
        "slug": t.slug,
        "term": mine.term,
        "definition": mine.definition,
        "en": tr["en"].term if "en" in tr and locale != "en" else None,
        "lessons": lessons,
    }


@router.get("/terms")
async def terms(session: SessionDep, locale: Locale = "ru", q: str = "") -> list[dict[str, Any]]:
    rows = list(await session.scalars(sa.select(Term)))
    tr = await _translations(session, TermTranslation, "term_id", [t.id for t in rows])
    lessons = await _term_lessons(session, [t.id for t in rows])
    out = [_term_out(t, tr[t.id], lessons[t.id], locale) for t in rows if tr[t.id]]
    needle = q.strip().lower()
    if needle:
        out = [x for x in out if needle in x["term"].lower() or needle in x["definition"].lower()]
    return sorted(out, key=lambda x: x["term"].lower())


@router.get("/terms/{slug}")
async def term(slug: str, session: SessionDep, locale: Locale = "ru") -> dict[str, Any]:
    t = await session.scalar(sa.select(Term).where(Term.slug == slug))
    if t is None:
        raise AppError(404, "NOT_FOUND", "Term not found")
    tr = (await _translations(session, TermTranslation, "term_id", [t.id]))[t.id]
    return _term_out(t, tr, (await _term_lessons(session, [t.id]))[t.id], locale)


@router.get("/library")
async def library(session: SessionDep, discipline: str = "") -> list[dict[str, Any]]:
    stmt = (
        sa.select(LibraryItem, Discipline.slug)
        .outerjoin(Discipline, Discipline.id == LibraryItem.discipline_id)
        .order_by(LibraryItem.position)
    )
    if discipline:
        stmt = stmt.where(Discipline.slug == discipline)
    return [
        {
            "id": str(item.id),
            "kind": item.kind.value,
            "authors": item.authors,
            "title": item.title,
            "source": item.source,
            "year": item.year,
            "url": item.url,
            "doi": item.doi,
            "file_url": f"/api/v1/files/{item.file_id}" if item.file_id else None,
            "discipline": dslug,
        }
        for item, dslug in (await session.execute(stmt)).all()
    ]


@router.get("/devices")
async def devices(session: SessionDep) -> list[dict[str, Any]]:
    """Устройства SpinQ и их состояние; «где используется» — курсы с лабораторными на устройстве."""
    rows = list(await session.scalars(sa.select(Device).order_by(Device.qubits, Device.name)))
    used = (
        await session.execute(
            sa.select(DeviceRun.device_id, Discipline.code)
            .join(Lab, Lab.demo_device_run_id == DeviceRun.id)
            .join(Discipline, Discipline.id == Lab.discipline_id)
            .where(
                Lab.status == PublishStatus.published, Discipline.status == PublishStatus.published
            )
            .distinct()
        )
    ).all()
    used_in: dict[uuid.UUID, list[str]] = defaultdict(list)
    for device_id, code in used:
        used_in[device_id].append(code)
    return [
        {
            "id": str(d.id),
            "name": d.name,
            "model": d.model,
            "qubits": d.qubits,
            "technology": d.technology,
            "status": d.status.value,
            "specs": d.specs,
            "used_in": sorted(used_in[d.id]),
        }
        for d in rows
    ]


@router.get("/search")
async def search(
    session: SessionDep, user: CurrentUser, q: str = "", locale: Locale = "ru"
) -> dict[str, Any]:
    """Поиск по опубликованным занятиям (полнотекстовый, 'simple') и глоссарию."""
    needle = q.strip()
    if len(needle) < 2:
        return {"lessons": [], "terms": []}
    query = sa.func.plainto_tsquery("simple", needle)
    rows = (
        await session.execute(
            sa.select(Lesson, Discipline.slug, LessonContent.locale)
            .join(LessonContent, LessonContent.lesson_id == Lesson.id)
            .join(Discipline, Discipline.id == Lesson.discipline_id)
            .where(
                LessonContent.search_text.op("@@")(query),
                Lesson.status == PublishStatus.published,
                Lesson.deleted_at.is_(None),
                Discipline.status == PublishStatus.published,
            )
            .order_by(sa.func.ts_rank(LessonContent.search_text, query).desc())
            .limit(40)
        )
    ).all()
    seen: set[uuid.UUID] = set()
    lessons = []
    ltr = await _translations(session, LessonTranslation, "lesson_id", [x.id for x, _, _ in rows])
    for lesson, dslug, _ in rows:
        if lesson.id in seen:
            continue
        seen.add(lesson.id)
        lessons.append(
            {
                "discipline": dslug,
                "number": lesson.number,
                "slug": lesson.slug,
                "title": pick(ltr[lesson.id], locale).title,
            }
        )
    found = [{"slug": x["slug"], "term": x["term"]} for x in await terms(session, locale, needle)]
    return {"lessons": lessons[:20], "terms": found[:20]}
