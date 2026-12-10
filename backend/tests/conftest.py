import os
import uuid
from collections.abc import AsyncIterator

import pytest

# Значения по умолчанию для запуска вне Docker; в контейнере берутся из .env.
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://quantum:ci@localhost:5432/quantum")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("S3_ENDPOINT", "http://localhost:8333")
os.environ.setdefault("S3_ACCESS_KEY", "k")
os.environ.setdefault("S3_SECRET_KEY", "s")
# свой цикл событий у каждого теста — без пула соединений
os.environ["DB_NULLPOOL"] = "1"

import httpx  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession, create_async_engine  # noqa: E402

from app.api.deps import _load_user  # noqa: E402
from app.db.session import get_session  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.models.common import UserRole  # noqa: E402
from app.services import storage  # noqa: E402

API = "/api/v1"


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


class Client:
    def __init__(self, http: httpx.AsyncClient, session: AsyncSession, state: dict[str, User]):
        self.http, self.session, self.state = http, session, state
        self.objects: dict[str, bytes] = {}  # поддельное хранилище файлов

    async def user(self, role: UserRole = UserRole.student) -> User:
        u = User(
            id=uuid.uuid4(),
            email=f"u{uuid.uuid4().hex[:8]}@test.kz",
            full_name="Тест",
            role=role,
        )
        self.session.add(u)
        await self.session.flush()
        return u

    def act_as(self, user: User) -> None:
        self.state["user"] = user


@pytest.fixture
async def client(db: AsyncConnection, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[Client]:
    session = AsyncSession(
        bind=db, join_transaction_mode="create_savepoint", expire_on_commit=False
    )
    state: dict[str, User] = {}
    objects: dict[str, bytes] = {}

    async def put(bucket: str, key: str, data: bytes, mime: str) -> None:
        objects[key] = data

    async def get(bucket: str, key: str) -> bytes:
        return objects[key]

    async def delete(bucket: str, key: str) -> None:
        objects.pop(key, None)

    monkeypatch.setattr(storage, "put_object", put)
    monkeypatch.setattr(storage, "delete_object", delete)
    monkeypatch.setattr(storage, "get_object", get)

    async def _session() -> AsyncIterator[AsyncSession]:
        yield session
        await session.flush()

    async def _user() -> User | None:
        return state.get("user")

    app.dependency_overrides[get_session] = _session
    app.dependency_overrides[_load_user] = _user
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        c = Client(http, session, state)
        c.objects = objects
        c.act_as(await c.user(UserRole.admin))
        yield c
    app.dependency_overrides.clear()
    await session.close()
