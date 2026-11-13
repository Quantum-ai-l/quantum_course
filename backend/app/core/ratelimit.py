"""Лимиты запросов в Redis (фиксированное окно)."""

from redis.asyncio import from_url

from app.core.config import get_settings


async def hits(key: str) -> int:
    client = from_url(get_settings().redis_url)
    try:
        value = await client.get(key)
        return int(value) if value else 0
    finally:
        await client.aclose()


async def hit(key: str, window_sec: int) -> int:
    """Увеличивает счётчик; окно отсчитывается от первого попадания."""
    client = from_url(get_settings().redis_url)
    try:
        async with client.pipeline(transaction=True) as pipe:
            pipe.incr(key)
            pipe.expire(key, window_sec, nx=True)
            count, _ = await pipe.execute()
        return int(count)
    finally:
        await client.aclose()


async def reset(key: str) -> None:
    client = from_url(get_settings().redis_url)
    try:
        await client.delete(key)
    finally:
        await client.aclose()
