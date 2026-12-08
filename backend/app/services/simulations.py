"""Симуляция схем: правила доступа, лимиты, запись заданий (ТЗ бэкенда, 6.3).

Сам расчёт — app/quantum/simulate.py; здесь решается, кому, как (синхронно или через очередь)
и с какими лимитами его запускать.
"""

import asyncio
import time
import uuid
from datetime import UTC, datetime
from typing import Any

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import ratelimit
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import after_commit
from app.models import Circuit, SimulationJob, User
from app.models.common import JobStatus
from app.quantum.schema import CircuitDefinition, SimError, validate_definition
from app.quantum.simulate import run
from app.schemas.simulations import SimulationOut, SimulationRequest

log = structlog.get_logger()

RATE_WINDOW_SEC = 60


def sim_app_error(exc: SimError) -> AppError:
    """SimError -> ответ API: ошибки схемы — 422, таймаут — 504."""
    status = 504 if exc.code == "SIM_TIMEOUT" else 422
    errors = None
    if exc.op_index is not None:
        errors = [{"field": f"ops.{exc.op_index}", "code": exc.code, "message": exc.message}]
    return AppError(status, exc.code, exc.message, errors=errors)


async def check_rate_limit(user: User | None, ip: str | None) -> None:
    settings = get_settings()
    if user is None:
        key, limit = f"sim:ip:{ip or 'unknown'}", settings.sim_rate_guest
    else:
        key, limit = f"sim:user:{user.id}", settings.sim_rate_user
    if await ratelimit.hit(key, RATE_WINDOW_SEC) > limit:
        raise AppError(
            429,
            "RATE_LIMITED",
            "Too many simulation requests",
            headers={"Retry-After": str(RATE_WINDOW_SEC)},
        )


def to_out(job: SimulationJob) -> SimulationOut:
    return SimulationOut(
        id=job.id,
        status=job.status.value,
        noise=job.noise_model,
        engine=job.engine,
        shots=job.shots,
        result=job.result,
        error=job.error,
        duration_ms=job.duration_ms,
        created_at=job.created_at,
    )


async def _definition(session: AsyncSession, user: User | None, body: SimulationRequest) -> Any:
    if (body.definition is None) == (body.circuit_id is None):
        raise AppError(422, "DEFINITION_REQUIRED", "Pass either definition or circuit_id")
    if body.definition is not None:
        return body.definition
    circuit = await session.get(Circuit, body.circuit_id)
    # чужая схема — 404, как несуществующая; гость сохранённых схем не имеет
    if user is None or circuit is None or circuit.owner_id != user.id:
        raise AppError(404, "NOT_FOUND", "Circuit not found")
    return circuit.definition


async def submit(
    session: AsyncSession,
    user: User | None,
    ip: str | None,
    body: SimulationRequest,
    sync: bool,
) -> tuple[SimulationOut | None, uuid.UUID | None]:
    """Возвращает (результат, None) для синхронного режима или (None, job_id) для очереди."""
    settings = get_settings()
    if user is None and not sync:
        raise AppError(401, "LOGIN_REQUIRED", "Sign in to run simulations in the queue")
    await check_rate_limit(user, ip)
    if not 1 <= body.shots <= settings.sim_max_shots:
        raise AppError(
            422,
            "SHOTS_LIMIT",
            f"shots must be 1..{settings.sim_max_shots}",
            errors=[{"field": "shots", "code": "SHOTS_LIMIT", "message": "shots out of range"}],
        )
    raw = await _definition(session, user, body)
    try:
        defn: CircuitDefinition = validate_definition(raw, body.noise)
    except SimError as exc:
        raise sim_app_error(exc) from exc

    if (sync or user is None) and defn.num_qubits > settings.sim_sync_max_qubits:
        if user is None:
            raise AppError(
                401,
                "LOGIN_REQUIRED",
                f"Guests can simulate up to {settings.sim_sync_max_qubits} qubits",
            )
        raise AppError(
            422,
            "SYNC_QUBITS_LIMIT",
            f"Synchronous mode is limited to {settings.sim_sync_max_qubits} qubits",
        )

    if sync:
        started = time.perf_counter()
        try:
            result = await asyncio.to_thread(run, defn, body.shots, body.noise)
        except SimError as exc:
            raise sim_app_error(exc) from exc
        duration = int((time.perf_counter() - started) * 1000)
        if user is None:
            return (
                SimulationOut(
                    id=None,
                    status="done",
                    noise=body.noise,
                    engine="qiskit_aer",
                    shots=body.shots,
                    result=result,
                    duration_ms=duration,
                ),
                None,
            )
        now = datetime.now(UTC)
        job = SimulationJob(
            id=uuid7(),
            user_id=user.id,
            circuit_id=body.circuit_id,
            definition=defn.model_dump(mode="json"),
            noise_model=body.noise,
            shots=body.shots,
            status=JobStatus.done,
            result=result,
            duration_ms=duration,
            started_at=now,
            finished_at=now,
        )
        session.add(job)
        await session.flush()
        return to_out(job), None

    assert user is not None
    job = SimulationJob(
        id=uuid7(),
        user_id=user.id,
        circuit_id=body.circuit_id,
        definition=defn.model_dump(mode="json"),
        noise_model=body.noise,
        shots=body.shots,
        status=JobStatus.queued,
    )
    session.add(job)
    await session.flush()
    job_id = job.id

    def enqueue() -> None:
        # импорт здесь: воркеру не нужен API, а API не должен падать без брокера при импорте
        from app.workers.simulation import run_job

        run_job.delay(str(job_id))

    after_commit(session, enqueue)
    return None, job_id


async def execute_job(session: AsyncSession, job_id: uuid.UUID) -> None:
    """Выполняет задание из очереди и записывает статус, результат и время (вызывает Celery)."""
    job = await session.get(SimulationJob, job_id)
    if job is None or job.status != JobStatus.queued:
        return
    job.status = JobStatus.running
    job.started_at = datetime.now(UTC)
    await session.commit()  # клиент при опросе видит running

    started = time.perf_counter()
    try:
        result = await asyncio.to_thread(run, job.definition, job.shots, job.noise_model)
        job.status, job.result = JobStatus.done, result
    except SimError as exc:
        job.status, job.error = JobStatus.failed, exc.code
    except Exception:
        log.exception("simulation_failed", job_id=str(job_id))
        job.status, job.error = JobStatus.failed, "SIM_INTERNAL_ERROR"
    job.duration_ms = int((time.perf_counter() - started) * 1000)
    job.finished_at = datetime.now(UTC)
    await session.commit()


async def get_own_job(session: AsyncSession, user: User, job_id: uuid.UUID) -> SimulationJob:
    job = await session.get(SimulationJob, job_id)
    if job is None or job.user_id != user.id:
        raise AppError(404, "NOT_FOUND", "Simulation not found")
    return job
