"""Шаги и блоки шага: проверка, замена набора, сборка шага и поиска, термины, журнал (ТЗ 7.1)."""

import uuid

import pytest
import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession
from test_db_constraints import _lesson, _step, _user  # pytest кладёт tests/ в sys.path

from app.content.build import BlockIn
from app.core.errors import AppError
from app.models import (
    AuditLog,
    Lesson,
    LessonBlock,
    LessonContent,
    LessonStep,
    LessonStepContent,
    LessonTerm,
    Term,
)
from app.services.lessons import StepIn, replace_blocks, replace_steps


async def _term(session: AsyncSession, slug: str) -> uuid.UUID:
    term_id = uuid.uuid4()
    session.add(Term(id=term_id, slug=slug))
    await session.flush()
    return term_id


async def _lesson_and_step(db: AsyncConnection, session: AsyncSession) -> tuple[Lesson, LessonStep]:
    lesson = await session.get(Lesson, await _lesson(db))
    assert lesson is not None
    step = await session.get(LessonStep, await _step(db, lesson.id))
    assert step is not None
    return lesson, step


async def test_replace_blocks_builds_step_search_terms_and_audit(db: AsyncConnection) -> None:
    session = AsyncSession(bind=db, join_transaction_mode="create_savepoint")
    lesson, step = await _lesson_and_step(db, session)
    admin = await _user(db, "admin@test.kz")
    qubit = await _term(session, "test-qubit")

    blocks = [
        BlockIn("heading", heading_level=3, text="Введение"),
        BlockIn("paragraph", text="Элемент — [[термин:test-qubit|кубит]] и $|0\\rangle$."),
    ]
    await replace_blocks(session, step, "kk", blocks, admin, "127.0.0.1")

    content = await session.get(LessonStepContent, (step.id, "kk"))
    assert content is not None
    assert '<h3 id="введение">Введение</h3>' in content.html
    assert '<span class="term" data-term="test-qubit">кубит</span>' in content.html
    assert await session.get(LessonContent, (lesson.id, "kk")) is not None  # поиск по занятию
    links = (
        await session.scalars(
            sa.select(LessonTerm.term_id).where(LessonTerm.lesson_id == lesson.id)
        )
    ).all()
    assert list(links) == [qubit]
    audit = await session.scalar(sa.select(AuditLog).where(AuditLog.entity_id == lesson.id))
    assert audit is not None and audit.action == "edit_lesson" and audit.data["locale"] == "kk"

    # повторное сохранение заменяет набор целиком; пустой набор убирает собранную версию
    await replace_blocks(session, step, "kk", [], admin, None)
    count = await session.scalar(
        sa.select(sa.func.count())
        .select_from(LessonBlock)
        .where(LessonBlock.lesson_id == lesson.id)
    )
    assert count == 0
    assert await session.get(LessonStepContent, (step.id, "kk"), populate_existing=True) is None
    await session.close()


async def test_replace_blocks_rejects_invalid_with_block_numbers(db: AsyncConnection) -> None:
    session = AsyncSession(bind=db, join_transaction_mode="create_savepoint")
    _, step = await _lesson_and_step(db, session)
    admin = await _user(db, "admin2@test.kz")
    with pytest.raises(AppError) as err:
        await replace_blocks(
            session,
            step,
            "ru",
            [
                BlockIn("paragraph", text="ок"),
                BlockIn("paragraph", text="[[термин:missing|нет]]"),
                BlockIn("formula", tex=""),
            ],
            admin,
            None,
        )
    assert err.value.status == 422 and err.value.code == "LESSON_BLOCKS_INVALID"
    assert [(e["field"], e["code"]) for e in err.value.errors or []] == [
        ("blocks.1", "unknownTerm"),
        ("blocks.2", "required"),
    ]
    await session.close()


async def test_anchor_unique_across_steps(db: AsyncConnection) -> None:
    """Якорь заголовка уникален в занятии на языке, а не только в шаге."""
    session = AsyncSession(bind=db, join_transaction_mode="create_savepoint")
    lesson, step = await _lesson_and_step(db, session)
    admin = await _user(db, "admin4@test.kz")
    other = await session.get(LessonStep, await _step(db, lesson.id, pos=2))
    assert other is not None
    heading = [BlockIn("heading", heading_level=3, text="Итог")]
    await replace_blocks(session, step, "ru", heading, admin, None)
    with pytest.raises(AppError) as err:
        await replace_blocks(session, other, "ru", heading, admin, None)
    assert [e["code"] for e in err.value.errors or []] == ["duplicateAnchor"]
    await session.close()


async def test_replace_steps_reorders_keeps_ids_and_checks_kind(db: AsyncConnection) -> None:
    session = AsyncSession(bind=db, join_transaction_mode="create_savepoint")
    lesson = await session.get(Lesson, await _lesson(db))
    assert lesson is not None
    admin = await _user(db, "admin3@test.kz")
    a, b = await replace_steps(
        session,
        lesson,
        [StepIn(None, "theory", {"ru": "Теория"}), StepIn(None, "question")],
        admin,
        None,
    )
    await replace_blocks(session, a, "ru", [BlockIn("paragraph", text="текст")], admin, None)

    # переставить и добавить шаг: id сохраняются, блоки остаются у своего шага
    out = await replace_steps(
        session,
        lesson,
        [
            StepIn(b.id, "question"),
            StepIn(a.id, "theory", {"ru": "Теория", "kk": "Теория KK"}),
            StepIn(None, "theory", {"ru": "Итог"}),
        ],
        admin,
        None,
    )
    assert [(x.id, x.position) for x in out[:2]] == [(b.id, 1), (a.id, 2)]
    blocks = await session.scalar(
        sa.select(sa.func.count()).select_from(LessonBlock).where(LessonBlock.step_id == a.id)
    )
    assert blocks == 1

    # вид существующего шага менять нельзя; у теории нужно русское название
    with pytest.raises(AppError) as err:
        await replace_steps(
            session, lesson, [StepIn(a.id, "question"), StepIn(None, "theory")], admin, None
        )
    assert {e["code"] for e in err.value.errors or []} == {"kindChanged", "required"}

    # удалённый шаг уходит вместе с блоками
    await replace_steps(session, lesson, [StepIn(b.id, "question")], admin, None)
    left = await session.scalar(
        sa.select(sa.func.count())
        .select_from(LessonBlock)
        .where(LessonBlock.lesson_id == lesson.id)
    )
    assert left == 0
    await session.close()
