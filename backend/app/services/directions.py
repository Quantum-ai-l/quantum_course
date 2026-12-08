"""Справочник направлений курсов в админке (ТЗ бэкенда, 8; БД 1.8)."""

import uuid
from typing import Any

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import Direction, DirectionTranslation, Discipline

LANGS = ("kk", "ru", "en")


def check_titles(titles: dict[str, str]) -> None:
    if not titles.get("ru", "").strip():
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Direction is invalid",
            errors=[{"field": "titles.ru", "code": "required"}],
        )


async def _slug_free(session: AsyncSession, slug: str, own: uuid.UUID | None = None) -> None:
    other = await session.scalar(sa.select(Direction.id).where(Direction.slug == slug))
    if other and other != own:
        raise AppError(409, "SLUG_TAKEN", "Slug is already used")


async def _save_titles(session: AsyncSession, d: Direction, titles: dict[str, str]) -> None:
    for loc in LANGS:
        row = await session.get(DirectionTranslation, (d.id, loc))
        title = titles.get(loc, "").strip()
        if title:
            if row is None:
                session.add(DirectionTranslation(direction_id=d.id, locale=loc, title=title))
            else:
                row.title = title
        elif row is not None:
            await session.delete(row)


async def _courses_count(session: AsyncSession, direction_id: uuid.UUID) -> int:
    # все курсы в любом статусе: RESTRICT в БД не пускает удаление и при «мягко удалённых»
    return (
        await session.scalar(
            sa.select(sa.func.count())
            .select_from(Discipline)
            .where(Discipline.direction_id == direction_id)
        )
    ) or 0


async def _out(session: AsyncSession, d: Direction) -> dict[str, Any]:
    rows = list(
        await session.scalars(
            sa.select(DirectionTranslation).where(DirectionTranslation.direction_id == d.id)
        )
    )
    return {
        "id": str(d.id),
        "slug": d.slug,
        "position": d.position,
        "titles": {loc: next((r.title for r in rows if r.locale == loc), "") for loc in LANGS},
        "courses_count": await _courses_count(session, d.id),
    }


async def get(session: AsyncSession, direction_id: uuid.UUID) -> Direction:
    d = await session.get(Direction, direction_id)
    if d is None:
        raise AppError(404, "NOT_FOUND", "Direction not found")
    return d


async def list_all(session: AsyncSession) -> list[dict[str, Any]]:
    rows = await session.scalars(sa.select(Direction).order_by(Direction.position, Direction.slug))
    return [await _out(session, d) for d in rows]


async def create(session: AsyncSession, slug: str, titles: dict[str, str]) -> dict[str, Any]:
    check_titles(titles)
    await _slug_free(session, slug)
    last = await session.scalar(sa.select(sa.func.max(Direction.position)))
    d = Direction(id=uuid7(), slug=slug, position=(last or 0) + 1)
    session.add(d)
    await session.flush()
    await _save_titles(session, d, titles)
    await session.flush()
    return await _out(session, d)


async def update(
    session: AsyncSession, d: Direction, slug: str, titles: dict[str, str]
) -> dict[str, Any]:
    check_titles(titles)
    if slug != d.slug:
        await _slug_free(session, slug, d.id)
        d.slug = slug
    await _save_titles(session, d, titles)
    await session.flush()
    return await _out(session, d)


async def delete(session: AsyncSession, d: Direction) -> None:
    if await _courses_count(session, d.id):
        raise AppError(409, "DIRECTION_IN_USE", "Direction has courses")
    await session.delete(d)
    await session.flush()


async def reorder(session: AsyncSession, ids: list[uuid.UUID]) -> list[dict[str, Any]]:
    existing = {d.id: d for d in await session.scalars(sa.select(Direction))}
    if len(ids) != len(set(ids)) or set(ids) != set(existing):
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Order must list every direction once",
            errors=[{"field": "ids", "code": "invalid"}],
        )
    for pos, did in enumerate(ids, start=1):
        existing[did].position = pos
    await session.flush()
    return await list_all(session)
