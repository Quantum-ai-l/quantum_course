"""Задача очереди `sim`: расчёт схемы (ТЗ бэкенда, 6.3)."""

import asyncio
import uuid

from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.services import simulations
from app.workers.celery_app import celery_app

settings = get_settings()


async def _execute(job_id: uuid.UUID) -> None:
    # свой движок на задачу: у каждого asyncio.run свой цикл событий, общий пул не переживёт
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with AsyncSession(engine, expire_on_commit=False) as session:
            await simulations.execute_job(session, job_id)
    finally:
        await engine.dispose()


@celery_app.task(
    name="app.workers.simulation.run_job",
    queue="sim",
    # расчёт сам обрывается по SIM_TIMEOUT_SEC; жёсткий предел — страховка от зависания Aer
    time_limit=settings.sim_timeout_sec + 20,
)
def run_job(job_id: str) -> None:
    asyncio.run(_execute(uuid.UUID(job_id)))
