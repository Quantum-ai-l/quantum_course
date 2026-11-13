import os
from collections.abc import AsyncIterator, Callable
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

# В тестах у каждого теста свой цикл событий — пул соединений между ними не переносится.
_pool = {"poolclass": NullPool} if os.environ.get("DB_NULLPOOL") == "1" else {}
engine = create_async_engine(get_settings().database_url, pool_pre_ping=True, **_pool)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)

_AFTER_COMMIT = "after_commit"


def after_commit(session: AsyncSession, fn: Callable[[], None]) -> None:
    """Выполнить fn только после успешной фиксации транзакции (письма, задачи очереди)."""
    session.info.setdefault(_AFTER_COMMIT, []).append(fn)


async def get_session() -> AsyncIterator[AsyncSession]:
    """Одна транзакция на запрос; фиксируется до отправки ответа (scope="function")."""
    async with SessionLocal() as session:
        async with session.begin():
            yield session
        for fn in session.info.pop(_AFTER_COMMIT, []):
            fn()


SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]
