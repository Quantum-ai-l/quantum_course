"""Блоки занятия и собранное занятие (ТЗ бэкенда, 7.1).

replace_blocks — PUT /admin/lessons/{id}/blocks: проверка, замена набора блоков одного языка,
пересборка lesson_contents и lesson_terms, запись в журнал — в одной транзакции.
"""

import uuid
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.content.build import BlockError, BlockIn, build_lesson, validate_blocks
from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import File, Lesson, LessonBlock, LessonContent, LessonTerm, Term
from app.models.circuits import Circuit
from app.models.common import BlockType, CalloutKind
from app.services import audit

LOCALES = ("kk", "ru", "en")


def row_to_block(b: LessonBlock) -> BlockIn:
    return BlockIn(
        type=b.type.value,
        text=b.text,
        heading_level=b.heading_level,
        anchor=b.anchor,
        list_ordered=b.list_ordered,
        callout_kind=b.callout_kind.value if b.callout_kind else None,
        tex=b.tex,
        code_qiskit=b.code_qiskit,
        code_pennylane=b.code_pennylane,
        # рисунок отдаёт GET /files/{id}; во фронтенде /api/v1 проксируется на бэкенд
        image_url=f"/api/v1/files/{b.file_id}" if b.file_id else None,
        file_id=str(b.file_id) if b.file_id else None,
        alt=b.alt,
        caption=b.caption,
        circuit_id=str(b.circuit_id) if b.circuit_id else None,
    )


async def load_blocks(
    session: AsyncSession, lesson_id: uuid.UUID, locale: str
) -> list[LessonBlock]:
    rows = await session.scalars(
        sa.select(LessonBlock)
        .where(LessonBlock.lesson_id == lesson_id, LessonBlock.locale == locale)
        .order_by(LessonBlock.position)
    )
    return list(rows)


async def rebuild(session: AsyncSession, lesson_id: uuid.UUID, locale: str) -> None:
    """Пересобрать занятие на одном языке; нет блоков — собранной версии на этом языке нет."""
    rows = await load_blocks(session, lesson_id, locale)
    if not rows:
        await session.execute(
            sa.delete(LessonContent).where(
                LessonContent.lesson_id == lesson_id, LessonContent.locale == locale
            )
        )
    else:
        built = build_lesson([row_to_block(b) for b in rows])
        values: dict[str, Any] = {
            "lesson_id": lesson_id,
            "locale": locale,
            "html": built.html,
            "toc": built.toc,
            # 'simple' — без стемминга: словарей для казахского в PostgreSQL нет,
            # а поиск один на все языки
            "search_text": sa.func.to_tsvector("simple", built.text),
            "built_at": sa.func.now(),
        }
        stmt = insert(LessonContent).values(**values)
        await session.execute(
            stmt.on_conflict_do_update(
                index_elements=["lesson_id", "locale"],
                set_={k: stmt.excluded[k] for k in ("html", "toc", "search_text", "built_at")},
            )
        )
    await _sync_terms(session, lesson_id)


async def _sync_terms(session: AsyncSession, lesson_id: uuid.UUID) -> None:
    """lesson_terms — объединение терминов из блоков всех языков занятия."""
    rows = await session.scalars(sa.select(LessonBlock).where(LessonBlock.lesson_id == lesson_id))
    slugs: set[str] = set()
    for b in rows:
        built = build_lesson([row_to_block(b)])
        slugs.update(built.terms)
    ids = (
        set((await session.scalars(sa.select(Term.id).where(Term.slug.in_(slugs)))).all())
        if slugs
        else set()
    )
    current = set(
        (
            await session.scalars(
                sa.select(LessonTerm.term_id).where(LessonTerm.lesson_id == lesson_id)
            )
        ).all()
    )
    if current - ids:
        await session.execute(
            sa.delete(LessonTerm).where(
                LessonTerm.lesson_id == lesson_id, LessonTerm.term_id.in_(current - ids)
            )
        )
    for term_id in ids - current:
        session.add(LessonTerm(lesson_id=lesson_id, term_id=term_id))


def _errors_payload(errors: list[BlockError]) -> list[dict[str, Any]]:
    return [
        {"field": f"blocks.{e.index}", "code": e.code, "message": e.detail or ""} for e in errors
    ]


async def replace_blocks(
    session: AsyncSession,
    lesson: Lesson,
    locale: str,
    blocks: list[BlockIn],
    actor_id: uuid.UUID,
    ip: str | None,
) -> None:
    if locale not in LOCALES:
        raise AppError(422, "VALIDATION_ERROR", "Unknown locale")
    known = set((await session.scalars(sa.select(Term.slug))).all())
    errors = validate_blocks(blocks, known)
    # схема в блоке должна существовать
    circuit_ids: dict[int, uuid.UUID] = {}
    for i, b in enumerate(blocks):
        if b.type == "circuit" and b.circuit_id:
            try:
                circuit_ids[i] = uuid.UUID(b.circuit_id)
            except ValueError:
                errors.append(BlockError(i, "required"))
    if circuit_ids:
        found = set(
            (
                await session.scalars(
                    sa.select(Circuit.id).where(Circuit.id.in_(circuit_ids.values()))
                )
            ).all()
        )
        errors += [BlockError(i, "required") for i, cid in circuit_ids.items() if cid not in found]
    # рисунок: файл должен быть загружен и быть изображением
    file_ids: dict[int, uuid.UUID] = {}
    for i, b in enumerate(blocks):
        if b.type == "figure" and b.file_id:
            try:
                file_ids[i] = uuid.UUID(b.file_id)
            except ValueError:
                errors.append(BlockError(i, "required"))
    if file_ids:
        images = set(
            (
                await session.scalars(
                    sa.select(File.id).where(
                        File.id.in_(file_ids.values()), File.mime_type.like("image/%")
                    )
                )
            ).all()
        )
        errors += [BlockError(i, "required") for i, fid in file_ids.items() if fid not in images]
    if errors:
        raise AppError(
            422,
            "LESSON_BLOCKS_INVALID",
            "Lesson blocks are invalid",
            errors=_errors_payload(errors),
        )

    await session.execute(
        sa.delete(LessonBlock).where(
            LessonBlock.lesson_id == lesson.id, LessonBlock.locale == locale
        )
    )
    await session.flush()
    from app.content.build import slugify

    for pos, b in enumerate(blocks, start=1):
        session.add(
            LessonBlock(
                id=uuid7(),
                lesson_id=lesson.id,
                locale=locale,
                position=pos,
                type=BlockType(b.type),
                text=b.text if b.type in ("heading", "paragraph", "list", "callout") else None,
                heading_level=(b.heading_level or 2) if b.type == "heading" else None,
                anchor=(b.anchor or slugify(b.text or "")) if b.type == "heading" else None,
                list_ordered=bool(b.list_ordered) if b.type == "list" else None,
                callout_kind=CalloutKind(b.callout_kind or "note") if b.type == "callout" else None,
                tex=b.tex if b.type == "formula" else None,
                code_qiskit=(b.code_qiskit or None) if b.type == "code" else None,
                code_pennylane=(b.code_pennylane or None) if b.type == "code" else None,
                circuit_id=circuit_ids.get(pos - 1),
                file_id=file_ids.get(pos - 1),
                alt=(b.alt or "").strip() or None if b.type == "figure" else None,
                caption=(b.caption or "").strip() or None if b.type == "figure" else None,
                updated_by=actor_id,
            )
        )
    await session.flush()
    await rebuild(session, lesson.id, locale)
    await audit.record(
        session,
        "edit_lesson",
        actor_id,
        "lesson",
        lesson.id,
        {"locale": locale, "blocks": len(blocks)},
        ip,
    )
