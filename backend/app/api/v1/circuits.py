"""Сохранённые схемы, экспорт и импорт (ТЗ бэкенда, 6.4)."""

import uuid
from typing import Literal

from fastapi import APIRouter, Response
from fastapi.responses import PlainTextResponse

from app.api.deps import CurrentUser, OptionalUser
from app.db.session import SessionDep
from app.quantum.export import export_circuit
from app.quantum.schema import CircuitDefinition
from app.schemas.circuits import CircuitImport, CircuitIn, CircuitListItem, CircuitOut
from app.services import circuits

router = APIRouter(prefix="/circuits", tags=["circuits"])


@router.get("")
async def list_circuits(session: SessionDep, user: CurrentUser) -> list[CircuitListItem]:
    return await circuits.list_own(session, user)


@router.post("", status_code=201)
async def create_circuit(body: CircuitIn, session: SessionDep, user: CurrentUser) -> CircuitOut:
    return circuits.to_out(await circuits.create(session, user, body.title, body.definition), True)


# объявлен до /{circuit_id}: так путь «import» не примется за id
@router.post("/import", status_code=201)
async def import_circuit(body: CircuitImport, session: SessionDep, user: CurrentUser) -> CircuitOut:
    return circuits.to_out(await circuits.import_qasm(session, user, body.title, body.qasm), True)


@router.get("/{circuit_id}")
async def get_circuit(circuit_id: uuid.UUID, session: SessionDep, user: OptionalUser) -> CircuitOut:
    circuit, editable = await circuits.get_readable(session, user, circuit_id)
    return circuits.to_out(circuit, editable)


@router.put("/{circuit_id}")
async def update_circuit(
    circuit_id: uuid.UUID, body: CircuitIn, session: SessionDep, user: CurrentUser
) -> CircuitOut:
    circuit = await circuits.update(session, user, circuit_id, body.title, body.definition)
    return circuits.to_out(circuit, True)


@router.delete("/{circuit_id}", status_code=204)
async def delete_circuit(circuit_id: uuid.UUID, session: SessionDep, user: CurrentUser) -> Response:
    await circuits.delete(session, user, circuit_id)
    return Response(status_code=204)


@router.get("/{circuit_id}/export", response_class=PlainTextResponse)
async def export(
    circuit_id: uuid.UUID,
    session: SessionDep,
    user: OptionalUser,
    format: Literal["qiskit", "pennylane", "qasm3"] = "qiskit",
) -> PlainTextResponse:
    circuit, _ = await circuits.get_readable(session, user, circuit_id)
    defn = CircuitDefinition.model_validate(circuit.definition)
    return PlainTextResponse(export_circuit(defn, format))
