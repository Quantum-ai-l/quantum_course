"""Симуляция квантовых схем (ТЗ бэкенда, 6.3)."""

import uuid

from fastapi import APIRouter, Request, Response

from app.api.deps import CurrentUser, OptionalUser, client_ip
from app.db.session import SessionDep
from app.schemas.simulations import JobCreated, SimulationOut, SimulationRequest
from app.services import simulations

router = APIRouter(prefix="/simulations", tags=["simulations"])


@router.post(
    "",
    response_model=SimulationOut | JobCreated,
    responses={200: {"model": SimulationOut}, 202: {"model": JobCreated}},
)
async def create_simulation(
    body: SimulationRequest,
    request: Request,
    response: Response,
    session: SessionDep,
    user: OptionalUser,
    sync: bool = False,
) -> SimulationOut | JobCreated:
    """sync=true — результат в ответе (до 5 кубитов); иначе 202 и опрос GET /simulations/{id}.

    Гость считает только синхронно и без сохранения.
    """
    result, job_id = await simulations.submit(session, user, client_ip(request), body, sync)
    if result is not None:
        return result
    assert job_id is not None
    response.status_code = 202
    return JobCreated(job_id=job_id)


@router.get("/{job_id}")
async def get_simulation(
    job_id: uuid.UUID, session: SessionDep, user: CurrentUser
) -> SimulationOut:
    return simulations.to_out(await simulations.get_own_job(session, user, job_id))
