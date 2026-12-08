"""Шаги занятия, их блоки и собранные шаги (ТЗ бэкенда, 7.1; БД 1.5, 4.3).

- replace_steps — PUT /admin/lessons/{id}/steps: порядок, вид и названия шагов;
- replace_blocks — PUT /admin/steps/{id}/blocks: блоки шага теории на одном языке,
  пересборка шага (lesson_step_contents), поиска занятия (lesson_contents) и lesson_terms;
- step_html — собранный шаг для пользователя; кеша нет (после миграции) — собирается сразу.
Всё в одной транзакции с записью в журнал.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.content.build import BlockError, BlockIn, build_lesson, slugify, validate_blocks
from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import (
    File,
    Lesson,
    LessonBlock,
    LessonContent,
    LessonStep,
    LessonStepContent,
    LessonStepTranslation,
    LessonTerm,
    QuizQuestion,
    QuizQuestionTranslation,
    Term,
)
from app.models.circuits import Circuit
from app.models.common import BlockType, CalloutKind, StepKind
from app.services import audit, learning

LOCALES = ("kk", "ru", "en")
MAX_STEPS = 100


def row_to_block(b: LessonBlock) -> BlockIn:
    return BlockIn(
        type=b.type.value,
        text=b.text,
        heading_level=b.heading_level,
        anchor=b.anchor,
        list_ordered=b.list_ordered,
        callout_kind=b.callout_kind.value if b.callout_kind else None,
        tex=b.tex,
        code_python=b.code_python,
        code_qiskit=b.code_qiskit,
        code_pennylane=b.code_pennylane,
        # рисунок отдаёт GET /files/{id}; во фронтенде /api/v1 проксируется на бэкенд
        image_url=f"/api/v1/files/{b.file_id}" if b.file_id else None,
        file_id=str(b.file_id) if b.file_id else None,
        alt=b.alt,
        caption=b.caption,
        circuit_id=str(b.circuit_id) if b.circuit_id else None,
    )


# ---------- чтение ----------


async def steps_of(session: AsyncSession, lesson_id: uuid.UUID) -> list[LessonStep]:
    return list(
        await session.scalars(
            sa.select(LessonStep)
            .where(LessonStep.lesson_id == lesson_id)
            .order_by(LessonStep.position)
        )
    )


async def step_titles(
    session: AsyncSession, step_ids: list[uuid.UUID]
) -> dict[uuid.UUID, dict[str, str]]:
    out: dict[uuid.UUID, dict[str, str]] = defaultdict(dict)
    if step_ids:
        for t in await session.scalars(
            sa.select(LessonStepTranslation).where(LessonStepTranslation.step_id.in_(step_ids))
        ):
            out[t.step_id][t.locale] = t.title
    return out


async def load_blocks(session: AsyncSession, step_id: uuid.UUID, locale: str) -> list[LessonBlock]:
    rows = await session.scalars(
        sa.select(LessonBlock)
        .where(LessonBlock.step_id == step_id, LessonBlock.locale == locale)
        .order_by(LessonBlock.position)
    )
    return list(rows)


async def filled_locales(
    session: AsyncSession, step_ids: list[uuid.UUID]
) -> dict[uuid.UUID, set[str]]:
    """На каких языках у шага есть блоки — для отметки «нет перевода»."""
    out: dict[uuid.UUID, set[str]] = defaultdict(set)
    if step_ids:
        rows = await session.execute(
            sa.select(LessonBlock.step_id, LessonBlock.locale)
            .where(LessonBlock.step_id.in_(step_ids))
            .distinct()
        )
        for sid, loc in rows:
            out[sid].add(loc)
    return out


# ---------- сборка ----------


async def rebuild_step(session: AsyncSession, step_id: uuid.UUID, locale: str) -> str | None:
    """Пересобрать шаг на одном языке; нет блоков — собранной версии на этом языке нет."""
    rows = await load_blocks(session, step_id, locale)
    if not rows:
        await session.execute(
            sa.delete(LessonStepContent).where(
                LessonStepContent.step_id == step_id, LessonStepContent.locale == locale
            )
        )
        return None
    html = build_lesson([row_to_block(b) for b in rows]).html
    stmt = insert(LessonStepContent).values(
        step_id=step_id, locale=locale, html=html, built_at=sa.func.now()
    )
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=["step_id", "locale"],
            set_={"html": stmt.excluded.html, "built_at": stmt.excluded.built_at},
        )
    )
    return html


async def step_html(
    session: AsyncSession, step_id: uuid.UUID, locale: str
) -> tuple[str, str] | None:
    """Собранный шаг на языке или на русском: (html, язык). Кеша нет — собрать."""
    cached = {
        c.locale: c.html
        for c in await session.scalars(
            sa.select(LessonStepContent).where(LessonStepContent.step_id == step_id)
        )
    }
    for loc in dict.fromkeys((locale, "ru")):
        if loc in cached:
            return cached[loc], loc
        html = await rebuild_step(session, step_id, loc)
        if html is not None:
            return html, loc
    return None


async def rebuild_search(session: AsyncSession, lesson_id: uuid.UUID) -> None:
    """lesson_contents — текст всех шагов занятия на каждом языке, для поиска по курсу."""
    steps = await steps_of(session, lesson_id)
    ids = [s.id for s in steps]
    titles = await step_titles(session, ids)
    texts: dict[str, list[str]] = defaultdict(list)
    for sid in ids:
        for loc, title in titles[sid].items():
            texts[loc].append(title)
    if ids:
        blocks = await session.scalars(
            sa.select(LessonBlock)
            .where(LessonBlock.step_id.in_(ids))
            .order_by(LessonBlock.step_id, LessonBlock.position)
        )
        for b in blocks:
            texts[b.locale].append(build_lesson([row_to_block(b)]).text)
        prompts = await session.execute(
            sa.select(QuizQuestionTranslation.locale, QuizQuestionTranslation.prompt)
            .join(QuizQuestion, QuizQuestion.id == QuizQuestionTranslation.question_id)
            .where(QuizQuestion.step_id.in_(ids))
        )
        for loc, prompt in prompts:
            texts[loc].append(prompt)
    for loc in LOCALES:
        text = " ".join(t for t in texts.get(loc, []) if t)
        if not text.strip():
            await session.execute(
                sa.delete(LessonContent).where(
                    LessonContent.lesson_id == lesson_id, LessonContent.locale == loc
                )
            )
            continue
        # 'simple' — без стемминга: словарей для казахского в PostgreSQL нет,
        # а поиск один на все языки
        stmt = insert(LessonContent).values(
            lesson_id=lesson_id,
            locale=loc,
            search_text=sa.func.to_tsvector("simple", text),
            built_at=sa.func.now(),
        )
        await session.execute(
            stmt.on_conflict_do_update(
                index_elements=["lesson_id", "locale"],
                set_={"search_text": stmt.excluded.search_text, "built_at": stmt.excluded.built_at},
            )
        )


async def sync_terms(session: AsyncSession, lesson_id: uuid.UUID) -> None:
    """lesson_terms — объединение терминов из блоков всех шагов и языков занятия."""
    rows = await session.scalars(sa.select(LessonBlock).where(LessonBlock.lesson_id == lesson_id))
    slugs: set[str] = set()
    for b in rows:
        slugs.update(build_lesson([row_to_block(b)]).terms)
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


# ---------- шаги ----------


@dataclass
class StepIn:
    id: uuid.UUID | None
    kind: str
    titles: dict[str, str] = field(default_factory=dict)


async def replace_steps(
    session: AsyncSession,
    lesson: Lesson,
    steps: list[StepIn],
    actor_id: uuid.UUID,
    ip: str | None,
) -> list[LessonStep]:
    """Структура шагов целиком: с id — обновить, без id — создать, отсутствующие — удалить
    вместе с блоками, вопросом и ответами. Вид существующего шага не меняется."""
    existing = {s.id: s for s in await steps_of(session, lesson.id)}
    errors: list[dict[str, Any]] = []
    if len(steps) > MAX_STEPS:
        errors.append({"field": "steps", "code": "tooMany"})
    seen: set[uuid.UUID] = set()
    for i, s in enumerate(steps):
        if s.kind not in ("theory", "question"):
            errors.append({"field": f"steps.{i}.kind", "code": "invalid"})
        if s.id is not None:
            old = existing.get(s.id)
            if old is None or s.id in seen:
                errors.append({"field": f"steps.{i}.id", "code": "unknownStep"})
            elif old.kind.value != s.kind:
                errors.append({"field": f"steps.{i}.kind", "code": "kindChanged"})
            seen.add(s.id)
        # название шага теории обязательно на русском; у вопроса — по желанию («Вопрос»)
        if s.kind == "theory" and not s.titles.get("ru", "").strip():
            errors.append({"field": f"steps.{i}.title", "code": "required"})
    if errors:
        raise AppError(422, "LESSON_STEPS_INVALID", "Lesson steps are invalid", errors=errors)

    removed = [sid for sid in existing if sid not in seen]
    if removed:
        await session.execute(sa.delete(LessonStep).where(LessonStep.id.in_(removed)))
        for sid in removed:
            existing.pop(sid)

    # уникальность позиции отложена до конца транзакции — просто переставляем
    out: list[LessonStep] = []
    for pos, s in enumerate(steps, start=1):
        if s.id is not None:
            row = existing[s.id]
            row.position = pos
        else:
            row = LessonStep(id=uuid7(), lesson_id=lesson.id, position=pos, kind=StepKind(s.kind))
            session.add(row)
        out.append(row)
    await session.flush()

    current = await step_titles(session, [r.id for r in out])
    for row, s in zip(out, steps, strict=True):
        for loc in LOCALES:
            title = " ".join(s.titles.get(loc, "").split())
            old_title = current[row.id].get(loc)
            if title and old_title is None:
                session.add(LessonStepTranslation(step_id=row.id, locale=loc, title=title))
            elif title and old_title != title:
                t = await session.get(LessonStepTranslation, (row.id, loc))
                assert t is not None
                t.title = title
            elif not title and old_title is not None:
                await session.execute(
                    sa.delete(LessonStepTranslation).where(
                        LessonStepTranslation.step_id == row.id,
                        LessonStepTranslation.locale == loc,
                    )
                )
    await session.flush()
    if removed:
        await sync_terms(session, lesson.id)
    if removed or any(s.id is None for s in steps):
        # появились или исчезли шаги — «пройдено» должно соответствовать новому составу
        await learning.recheck_completed(session, lesson.id)
    await rebuild_search(session, lesson.id)
    await audit.record(
        session, "edit_lesson", actor_id, "lesson", lesson.id, {"steps": len(steps)}, ip
    )
    return out


async def get_step(session: AsyncSession, step_id: uuid.UUID) -> LessonStep:
    step = await session.get(LessonStep, step_id)
    if step is None:
        raise AppError(404, "NOT_FOUND", "Step not found")
    return step


def require_kind(step: LessonStep, kind: StepKind) -> None:
    if step.kind != kind:
        raise AppError(409, "STEP_KIND_MISMATCH", f"Step is not a {kind.value} step")


# ---------- блоки шага ----------


def _errors_payload(errors: list[BlockError]) -> list[dict[str, Any]]:
    return [
        {"field": f"blocks.{e.index}", "code": e.code, "message": e.detail or ""} for e in errors
    ]


async def replace_blocks(
    session: AsyncSession,
    step: LessonStep,
    locale: str,
    blocks: list[BlockIn],
    actor_id: uuid.UUID,
    ip: str | None,
) -> None:
    if locale not in LOCALES:
        raise AppError(422, "VALIDATION_ERROR", "Unknown locale")
    require_kind(step, StepKind.theory)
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
    # якоря заголовков уникальны в пределах занятия и языка, а не только шага
    anchors = {
        a
        for a in (
            await session.scalars(
                sa.select(LessonBlock.anchor).where(
                    LessonBlock.lesson_id == step.lesson_id,
                    LessonBlock.locale == locale,
                    LessonBlock.step_id != step.id,
                    LessonBlock.anchor.is_not(None),
                )
            )
        ).all()
    }
    for i, b in enumerate(blocks):
        if b.type == "heading" and (b.anchor or slugify(b.text or "")) in anchors:
            errors.append(BlockError(i, "duplicateAnchor", b.anchor or slugify(b.text or "")))
    if errors:
        raise AppError(
            422,
            "LESSON_BLOCKS_INVALID",
            "Lesson blocks are invalid",
            errors=_errors_payload(errors),
        )

    await session.execute(
        sa.delete(LessonBlock).where(LessonBlock.step_id == step.id, LessonBlock.locale == locale)
    )
    await session.flush()
    for pos, b in enumerate(blocks, start=1):
        session.add(
            LessonBlock(
                id=uuid7(),
                lesson_id=step.lesson_id,
                step_id=step.id,
                locale=locale,
                position=pos,
                type=BlockType(b.type),
                text=(
                    b.text
                    if b.type in ("heading", "paragraph", "list", "callout", "table")
                    else None
                ),
                heading_level=(b.heading_level or 2) if b.type == "heading" else None,
                anchor=(b.anchor or slugify(b.text or "")) if b.type == "heading" else None,
                list_ordered=bool(b.list_ordered) if b.type == "list" else None,
                callout_kind=CalloutKind(b.callout_kind or "note") if b.type == "callout" else None,
                tex=b.tex if b.type == "formula" else None,
                code_python=(b.code_python or None) if b.type == "code" else None,
                code_qiskit=(b.code_qiskit or None) if b.type == "code" else None,
                code_pennylane=(b.code_pennylane or None) if b.type == "code" else None,
                circuit_id=circuit_ids.get(pos - 1),
                file_id=file_ids.get(pos - 1),
                alt=(b.alt or "").strip() or None if b.type == "figure" else None,
                caption=(
                    (b.caption or "").strip() or None if b.type in ("figure", "table") else None
                ),
                updated_by=actor_id,
            )
        )
    await session.flush()
    await rebuild_step(session, step.id, locale)
    await rebuild_search(session, step.lesson_id)
    await sync_terms(session, step.lesson_id)
    await audit.record(
        session,
        "edit_lesson",
        actor_id,
        "lesson",
        step.lesson_id,
        {"step": step.position, "locale": locale, "blocks": len(blocks)},
        ip,
    )


async def publish_problems(session: AsyncSession, lesson_id: uuid.UUID) -> list[dict[str, str]]:
    """Что мешает опубликовать занятие: нет шагов, шаг теории без русских блоков,
    шаг-вопрос без вопроса на русском (ТЗ бэкенда, 7.1)."""
    steps = await steps_of(session, lesson_id)
    if not steps:
        return [{"field": "steps", "code": "noSteps"}]
    filled = await filled_locales(session, [s.id for s in steps])
    prompts = set(
        (
            await session.scalars(
                sa.select(QuizQuestion.step_id)
                .join(
                    QuizQuestionTranslation,
                    QuizQuestionTranslation.question_id == QuizQuestion.id,
                )
                .where(
                    QuizQuestion.step_id.in_([s.id for s in steps]),
                    QuizQuestionTranslation.locale == "ru",
                )
            )
        ).all()
    )
    out = []
    for s in steps:
        if s.kind == StepKind.theory and "ru" not in filled[s.id]:
            out.append({"field": f"steps.{s.position}", "code": "stepEmpty"})
        if s.kind == StepKind.question and s.id not in prompts:
            out.append({"field": f"steps.{s.position}", "code": "stepNoQuestion"})
    return out
