"""Редактор занятия (ТЗ бэкенда, 7.1 и 8): блоки по языкам, пересборка, предпросмотр.

Только для администратора.
"""

import uuid
from typing import Any, Literal

import sqlalchemy as sa
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.api.deps import AdminUser, client_ip
from app.api.v1.catalog import Locale
from app.content.build import BlockIn, build_lesson
from app.core.errors import AppError
from app.db.session import SessionDep
from app.models import Discipline, Lesson, LessonTranslation, Module, ModuleTranslation
from app.models.circuits import Circuit
from app.services import audit
from app.services.lessons import load_blocks, replace_blocks, row_to_block

router = APIRouter(prefix="/admin", tags=["admin"])


class BlockPayload(BaseModel):
    """Блок в API — те же поля, что у редактора на фронте."""

    type: Literal["heading", "paragraph", "list", "callout", "formula", "code", "figure", "circuit"]
    text: str | None = Field(default=None, max_length=20_000)
    level: Literal[2, 3] | None = None
    anchor: str | None = Field(default=None, max_length=80)
    ordered: bool | None = None
    kind: Literal["goals", "analogy", "note", "try", "remember"] | None = None
    tex: str | None = Field(default=None, max_length=5_000)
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
        "qiskit": b.code_qiskit,
        "pennylane": b.code_pennylane,
        "alt": b.alt,
        "caption": b.caption,
        "circuit_id": b.circuit_id,
        "file_id": b.file_id,
    }


async def _lesson(session: SessionDep, lesson_id: uuid.UUID) -> Lesson:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    return lesson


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
async def lookup(discipline: str, slug: str, session: SessionDep, _: AdminUser) -> dict[str, str]:
    """id занятия по slug курса и занятия — для адресов редактора вида qc101--02-qubit."""
    lesson_id = await session.scalar(
        sa.select(Lesson.id)
        .join(Discipline, Discipline.id == Lesson.discipline_id)
        .where(Discipline.slug == discipline, Lesson.slug == slug)
    )
    if lesson_id is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    return {"id": str(lesson_id)}


@router.get("/lessons/{lesson_id}/blocks")
async def get_blocks(
    lesson_id: uuid.UUID, session: SessionDep, _: AdminUser, locale: Locale = "ru"
) -> dict[str, Any]:
    lesson = await _lesson(session, lesson_id)
    titles = {
        t.locale: t.title
        for t in await session.scalars(
            sa.select(LessonTranslation).where(LessonTranslation.lesson_id == lesson.id)
        )
    }
    # на каких языках уже есть блоки — для отметки «нет перевода»
    filled = []
    for loc in ("kk", "ru", "en"):
        if await load_blocks(session, lesson.id, loc):
            filled.append(loc)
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
            "is_preview": lesson.is_preview,
            "status": lesson.status.value,
            "module_id": str(lesson.module_id),
        },
        "discipline": await _course_info(session, lesson),
        "locale": locale,
        "filled": filled,
        "blocks": [
            block_out(row_to_block(b)) for b in await load_blocks(session, lesson.id, locale)
        ],
        "circuits": [
            {"id": str(c.id), "title": c.title, "definition": c.definition} for c in circuits
        ],
    }


@router.put("/lessons/{lesson_id}/blocks")
async def put_blocks(
    lesson_id: uuid.UUID,
    body: BlocksIn,
    request: Request,
    session: SessionDep,
    admin: AdminUser,
    locale: Locale = "ru",
) -> dict[str, Any]:
    """Заменить набор блоков одного языка и пересобрать занятие (ошибки — 422 с номером блока)."""
    lesson = await _lesson(session, lesson_id)
    blocks = [b.to_block() for b in body.blocks]
    await replace_blocks(session, lesson, locale, blocks, admin.id, client_ip(request))
    built = build_lesson(blocks)
    return {"html": built.html, "toc": built.toc, "terms": built.terms}


@router.get("/lessons/{lesson_id}/preview")
async def preview(
    lesson_id: uuid.UUID, session: SessionDep, _: AdminUser, locale: Locale = "ru"
) -> dict[str, Any]:
    lesson = await _lesson(session, lesson_id)
    built = build_lesson([row_to_block(b) for b in await load_blocks(session, lesson.id, locale)])
    return {"html": built.html, "toc": built.toc, "terms": built.terms}


class LessonPatch(BaseModel):
    """Переводы названия и настройки занятия (ТЗ бэкенда, 8: PATCH /admin/lessons/{id})."""

    titles: dict[Literal["kk", "ru", "en"], str] | None = None
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{1,80}$")
    duration_min: int | None = Field(default=None, ge=1, le=600)
    colab_url: str | None = Field(default=None, max_length=500)
    is_preview: bool | None = None


@router.patch("/lessons/{lesson_id}")
async def patch_lesson(
    lesson_id: uuid.UUID, body: LessonPatch, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    lesson = await _lesson(session, lesson_id)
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
    if body.is_preview is not None:
        lesson.is_preview = body.is_preview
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
