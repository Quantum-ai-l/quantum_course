import httpx
from fastapi import APIRouter, HTTPException
from redis.asyncio import from_url as redis_from_url
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import engine

router = APIRouter(tags=["service"])


@router.get("/health")
async def health() -> dict[str, str]:
    """Процесс жив."""
    return {"status": "ok"}


@router.get("/ready")
async def ready() -> dict[str, str]:
    """Доступны БД, Redis и S3-хранилище."""
    settings = get_settings()
    checks: dict[str, str] = {}

    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        checks["db"] = "ok"
    except Exception:
        checks["db"] = "fail"

    try:
        client = redis_from_url(settings.redis_url)
        await client.ping()
        await client.aclose()
        checks["redis"] = "ok"
    except Exception:
        checks["redis"] = "fail"

    try:
        async with httpx.AsyncClient(timeout=3) as http:
            r = await http.get(settings.s3_endpoint)
        # без подписи S3 отвечает 403 — главное, что хранилище живо
        checks["s3"] = "ok" if r.status_code < 500 else "fail"
    except Exception:
        checks["s3"] = "fail"

    if "fail" in checks.values():
        raise HTTPException(status_code=503, detail=checks)
    return checks
