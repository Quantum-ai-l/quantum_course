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
from app.models import Discipline, Lesson, LessonTranslation
from app.models.circuits import Circuit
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
    }


async def _lesson(session: SessionDep, lesson_id: uuid.UUID) -> Lesson:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    return lesson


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
        },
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
