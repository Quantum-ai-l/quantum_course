"""Редактор занятия (ТЗ бэкенда, 7.1 и 8; БД 1.5): шаги, блоки шага по языкам, вопрос шага,
пересборка, предпросмотр. Администратор и преподаватель (свои курсы, не на проверке).
"""

import uuid
from typing import Any, Literal

import sqlalchemy as sa
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.api.deps import StaffUser, client_ip
from app.api.v1.catalog import Locale
from app.content.build import BlockIn, build_lesson
from app.core.errors import AppError
from app.db.session import SessionDep
from app.models import (
    Discipline,
    Lesson,
    LessonStep,
    LessonTranslation,
    Module,
    ModuleTranslation,
    User,
)
from app.models.circuits import Circuit
from app.models.common import StepKind
from app.services import audit
from app.services import lessons as ls
from app.services import permissions as perm
from app.services import quizzes as qs
from app.services.lessons import load_blocks, replace_blocks, row_to_block

router = APIRouter(prefix="/admin", tags=["admin"])


class BlockPayload(BaseModel):
    """Блок в API — те же поля, что у редактора на фронте."""

    type: Literal[
        "heading", "paragraph", "list", "callout", "formula", "code", "figure", "circuit", "table"
    ]
    text: str | None = Field(default=None, max_length=20_000)
    level: Literal[2, 3] | None = None
    anchor: str | None = Field(default=None, max_length=80)
    ordered: bool | None = None
    kind: Literal["goals", "analogy", "note", "try", "remember"] | None = None
    tex: str | None = Field(default=None, max_length=5_000)
    python: str | None = Field(default=None, max_length=20_000)
    qiskit: str | None = Field(default=None, max_length=20_000)
    pennylane: str | None = Field(default=None, max_length=20_000)
    alt: str | None = None
    caption: str | None = None
    circuit_id: str | None = None
    file_id: str | None = None

    def to_block(self) -> BlockIn:
        return BlockIn(
            type=self.type,
            text=self.text,
            heading_level=self.level,
            anchor=self.anchor or None,
            list_ordered=self.ordered,
            callout_kind=self.kind,
            tex=self.tex,
            code_python=self.python,
            code_qiskit=self.qiskit,
            code_pennylane=self.pennylane,
            alt=self.alt,
            caption=self.caption,
            circuit_id=self.circuit_id,
            file_id=self.file_id,
            image_url=f"/api/v1/files/{self.file_id}" if self.file_id else None,
        )


class BlocksIn(BaseModel):
    blocks: list[BlockPayload] = Field(max_length=500)


def block_out(b: BlockIn) -> dict[str, Any]:
    return {
        "type": b.type,
        "text": b.text,
        "level": b.heading_level,
        "anchor": b.anchor,
        "ordered": b.list_ordered,
        "kind": b.callout_kind,
        "tex": b.tex,
        "python": b.code_python,
        "qiskit": b.code_qiskit,
        "pennylane": b.code_pennylane,
        "alt": b.alt,
        "caption": b.caption,
        "circuit_id": b.circuit_id,
        "file_id": b.file_id,
    }


async def _lesson(
    session: SessionDep, lesson_id: uuid.UUID, user: User, action: perm.Action = "course.edit"
) -> Lesson:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    await perm.authorize_course(session, user, action, lesson.discipline_id)
    return lesson


async def _step(
    session: SessionDep, step_id: uuid.UUID, user: User, action: perm.Action = "course.edit"
) -> LessonStep:
    step = await ls.get_step(session, step_id)
    await _lesson(session, step.lesson_id, user, action)
    return step


async def _course_info(session: SessionDep, lesson: Lesson) -> dict[str, Any]:
    """Курс и его модули — для хлебных крошек и подписи модуля в редакторе занятия."""
    d = await session.get(Discipline, lesson.discipline_id)
    modules = await session.execute(
        sa.select(Module.id, Module.number, ModuleTranslation.title)
        .outerjoin(
            ModuleTranslation,
            sa.and_(ModuleTranslation.module_id == Module.id, ModuleTranslation.locale == "ru"),
        )
        .where(Module.discipline_id == lesson.discipline_id)
        .order_by(Module.number)
    )
    return {
        "id": str(lesson.discipline_id),
        "code": d.code if d else "",
        "slug": d.slug if d else "",
        "modules": [{"id": str(mid), "number": n, "title": t or ""} for mid, n, t in modules],
    }


@router.get("/lessons/lookup")
async def lookup(
    discipline: str, slug: str, session: SessionDep, user: StaffUser
) -> dict[str, str]:
    """id занятия по slug курса и занятия — для адресов редактора вида qc101--02-qubit."""
    lesson = await session.scalar(
        sa.select(Lesson)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .where(Discipline.slug == discipline, Lesson.slug == slug)
    )
    if lesson is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    await perm.authorize_course(session, user, "course.read", lesson.discipline_id)
    return {"id": str(lesson.id)}


Lang = Literal["kk", "ru", "en"]
LANGS: tuple[Lang, ...] = ("kk", "ru", "en")


async def _steps_out(session: SessionDep, lesson_id: uuid.UUID) -> list[dict[str, Any]]:
    steps = await ls.steps_of(session, lesson_id)
    ids = [x.id for x in steps]
    titles = await ls.step_titles(session, ids)
    filled = await ls.filled_locales(session, ids)
    questions = await qs.load_step_questions(session, ids)
    out = []
    for x in steps:
        if x.kind == StepKind.question:
            q = questions.get(x.id)
            langs = [loc for loc in LANGS if q and q.prompts.get(loc)]
        else:
            langs = [loc for loc in LANGS if loc in filled[x.id]]
        out.append(
            {
                "id": str(x.id),
                "number": x.position,
                "kind": x.kind.value,
                "titles": {loc: titles[x.id].get(loc, "") for loc in LANGS},
                # на каких языках у шага есть содержимое — для отметки «нет перевода»
                "filled": langs,
            }
        )
    return out


@router.get("/lessons/{lesson_id}/steps")
async def get_steps(lesson_id: uuid.UUID, session: SessionDep, user: StaffUser) -> dict[str, Any]:
    """Занятие для редактора: настройки, шаги, схемы-шаблоны для блока «Схема»."""
    lesson = await _lesson(session, lesson_id, user, "course.read")
    titles = {
        t.locale: t.title
        for t in await session.scalars(
            sa.select(LessonTranslation).where(LessonTranslation.lesson_id == lesson.id)
        )
    }
    circuits = await session.scalars(
        sa.select(Circuit).where(Circuit.is_template).order_by(Circuit.title)
    )
    return {
        "lesson": {
            "id": str(lesson.id),
            "number": lesson.number,
            "slug": lesson.slug,
            "titles": titles,
            "duration_min": lesson.duration_min,
            "colab_url": lesson.colab_url,
            "status": lesson.status.value,
            "module_id": str(lesson.module_id),
        },
        "discipline": await _course_info(session, lesson),
        "steps": await _steps_out(session, lesson.id),
        "circuits": [
            {"id": str(c.id), "title": c.title, "definition": c.definition} for c in circuits
        ],
    }


class StepPayload(BaseModel):
    id: uuid.UUID | None = None
    kind: Literal["theory", "question"]
    titles: dict[Lang, str] = Field(default_factory=dict)


class StepsIn(BaseModel):
    steps: list[StepPayload] = Field(max_length=ls.MAX_STEPS)


@router.put("/lessons/{lesson_id}/steps")
async def put_steps(
    lesson_id: uuid.UUID, body: StepsIn, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, Any]:
    """Структура шагов целиком: порядок, вид, названия. Удалённые шаги уходят вместе с блоками,
    вопросом и ответами пользователей; вид существующего шага не меняется (422)."""
    lesson = await _lesson(session, lesson_id, admin)
    await ls.replace_steps(
        session,
        lesson,
        [ls.StepIn(x.id, x.kind, {k: v for k, v in x.titles.items()}) for x in body.steps],
        admin.id,
        client_ip(request),
    )
    return {"steps": await _steps_out(session, lesson.id)}


@router.get("/steps/{step_id}/blocks")
async def get_blocks(
    step_id: uuid.UUID, session: SessionDep, user: StaffUser, locale: Locale = "ru"
) -> dict[str, Any]:
    step = await _step(session, step_id, user, "course.read")
    ls.require_kind(step, StepKind.theory)
    return {
        "step_id": str(step.id),
        "locale": locale,
        "blocks": [block_out(row_to_block(b)) for b in await load_blocks(session, step.id, locale)],
    }


@router.put("/steps/{step_id}/blocks")
async def put_blocks(
    step_id: uuid.UUID,
    body: BlocksIn,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
    locale: Locale = "ru",
) -> dict[str, Any]:
    """Заменить блоки шага на одном языке и пересобрать шаг (ошибки — 422 с номером блока)."""
    step = await _step(session, step_id, admin)
    blocks = [b.to_block() for b in body.blocks]
    await replace_blocks(session, step, locale, blocks, admin.id, client_ip(request))
    built = build_lesson(blocks)
    return {"html": built.html, "terms": built.terms}


class OptionPayload(BaseModel):
    id: uuid.UUID | None = None
    texts: dict[Lang, str]


class AcceptedPayload(BaseModel):
    text: str = Field(max_length=100)
    locale: Lang | None = None


class StepQuestionIn(BaseModel):
    """Вопрос шага: выбор варианта (single) или короткий ответ (text)."""

    kind: Literal["single", "text"] = "single"
    prompts: dict[Lang, str]
    explanations: dict[Lang, str]
    options: list[OptionPayload] = Field(default=[], max_length=6)
    correct: int = Field(default=0, ge=0)
    accepted: list[AcceptedPayload] = Field(default=[], max_length=20)


def _texts(value: dict[Lang, str]) -> dict[str, str]:
    return {loc: value.get(loc, "") for loc in LANGS}


@router.get("/steps/{step_id}/question")
async def get_step_question(
    step_id: uuid.UUID, session: SessionDep, user: StaffUser
) -> dict[str, Any]:
    step = await _step(session, step_id, user, "course.read")
    ls.require_kind(step, StepKind.question)
    q = (await qs.load_step_questions(session, [step.id])).get(step.id)
    return {"step_id": str(step.id), "question": qs.question_editor_out(q) if q else None}


@router.put("/steps/{step_id}/question")
async def put_step_question(
    step_id: uuid.UUID,
    body: StepQuestionIn,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
) -> dict[str, Any]:
    step = await _step(session, step_id, admin)
    ls.require_kind(step, StepKind.question)
    await qs.replace_step_question(
        session,
        step.id,
        qs.QuestionIn(
            id=None,
            prompts=_texts(body.prompts),
            explanations=_texts(body.explanations),
            options=[qs.OptionIn(o.id, _texts(o.texts)) for o in body.options]
            if body.kind == "single"
            else [],
            correct=body.correct,
            kind=body.kind,
            accepted=[(a.text, a.locale) for a in body.accepted] if body.kind == "text" else [],
        ),
    )
    await ls.rebuild_search(session, step.lesson_id)
    await audit.record(
        session,
        "edit_lesson",
        admin.id,
        "lesson",
        step.lesson_id,
        {"step": step.position, "question": True},
        client_ip(request),
    )
    q = (await qs.load_step_questions(session, [step.id])).get(step.id)
    return {"step_id": str(step.id), "question": qs.question_editor_out(q) if q else None}


@router.get("/lessons/{lesson_id}/preview")
async def preview(
    lesson_id: uuid.UUID,
    session: SessionDep,
    user: StaffUser,
    locale: Locale = "ru",
    step: int = 1,
) -> dict[str, Any]:
    """Шаг так, как его увидит пользователь (без кеша — из текущих блоков)."""
    lesson = await _lesson(session, lesson_id, user, "course.read")
    row = await session.scalar(
        sa.select(LessonStep).where(LessonStep.lesson_id == lesson.id, LessonStep.position == step)
    )
    if row is None:
        raise AppError(404, "NOT_FOUND", "Step not found")
    if row.kind == StepKind.question:
        q = (await qs.load_step_questions(session, [row.id])).get(row.id)
        return {
            "kind": "question",
            "question": {
                "kind": q.kind,
                "prompt": qs._pick(q.prompts, locale),
                "options": [{"id": str(o), "text": qs._pick(t, locale)} for o, _, t in q.options],
            }
            if q
            else None,
        }
    built = build_lesson([row_to_block(b) for b in await load_blocks(session, row.id, locale)])
    return {"kind": "theory", "html": built.html, "terms": built.terms}


class LessonPatch(BaseModel):
    """Переводы названия и настройки занятия (ТЗ бэкенда, 8: PATCH /admin/lessons/{id})."""

    titles: dict[Literal["kk", "ru", "en"], str] | None = None
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{1,80}$")
    duration_min: int | None = Field(default=None, ge=1, le=600)
    colab_url: str | None = Field(default=None, max_length=500)


@router.patch("/lessons/{lesson_id}")
async def patch_lesson(
    lesson_id: uuid.UUID, body: LessonPatch, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, Any]:
    lesson = await _lesson(session, lesson_id, admin)
    changed = body.model_dump(exclude_unset=True)
    if body.titles is not None:
        if not body.titles.get("ru", "").strip():
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "Russian title is required",
                errors=[{"field": "titles.ru", "code": "required"}],
            )
        for loc, title in body.titles.items():
            row = await session.get(LessonTranslation, (lesson.id, loc))
            if title.strip():
                if row is None:
                    session.add(
                        LessonTranslation(lesson_id=lesson.id, locale=loc, title=title.strip())
                    )
                else:
                    row.title = title.strip()
            elif row is not None:
                # пустое название = перевода нет
                await session.delete(row)
    if body.slug is not None and body.slug != lesson.slug:
        taken = await session.scalar(
            sa.select(Lesson.id).where(
                Lesson.discipline_id == lesson.discipline_id,
                Lesson.slug == body.slug,
                Lesson.id != lesson.id,
            )
        )
        if taken:
            raise AppError(409, "SLUG_TAKEN", "Slug is already used in this discipline")
        lesson.slug = body.slug
    if body.duration_min is not None:
        lesson.duration_min = body.duration_min
    if "colab_url" in changed:
        url = (body.colab_url or "").strip()
        if url and not url.startswith("https://"):
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "Colab link must be https",
                errors=[{"field": "colab_url", "code": "invalid"}],
            )
        lesson.colab_url = url or None
    await audit.record(
        session,
        "edit_lesson",
        admin.id,
        "lesson",
        lesson.id,
        {"fields": sorted(changed)},
        client_ip(request),
    )
    return {"ok": True}
