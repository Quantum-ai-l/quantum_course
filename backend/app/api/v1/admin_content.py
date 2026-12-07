"""Тест занятия, задания модуля, глоссарий и библиотека в админке (ТЗ бэкенда, 8).

Тесты и задания — администратор и преподаватель (свои курсы); глоссарий на чтение — оба,
остальное — только администратор. Все изменения пишутся в журнал действий.
"""

import uuid
from typing import Any, Literal

import sqlalchemy as sa
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import AdminUser, StaffUser, client_ip
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import SessionDep
from app.models import (
    Discipline,
    File,
    Lesson,
    LessonTerm,
    LibraryItem,
    Module,
    Quiz,
    QuizAttempt,
    QuizTranslation,
    Term,
    TermTranslation,
    User,
)
from app.models.common import LibraryKind
from app.services import audit
from app.services import permissions as perm
from app.services import quizzes as qs

router = APIRouter(prefix="/admin", tags=["admin"])

Lang = Literal["kk", "ru", "en"]
LANGS: tuple[Lang, ...] = ("kk", "ru", "en")


def _texts(value: dict[Lang, str] | None) -> dict[str, str]:
    return {loc: (value or {}).get(loc, "") for loc in LANGS}


# ---------- тест занятия и задания модуля ----------


class OptionPayload(BaseModel):
    id: uuid.UUID | None = None
    texts: dict[Lang, str]


class AcceptedPayload(BaseModel):
    text: str = Field(max_length=100)
    locale: Lang | None = None  # None — подходит на любом языке


class QuestionPayload(BaseModel):
    """Вопрос: выбор варианта (single) или короткий ответ (text). «Собери схему» — этап 2."""

    id: uuid.UUID | None = None
    kind: Literal["single", "text"] = "single"
    prompts: dict[Lang, str]
    explanations: dict[Lang, str]
    options: list[OptionPayload] = Field(default=[], max_length=6)
    correct: int = Field(default=0, ge=0)
    accepted: list[AcceptedPayload] = Field(default=[], max_length=20)


class QuizPayload(BaseModel):
    pass_ratio: float = Field(default=0.6, ge=0, le=1)
    is_control: bool = False
    questions: list[QuestionPayload] = Field(max_length=50)


def _questions_in(body: QuizPayload) -> list[qs.QuestionIn]:
    return [
        qs.QuestionIn(
            id=q.id,
            prompts=_texts(q.prompts),
            explanations=_texts(q.explanations),
            options=[qs.OptionIn(o.id, _texts(o.texts)) for o in q.options]
            if q.kind == "single"
            else [],
            correct=q.correct,
            kind=q.kind,
            accepted=[(a.text, a.locale) for a in q.accepted] if q.kind == "text" else [],
        )
        for q in body.questions
    ]


async def _lesson(
    session: SessionDep, lesson_id: uuid.UUID, user: User, action: perm.Action = "course.edit"
) -> Lesson:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    await perm.authorize_course(session, user, action, lesson.discipline_id)
    return lesson


async def _module(
    session: SessionDep, module_id: uuid.UUID, user: User, action: perm.Action = "course.edit"
) -> Module:
    module = await session.get(Module, module_id)
    if module is None:
        raise AppError(404, "NOT_FOUND", "Module not found")
    await perm.authorize_course(session, user, action, module.discipline_id)
    return module


@router.get("/lessons/{lesson_id}/quiz")
async def get_quiz(lesson_id: uuid.UUID, session: SessionDep, user: StaffUser) -> dict[str, Any]:
    lesson = await _lesson(session, lesson_id, user, "course.read")
    quiz = await session.scalar(sa.select(Quiz).where(Quiz.lesson_id == lesson.id))
    questions = await qs.load_questions(session, quiz.id) if quiz else []
    return qs.editor_out(quiz, questions)


@router.put("/lessons/{lesson_id}/quiz")
async def put_quiz(
    lesson_id: uuid.UUID,
    body: QuizPayload,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
) -> dict[str, Any]:
    """Контрольный тест занятия (БД 1.5: тест занятия бывает только контрольным, самопроверка —
    шаги-вопросы). Пустой список — вопросов нет (история попыток остаётся)."""
    lesson = await _lesson(session, lesson_id, admin)
    quiz = await session.scalar(sa.select(Quiz).where(Quiz.lesson_id == lesson.id))
    if quiz is None:
        if not body.questions:
            return qs.editor_out(None, [])
        quiz = Quiz(id=uuid7(), lesson_id=lesson.id, is_control=True)
        session.add(quiz)
        await session.flush()
    quiz.pass_ratio = round(body.pass_ratio, 2)  # type: ignore[assignment]
    quiz.is_control = True
    await qs.replace_questions(session, quiz, _questions_in(body))
    await audit.record(
        session,
        "edit_quiz",
        admin.id,
        "lesson",
        lesson.id,
        {"questions": len(body.questions)},
        client_ip(request),
    )
    return qs.editor_out(quiz, await qs.load_questions(session, quiz.id))


@router.delete("/lessons/{lesson_id}/quiz", status_code=204)
async def delete_quiz(
    lesson_id: uuid.UUID, request: Request, session: SessionDep, admin: StaffUser
) -> Response:
    """Удалить контрольный тест занятия; с попытками пользователей — 409."""
    lesson = await _lesson(session, lesson_id, admin)
    quiz = await session.scalar(sa.select(Quiz).where(Quiz.lesson_id == lesson.id))
    if quiz is None:
        raise AppError(404, "NOT_FOUND", "Lesson has no test")
    if await session.scalar(
        sa.select(QuizAttempt.id).where(QuizAttempt.quiz_id == quiz.id).limit(1)
    ):
        raise AppError(409, "QUIZ_HAS_ATTEMPTS", "Test already has attempts")
    await session.delete(quiz)
    await audit.record(
        session,
        "edit_quiz",
        admin.id,
        "lesson",
        lesson.id,
        {"action": "delete"},
        client_ip(request),
    )
    return Response(status_code=204)


async def _task_titles(session: SessionDep, quiz_id: uuid.UUID) -> dict[str, str]:
    return {
        t.locale: t.title
        for t in await session.scalars(
            sa.select(QuizTranslation).where(QuizTranslation.quiz_id == quiz_id)
        )
    }


async def _set_task_titles(session: SessionDep, quiz_id: uuid.UUID, titles: dict[str, str]) -> None:
    for loc in LANGS:
        row = await session.get(QuizTranslation, (quiz_id, loc))
        text = titles.get(loc, "").strip()
        if text and row is None:
            session.add(QuizTranslation(quiz_id=quiz_id, locale=loc, title=text))
        elif text and row is not None:
            row.title = text
        elif row is not None:
            await session.delete(row)


async def _task_out(session: SessionDep, quiz: Quiz) -> dict[str, Any]:
    """Задание для редактора: вопросы, название и модуль (для ссылки «К курсу»)."""
    out = qs.editor_out(
        quiz, await qs.load_questions(session, quiz.id), await _task_titles(session, quiz.id)
    )
    module = await session.get(Module, quiz.module_id)
    out["module"] = (
        {"id": str(module.id), "number": module.number, "discipline_id": str(module.discipline_id)}
        if module
        else None
    )
    return out


async def _module_task(
    session: SessionDep, quiz_id: uuid.UUID, user: User, action: perm.Action = "course.edit"
) -> Quiz:
    quiz = await session.get(Quiz, quiz_id)
    if quiz is None or quiz.module_id is None:
        raise AppError(404, "NOT_FOUND", "Task not found")
    await _module(session, quiz.module_id, user, action)
    return quiz


@router.get("/modules/{module_id}/tasks")
async def list_tasks(
    module_id: uuid.UUID, session: SessionDep, user: StaffUser
) -> list[dict[str, Any]]:
    """Контрольные задания модуля: название и число вопросов."""
    await _module(session, module_id, user, "course.read")
    out = []
    for quiz in await session.scalars(
        sa.select(Quiz).where(Quiz.module_id == module_id).order_by(Quiz.position)
    ):
        questions = await qs.load_questions(session, quiz.id)
        out.append(
            {
                "id": str(quiz.id),
                "position": quiz.position,
                "titles": _texts(await _task_titles(session, quiz.id)),  # type: ignore[arg-type]
                "questions": len(questions),
            }
        )
    return out


class TaskCreate(BaseModel):
    titles: dict[Lang, str]


@router.post("/modules/{module_id}/tasks", status_code=201)
async def create_task(
    module_id: uuid.UUID, body: TaskCreate, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, Any]:
    await _module(session, module_id, admin)
    if not body.titles.get("ru", "").strip():
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Russian title is required",
            errors=[{"field": "titles.ru", "code": "required"}],
        )
    last = await session.scalar(
        sa.select(sa.func.max(Quiz.position)).where(Quiz.module_id == module_id)
    )
    quiz = Quiz(id=uuid7(), module_id=module_id, position=(last or 0) + 1, is_control=True)
    session.add(quiz)
    await session.flush()
    await _set_task_titles(session, quiz.id, _texts(body.titles))
    await audit.record(
        session,
        "edit_quiz",
        admin.id,
        "module",
        module_id,
        {"action": "create_task"},
        client_ip(request),
    )
    return await _task_out(session, quiz)


@router.get("/quizzes/{quiz_id}")
async def get_task(quiz_id: uuid.UUID, session: SessionDep, user: StaffUser) -> dict[str, Any]:
    quiz = await _module_task(session, quiz_id, user, "course.read")
    return await _task_out(session, quiz)


class TaskPayload(QuizPayload):
    titles: dict[Lang, str]
    is_control: bool = True


@router.put("/quizzes/{quiz_id}")
async def put_task(
    quiz_id: uuid.UUID, body: TaskPayload, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, Any]:
    """Задание модуля: название на языках, порог и вопросы (задание модуля всегда контрольное)."""
    quiz = await _module_task(session, quiz_id, admin)
    if not body.titles.get("ru", "").strip():
        raise AppError(
            422,
            "QUIZ_INVALID",
            "Russian title is required",
            errors=[{"field": "titles.ru", "code": "required"}],
        )
    await _set_task_titles(session, quiz.id, _texts(body.titles))
    quiz.pass_ratio = round(body.pass_ratio, 2)  # type: ignore[assignment]
    await qs.replace_questions(session, quiz, _questions_in(body))
    await audit.record(
        session,
        "edit_quiz",
        admin.id,
        "module",
        quiz.module_id,
        {"task": str(quiz.id), "questions": len(body.questions)},
        client_ip(request),
    )
    return await _task_out(session, quiz)


@router.delete("/quizzes/{quiz_id}", status_code=204)
async def delete_task(
    quiz_id: uuid.UUID, request: Request, session: SessionDep, admin: StaffUser
) -> None:
    """Удалить задание без попыток; с попытками — 409 (история пользователей сохраняется)."""
    quiz = await _module_task(session, quiz_id, admin)
    if await session.scalar(
        sa.select(QuizAttempt.id).where(QuizAttempt.quiz_id == quiz.id).limit(1)
    ):
        raise AppError(409, "TASK_HAS_ATTEMPTS", "Task already has attempts")
    module_id = quiz.module_id
    await session.delete(quiz)
    await audit.record(
        session,
        "edit_quiz",
        admin.id,
        "module",
        module_id,
        {"action": "delete_task"},
        client_ip(request),
    )


# ---------- глоссарий ----------


class TermPayload(BaseModel):
    slug: str = Field(pattern=r"^[a-z0-9-]{1,80}$")
    terms: dict[Lang, str]
    definitions: dict[Lang, str]


async def _term_out(session: SessionDep, t: Term) -> dict[str, Any]:
    rows = list(
        await session.scalars(sa.select(TermTranslation).where(TermTranslation.term_id == t.id))
    )
    used = await session.scalar(
        sa.select(sa.func.count()).select_from(LessonTerm).where(LessonTerm.term_id == t.id)
    )
    return {
        "id": str(t.id),
        "slug": t.slug,
        "terms": {loc: next((r.term for r in rows if r.locale == loc), "") for loc in LANGS},
        "definitions": {
            loc: next((r.definition for r in rows if r.locale == loc), "") for loc in LANGS
        },
        "lessons": used or 0,
    }


def _check_term(body: TermPayload) -> None:
    errors = []
    if not body.terms.get("ru", "").strip():
        errors.append({"field": "terms.ru", "code": "required"})
    if not body.definitions.get("ru", "").strip():
        errors.append({"field": "definitions.ru", "code": "required"})
    for loc in LANGS:
        # перевод — пара «термин + определение»: одно без другого не сохраняется
        if bool(body.terms.get(loc, "").strip()) != bool(body.definitions.get(loc, "").strip()):
            errors.append({"field": f"definitions.{loc}", "code": "pairRequired"})
    if errors:
        raise AppError(422, "VALIDATION_ERROR", "Term is invalid", errors=errors)


async def _save_term_texts(session: SessionDep, t: Term, body: TermPayload) -> None:
    for loc in LANGS:
        row = await session.get(TermTranslation, (t.id, loc))
        term, definition = body.terms.get(loc, "").strip(), body.definitions.get(loc, "").strip()
        if term:
            if row is None:
                session.add(
                    TermTranslation(term_id=t.id, locale=loc, term=term, definition=definition)
                )
            else:
                row.term, row.definition = term, definition
        elif row is not None:
            await session.delete(row)


async def _slug_free(session: SessionDep, slug: str, own: uuid.UUID | None = None) -> None:
    other = await session.scalar(sa.select(Term.id).where(Term.slug == slug))
    if other and other != own:
        raise AppError(409, "SLUG_TAKEN", "Slug is already used")


@router.get("/terms")
async def list_terms(session: SessionDep, _: StaffUser) -> list[dict[str, Any]]:
    """Чтение глоссария доступно и преподавателю (панель «Термин» в редакторе блоков)."""
    terms = list(await session.scalars(sa.select(Term)))
    out = [await _term_out(session, t) for t in terms]
    return sorted(out, key=lambda x: (x["terms"]["ru"] or x["slug"]).lower())


@router.post("/terms", status_code=201)
async def create_term(
    body: TermPayload, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    _check_term(body)
    await _slug_free(session, body.slug)
    t = Term(id=uuid7(), slug=body.slug)
    session.add(t)
    await session.flush()
    await _save_term_texts(session, t, body)
    await session.flush()
    await audit.record(
        session, "create_term", admin.id, "term", t.id, {"slug": t.slug}, client_ip(request)
    )
    return await _term_out(session, t)


async def _get_term(session: SessionDep, term_id: uuid.UUID) -> Term:
    t = await session.get(Term, term_id)
    if t is None:
        raise AppError(404, "NOT_FOUND", "Term not found")
    return t


async def _in_use(session: SessionDep, term_id: uuid.UUID) -> bool:
    return bool(
        await session.scalar(
            sa.select(LessonTerm.lesson_id).where(LessonTerm.term_id == term_id).limit(1)
        )
    )


@router.patch("/terms/{term_id}")
async def update_term(
    term_id: uuid.UUID, body: TermPayload, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    _check_term(body)
    t = await _get_term(session, term_id)
    if body.slug != t.slug:
        # разметка [[термин:slug|…]] в занятиях ссылается на slug — используемый не меняется
        if await _in_use(session, t.id):
            raise AppError(409, "TERM_IN_USE", "Term is used in lessons")
        await _slug_free(session, body.slug, t.id)
        t.slug = body.slug
    await _save_term_texts(session, t, body)
    await session.flush()
    await audit.record(
        session, "edit_term", admin.id, "term", t.id, {"slug": t.slug}, client_ip(request)
    )
    return await _term_out(session, t)


@router.delete("/terms/{term_id}", status_code=204)
async def delete_term(
    term_id: uuid.UUID, request: Request, session: SessionDep, admin: AdminUser
) -> Response:
    t = await _get_term(session, term_id)
    if await _in_use(session, t.id):
        raise AppError(409, "TERM_IN_USE", "Term is used in lessons")
    await session.delete(t)
    await audit.record(
        session, "delete_term", admin.id, "term", t.id, {"slug": t.slug}, client_ip(request)
    )
    return Response(status_code=204)


# ---------- библиотека ----------


class LibraryPayload(BaseModel):
    kind: Literal["textbook", "article", "online", "appendix"]
    discipline_id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=500)
    authors: str | None = Field(default=None, max_length=500)
    source: str | None = Field(default=None, max_length=500)
    year: int | None = Field(default=None, ge=1500, le=2100)
    url: str | None = Field(default=None, max_length=1000)
    doi: str | None = Field(default=None, max_length=200)
    file_id: uuid.UUID | None = None


def _library_out(item: LibraryItem) -> dict[str, Any]:
    return {
        "id": str(item.id),
        "kind": item.kind.value,
        "discipline_id": str(item.discipline_id) if item.discipline_id else None,
        "position": item.position,
        "title": item.title,
        "authors": item.authors,
        "source": item.source,
        "year": item.year,
        "url": item.url,
        "doi": item.doi,
        "file_id": str(item.file_id) if item.file_id else None,
    }


async def _apply_library(session: SessionDep, item: LibraryItem, body: LibraryPayload) -> None:
    if not body.title.strip():
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Title is required",
            errors=[{"field": "title", "code": "required"}],
        )
    url = (body.url or "").strip()
    if url and not url.startswith(("https://", "http://")):
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Link must be http(s)",
            errors=[{"field": "url", "code": "invalid"}],
        )
    if body.discipline_id and await session.get(Discipline, body.discipline_id) is None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Unknown discipline",
            errors=[{"field": "discipline_id", "code": "invalid"}],
        )
    if body.file_id and await session.get(File, body.file_id) is None:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Unknown file",
            errors=[{"field": "file_id", "code": "invalid"}],
        )
    item.kind = LibraryKind(body.kind)
    item.discipline_id = body.discipline_id
    item.title = body.title.strip()
    item.authors = (body.authors or "").strip() or None
    item.source = (body.source or "").strip() or None
    item.year = body.year
    item.url = url or None
    item.doi = (body.doi or "").strip() or None
    item.file_id = body.file_id


@router.get("/library")
async def list_library(session: SessionDep, _: AdminUser) -> list[dict[str, Any]]:
    rows = await session.scalars(sa.select(LibraryItem).order_by(LibraryItem.position))
    return [_library_out(x) for x in rows]


@router.post("/library", status_code=201)
async def create_library(
    body: LibraryPayload, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    last = await session.scalar(sa.select(sa.func.max(LibraryItem.position)))
    item = LibraryItem(id=uuid7(), position=(last or 0) + 1, kind=LibraryKind.textbook, title="")
    await _apply_library(session, item, body)
    session.add(item)
    await session.flush()
    await audit.record(
        session, "create_library_item", admin.id, "library_item", item.id, {}, client_ip(request)
    )
    return _library_out(item)


async def _item(session: SessionDep, item_id: uuid.UUID) -> LibraryItem:
    item = await session.get(LibraryItem, item_id)
    if item is None:
        raise AppError(404, "NOT_FOUND", "Library item not found")
    return item


@router.patch("/library/{item_id}")
async def update_library(
    item_id: uuid.UUID,
    body: LibraryPayload,
    request: Request,
    session: SessionDep,
    admin: AdminUser,
) -> dict[str, Any]:
    item = await _item(session, item_id)
    await _apply_library(session, item, body)
    await session.flush()
    await audit.record(
        session, "edit_library_item", admin.id, "library_item", item.id, {}, client_ip(request)
    )
    return _library_out(item)


@router.delete("/library/{item_id}", status_code=204)
async def delete_library(
    item_id: uuid.UUID, request: Request, session: SessionDep, admin: AdminUser
) -> Response:
    item = await _item(session, item_id)
    await session.delete(item)
    await audit.record(
        session, "delete_library_item", admin.id, "library_item", item.id, {}, client_ip(request)
    )
    return Response(status_code=204)


@router.get("/stats/hard-questions")
async def hard_questions(
    session: SessionDep, _: AdminUser, limit: int = 20
) -> list[dict[str, Any]]:
    """Вопросы с наименьшей долей верных ответов (v_hard_questions)."""
    rows = (
        await session.execute(
            sa.text(
                "SELECT v.question_id, v.answers, v.correct, v.correct_ratio, t.prompt "
                "FROM v_hard_questions v "
                "LEFT JOIN quiz_question_translations t "
                "  ON t.question_id = v.question_id AND t.locale = 'ru' "
                "WHERE v.answers > 0 ORDER BY v.correct_ratio ASC, v.answers DESC LIMIT :n"
            ),
            {"n": max(1, min(limit, 100))},
        )
    ).mappings()
    return [
        {
            "question_id": str(r["question_id"]),
            "prompt": r["prompt"] or "",
            "answers": r["answers"],
            "correct": r["correct"],
            "correct_ratio": float(r["correct_ratio"] or 0),
        }
        for r in rows
    ]
