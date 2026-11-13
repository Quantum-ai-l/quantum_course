import os
from collections.abc import AsyncIterator

import pytest

# Значения по умолчанию для запуска вне Docker; в контейнере берутся из .env.
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://quantum:ci@localhost:5432/quantum")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("S3_ENDPOINT", "http://localhost:8333")
os.environ.setdefault("S3_ACCESS_KEY", "k")
os.environ.setdefault("S3_SECRET_KEY", "s")
os.environ.setdefault("JWT_SECRET", "test")
# свой цикл событий у каждого теста — без пула соединений
os.environ["DB_NULLPOOL"] = "1"

from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine  # noqa: E402


@pytest.fixture
async def db() -> AsyncIterator[AsyncConnection]:
    """Соединение с настоящей БД (после миграций); всё откатывается после теста."""
    engine = create_async_engine(os.environ["DATABASE_URL"])
    try:
        conn = await engine.connect()
    except Exception as exc:  # БД недоступна — интеграционные тесты пропускаются
        await engine.dispose()
        pytest.skip(f"PostgreSQL недоступен: {exc}")
    trans = await conn.begin()
    try:
        yield conn
    finally:
        await trans.rollback()
        await conn.close()
        await engine.dispose()
