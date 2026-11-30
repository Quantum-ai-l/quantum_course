"""PUT блоков занятия: проверка, замена набора, сборка lesson_contents, термины, журнал (ТЗ 7.1)."""

import uuid

import pytest
import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession
from test_db_constraints import _lesson, _user  # pytest кладёт tests/ в sys.path

from app.content.build import BlockIn
from app.core.errors import AppError
from app.models import AuditLog, Lesson, LessonBlock, LessonContent, LessonTerm, Term
from app.services.lessons import replace_blocks


async def _term(session: AsyncSession, slug: str) -> uuid.UUID:
    term_id = uuid.uuid4()
    session.add(Term(id=term_id, slug=slug))
    await session.flush()
    return term_id


async def test_replace_blocks_builds_content_terms_and_audit(db: AsyncConnection) -> None:
    session = AsyncSession(bind=db, join_transaction_mode="create_savepoint")
    lesson = await session.get(Lesson, await _lesson(db))
    assert lesson is not None
    admin = await _user(db, "admin@test.kz")
    qubit = await _term(session, "test-qubit")

    blocks = [
        BlockIn("heading", heading_level=2, text="Введение"),
        BlockIn("paragraph", text="Элемент — [[термин:test-qubit|кубит]] и $|0\\rangle$."),
    ]
    await replace_blocks(session, lesson, "kk", blocks, admin, "127.0.0.1")

    content = await session.get(LessonContent, (lesson.id, "kk"))
    assert content is not None
    assert '<h2 id="введение">Введение</h2>' in content.html
    assert '<span class="term" data-term="test-qubit">кубит</span>' in content.html
    assert content.toc == [{"id": "введение", "text": "Введение", "level": 2}]
    links = (
        await session.scalars(
            sa.select(LessonTerm.term_id).where(LessonTerm.lesson_id == lesson.id)
        )
    ).all()
    assert list(links) == [qubit]
    audit = await session.scalar(sa.select(AuditLog).where(AuditLog.entity_id == lesson.id))
    assert audit is not None and audit.action == "edit_lesson" and audit.data["locale"] == "kk"

    # повторное сохранение заменяет набор целиком; пустой набор убирает собранную версию
    await replace_blocks(session, lesson, "kk", [], admin, None)
    count = await session.scalar(
        sa.select(sa.func.count())
        .select_from(LessonBlock)
        .where(LessonBlock.lesson_id == lesson.id)
    )
    assert count == 0
    assert await session.get(LessonContent, (lesson.id, "kk"), populate_existing=True) is None
    await session.close()


async def test_replace_blocks_rejects_invalid_with_block_numbers(db: AsyncConnection) -> None:
    session = AsyncSession(bind=db, join_transaction_mode="create_savepoint")
    lesson = await session.get(Lesson, await _lesson(db))
    assert lesson is not None
    admin = await _user(db, "admin2@test.kz")
    with pytest.raises(AppError) as err:
        await replace_blocks(
            session,
            lesson,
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
