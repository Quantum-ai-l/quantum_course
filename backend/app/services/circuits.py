"""Сохранённые схемы: доступ, лимит, сохранение (ТЗ бэкенда, 6.4 «Сохранённые схемы»)."""

import uuid
from typing import Any

import sqlalchemy as sa
from qiskit import qasm3
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import Circuit, LessonBlock, User
from app.quantum.build import build_circuit
from app.quantum.qasm_import import QasmParseError, qasm_to_definition
from app.quantum.schema import CircuitDefinition, SimError, validate_definition
from app.schemas.circuits import CircuitListItem, CircuitOut
from app.services.simulations import sim_app_error

MAX_CIRCUITS = 200
MAX_QASM_BYTES = 100 * 1024
DEFAULT_IMPORT_TITLE = "OpenQASM import"


def _not_found() -> AppError:
    return AppError(404, "NOT_FOUND", "Circuit not found")


def _validate(raw: dict[str, Any]) -> CircuitDefinition:
    try:
        return validate_definition(raw)
    except SimError as exc:
        raise sim_app_error(exc) from exc


def to_out(circuit: Circuit, editable: bool) -> CircuitOut:
    return CircuitOut(
        id=circuit.id,
        title=circuit.title,
        num_qubits=circuit.num_qubits,
        definition=circuit.definition,
        updated_at=circuit.updated_at,
        editable=editable,
    )


def _gate_count(definition: dict[str, Any]) -> int:
    """Вентили без измерений (и без барьеров — это не вентиль)."""
    ops = definition.get("ops", [])
    return sum(1 for op in ops if op.get("gate") not in ("measure", "barrier"))


async def list_own(session: AsyncSession, user: User) -> list[CircuitListItem]:
    rows = await session.scalars(
        sa.select(Circuit)
        .where(Circuit.owner_id == user.id, Circuit.is_template.is_(False))
        .order_by(Circuit.updated_at.desc(), Circuit.id.desc())
    )
    return [
        CircuitListItem(
            id=c.id,
            title=c.title,
            num_qubits=c.num_qubits,
            gates=_gate_count(c.definition),
            updated_at=c.updated_at,
        )
        for c in rows
    ]


async def get_readable(
    session: AsyncSession, user: User | None, circuit_id: uuid.UUID
) -> tuple[Circuit, bool]:
    """Схема и признак editable. Недоступная схема — 404, как несуществующая."""
    circuit = await session.get(Circuit, circuit_id)
    if circuit is None:
        raise _not_found()
    if not circuit.is_template:
        if user is None or circuit.owner_id != user.id:
            raise _not_found()
        return circuit, True
    # шаблон виден только если на него ссылается блок занятия; эталоны лабораторных скрыты
    used = await session.scalar(sa.select(sa.exists().where(LessonBlock.circuit_id == circuit_id)))
    if not used:
        raise _not_found()
    return circuit, False


async def get_own(session: AsyncSession, user: User, circuit_id: uuid.UUID) -> Circuit:
    circuit = await session.get(Circuit, circuit_id)
    if circuit is None or circuit.is_template or circuit.owner_id != user.id:
        raise _not_found()
    return circuit


def _qasm(defn: CircuitDefinition) -> str:
    return str(qasm3.dumps(build_circuit(defn)))


async def create(
    session: AsyncSession, user: User, title: str, definition: dict[str, Any]
) -> Circuit:
    defn = _validate(definition)
    count = await session.scalar(
        sa.select(sa.func.count())
        .select_from(Circuit)
        .where(Circuit.owner_id == user.id, Circuit.is_template.is_(False))
    )
    if (count or 0) >= MAX_CIRCUITS:
        raise AppError(422, "CIRCUITS_LIMIT", f"At most {MAX_CIRCUITS} circuits")
    circuit = Circuit(
        id=uuid7(),
        owner_id=user.id,
        title=title,
        num_qubits=defn.num_qubits,
        definition=defn.model_dump(mode="json"),
        qasm=_qasm(defn),
    )
    session.add(circuit)
    await session.flush()
    await session.refresh(circuit)
    return circuit


async def update(
    session: AsyncSession, user: User, circuit_id: uuid.UUID, title: str, definition: dict[str, Any]
) -> Circuit:
    circuit = await get_own(session, user, circuit_id)
    defn = _validate(definition)
    circuit.title = title
    circuit.num_qubits = defn.num_qubits
    circuit.definition = defn.model_dump(mode="json")
    circuit.qasm = _qasm(defn)
    await session.flush()
    await session.refresh(circuit)
    return circuit


async def delete(session: AsyncSession, user: User, circuit_id: uuid.UUID) -> None:
    circuit = await get_own(session, user, circuit_id)
    # circuit_id запусков обнуляется внешним ключом (SET NULL)
    await session.delete(circuit)
    await session.flush()


async def import_qasm(session: AsyncSession, user: User, title: str | None, qasm: str) -> Circuit:
    if len(qasm.encode()) > MAX_QASM_BYTES:
        raise AppError(422, "QASM_TOO_LARGE", "OpenQASM text is limited to 100 KB")
    try:
        defn = qasm_to_definition(qasm)
    except SimError as exc:
        if exc.op_index is not None:
            raise sim_app_error(exc) from exc
        # ошибка текста целиком (разбор, вентиль вне палитры, число кубитов): поле qasm
        error: dict[str, Any] = {"field": "qasm", "code": exc.code, "message": exc.message}
        if isinstance(exc, QasmParseError):
            error["line"] = exc.line
        raise AppError(422, exc.code, exc.message, errors=[error]) from exc
    return await create(session, user, title or DEFAULT_IMPORT_TITLE, defn.model_dump(mode="json"))
