"""Сохранённые схемы, экспорт и импорт: /circuits (ТЗ бэкенда, 6.4)."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from conftest import API, Client
from sqlalchemy.ext.asyncio import AsyncConnection
from test_db_constraints import _lesson, _step
from test_simulations import BELL

from app.models import Circuit, LessonBlock, SimulationJob
from app.models.common import BlockType, JobStatus, UserRole
from app.quantum.export import export_circuit, format_angle
from app.quantum.schema import CircuitDefinition
from app.services import circuits as circuits_service

GOLDEN: dict[str, Any] = json.loads(
    (Path(__file__).parent / "data" / "export_golden.json").read_text(encoding="utf-8")
)


def body(title: str = "Белл", definition: dict[str, Any] = BELL) -> dict[str, Any]:
    return {"title": title, "definition": definition}


async def _template(client: Client, db: AsyncConnection, in_lesson: bool) -> uuid.UUID:
    """Шаблон-схема; in_lesson — на неё ссылается блок занятия, иначе это эталон лабораторной."""
    owner = await client.user(UserRole.admin)
    tpl = Circuit(
        id=uuid.uuid4(),
        owner_id=owner.id,
        title="Шаблон",
        num_qubits=2,
        definition=BELL,
        is_template=True,
    )
    client.session.add(tpl)
    await client.session.flush()
    if in_lesson:
        lesson = await _lesson(db)
        step = await _step(db, lesson)
        client.session.add(
            LessonBlock(
                id=uuid.uuid4(),
                lesson_id=lesson,
                step_id=step,
                locale="ru",
                position=1,
                type=BlockType.circuit,
                circuit_id=tpl.id,
            )
        )
        await client.session.flush()
    return tpl.id


async def test_crud_own(client: Client) -> None:
    r = await client.http.post(f"{API}/circuits", json=body("  Белл  "))
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["title"] == "Белл" and out["num_qubits"] == 2 and out["editable"] is True
    cid = out["id"]
    saved = await client.session.get(Circuit, uuid.UUID(cid))
    assert saved is not None and saved.qasm and "OPENQASM 3" in saved.qasm
    assert saved.is_template is False

    listing = (await client.http.get(f"{API}/circuits")).json()
    assert [c["id"] for c in listing] == [cid]
    assert listing[0]["gates"] == 2 and listing[0]["num_qubits"] == 2  # измерение не считается

    one = {"version": 1, "num_qubits": 1, "num_clbits": 0, "ops": [{"gate": "x", "targets": [0]}]}
    r = await client.http.put(f"{API}/circuits/{cid}", json=body("Икс", one))
    assert r.status_code == 200 and r.json()["num_qubits"] == 1 and r.json()["title"] == "Икс"
    got = (await client.http.get(f"{API}/circuits/{cid}")).json()
    assert got["definition"]["ops"][0]["gate"] == "x" and got["editable"] is True

    assert (await client.http.delete(f"{API}/circuits/{cid}")).status_code == 204
    assert (await client.http.get(f"{API}/circuits/{cid}")).status_code == 404
    assert (await client.http.get(f"{API}/circuits")).json() == []


async def test_title_validation(client: Client) -> None:
    for title in ("", "   ", "я" * 201):
        r = await client.http.post(f"{API}/circuits", json=body(title))
        assert r.status_code == 422, title


async def test_list_newest_first_and_without_templates(client: Client, db: AsyncConnection) -> None:
    a = (await client.http.post(f"{API}/circuits", json=body("A"))).json()["id"]
    b = (await client.http.post(f"{API}/circuits", json=body("B"))).json()["id"]
    # в тесте все запросы в одной транзакции, now() у них одинаков — сдвигаем время вручную
    first = await client.session.get(Circuit, uuid.UUID(a))
    assert first is not None
    first.updated_at = datetime.now(UTC) + timedelta(hours=1)
    await client.session.flush()
    await _template(client, db, True)
    ids = [c["id"] for c in (await client.http.get(f"{API}/circuits")).json()]
    assert ids == [a, b]


async def test_other_user_circuit_is_404(client: Client) -> None:
    cid = (await client.http.post(f"{API}/circuits", json=body())).json()["id"]
    client.act_as(await client.user(UserRole.student))
    assert (await client.http.get(f"{API}/circuits")).json() == []
    for method in ("get", "delete"):
        r = await getattr(client.http, method)(f"{API}/circuits/{cid}")
        assert r.status_code == 404, method
    assert (await client.http.put(f"{API}/circuits/{cid}", json=body())).status_code == 404
    assert (await client.http.get(f"{API}/circuits/{cid}/export")).status_code == 404


async def test_lesson_template_readable_by_guest_not_writable(
    client: Client, db: AsyncConnection
) -> None:
    tpl = await _template(client, db, True)
    client.state.pop("user")  # гость
    r = await client.http.get(f"{API}/circuits/{tpl}")
    assert r.status_code == 200 and r.json()["editable"] is False
    assert (await client.http.get(f"{API}/circuits/{tpl}/export?format=qasm3")).status_code == 200
    # вошедший: читает, но менять и удалять через /circuits нельзя
    client.act_as(await client.user(UserRole.admin))
    assert (await client.http.get(f"{API}/circuits/{tpl}")).json()["editable"] is False
    assert (await client.http.put(f"{API}/circuits/{tpl}", json=body())).status_code == 404
    assert (await client.http.delete(f"{API}/circuits/{tpl}")).status_code == 404


async def test_lab_template_without_lesson_block_is_404(
    client: Client, db: AsyncConnection
) -> None:
    tpl = await _template(client, db, False)
    assert (await client.http.get(f"{API}/circuits/{tpl}")).status_code == 404
    assert (await client.http.get(f"{API}/circuits/{tpl}/export")).status_code == 404
    client.state.pop("user")
    assert (await client.http.get(f"{API}/circuits/{tpl}")).status_code == 404


async def test_guest_cannot_write(client: Client) -> None:
    client.state.pop("user")
    r = await client.http.post(f"{API}/circuits", json=body())
    assert r.status_code == 401
    assert (await client.http.get(f"{API}/circuits")).status_code == 401
    assert (await client.http.post(f"{API}/circuits/import", json={"qasm": "x"})).status_code == 401


async def test_limit(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(circuits_service, "MAX_CIRCUITS", 2)
    for _ in range(2):
        assert (await client.http.post(f"{API}/circuits", json=body())).status_code == 201
    r = await client.http.post(f"{API}/circuits", json=body())
    assert r.status_code == 422 and r.json()["code"] == "CIRCUITS_LIMIT"
    imp = await client.http.post(f"{API}/circuits/import", json={"qasm": QASM2})
    assert imp.status_code == 422 and imp.json()["code"] == "CIRCUITS_LIMIT"


async def test_invalid_definition_names_gate(client: Client) -> None:
    bad = {
        "version": 1,
        "num_qubits": 2,
        "num_clbits": 0,
        "ops": [{"gate": "h", "targets": [0]}, {"gate": "cx", "controls": [1], "targets": [1]}],
    }
    r = await client.http.post(f"{API}/circuits", json=body(definition=bad))
    assert r.status_code == 422
    err = r.json()
    assert err["code"] == "CONTROL_EQUALS_TARGET" and err["errors"][0]["field"] == "ops.1"
    cid = (await client.http.post(f"{API}/circuits", json=body())).json()["id"]
    r = await client.http.put(f"{API}/circuits/{cid}", json=body(definition=bad))
    assert r.status_code == 422 and r.json()["errors"][0]["field"] == "ops.1"


async def test_delete_keeps_simulation_jobs(client: Client) -> None:
    cid = (await client.http.post(f"{API}/circuits", json=body())).json()["id"]
    r = await client.http.post(f"{API}/simulations?sync=true", json={"circuit_id": cid})
    assert r.status_code == 200
    job_id = uuid.UUID(r.json()["id"])
    assert (await client.http.delete(f"{API}/circuits/{cid}")).status_code == 204
    client.session.expire_all()
    job = await client.session.get(SimulationJob, job_id)
    assert job is not None and job.status == JobStatus.done and job.circuit_id is None


# --- экспорт ---


@pytest.mark.parametrize("sample", ["bell", "rot", "part"])
@pytest.mark.parametrize("fmt", ["qiskit", "pennylane", "qasm3"])
def test_export_matches_frontend(sample: str, fmt: str) -> None:
    """Образцы получены из frontend/src/lib/circuit/export.ts; текст должен совпасть построчно."""
    defn = CircuitDefinition.model_validate(GOLDEN[sample]["def"])
    assert export_circuit(defn, fmt) == GOLDEN[sample][fmt]  # type: ignore[arg-type]


def test_export_frontend_test_lines() -> None:
    """Те же проверки, что в circuit.test.ts (раздел «экспорт»)."""
    bell = CircuitDefinition.model_validate(BELL)
    code = export_circuit(bell, "qiskit")
    for line in ("qc = QuantumCircuit(2, 2)", "qc.h(0)", "qc.cx(0, 1)", "shots=1024"):
        assert line in code
    pl = export_circuit(bell, "pennylane")
    for line in ("qml.Hadamard(wires=0)", "qml.CNOT(wires=[0, 1])", "qml.counts(wires=[0, 1])"):
        assert line in pl
    ry = CircuitDefinition.model_validate(
        {
            "num_qubits": 1,
            "num_clbits": 1,
            "ops": [{"gate": "ry", "targets": [0], "params": [1.5707963267948966]}],
        }
    )
    assert "ry(pi/2) q[0];" in export_circuit(ry, "qasm3")
    assert "c[1] = measure q[1];" in export_circuit(bell, "qasm3")


def test_format_angle() -> None:
    assert format_angle(0) == "0"
    assert format_angle(3.141592653589793) == "pi"
    assert format_angle(-3 * 3.141592653589793 / 4) == "-3*pi/4"
    assert format_angle(1.0) == "1"
    assert format_angle(0.3) == "0.3"


@pytest.mark.parametrize(
    ("fmt", "needle"),
    [("qiskit", "qc.cx(0, 1)"), ("pennylane", "qml.CNOT"), ("qasm3", "cx q[0], q[1];")],
)
async def test_export_endpoint(client: Client, fmt: str, needle: str) -> None:
    cid = (await client.http.post(f"{API}/circuits", json=body())).json()["id"]
    r = await client.http.get(f"{API}/circuits/{cid}/export?format={fmt}")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    assert needle in r.text
    default = await client.http.get(f"{API}/circuits/{cid}/export")
    assert "from qiskit import" in default.text
    bad = await client.http.get(f"{API}/circuits/{cid}/export?format=xml")
    assert bad.status_code == 422


# --- импорт ---

QASM2 = """OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
creg c[2];
h q[0];
cx q[0],q[1];
barrier q[0],q[1];
rz(pi/2) q[1];
measure q[0] -> c[0];
measure q[1] -> c[1];
"""

QASM3 = """OPENQASM 3.0;
include "stdgates.inc";
qubit[2] q;
bit[2] c;
h q[0];
cx q[0], q[1];
c[0] = measure q[0];
c[1] = measure q[1];
"""


def _gates(definition: dict[str, Any]) -> list[tuple[str, list[int], list[int]]]:
    return [(o["gate"], o["controls"], o["targets"]) for o in definition["ops"]]


async def test_import_qasm2(client: Client) -> None:
    r = await client.http.post(f"{API}/circuits/import", json={"title": "Из IBM", "qasm": QASM2})
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["title"] == "Из IBM" and out["num_qubits"] == 2 and out["editable"] is True
    d = out["definition"]
    assert _gates(d) == [
        ("h", [], [0]),
        ("cx", [0], [1]),  # barrier пропущен
        ("rz", [], [1]),
        ("measure", [], [0]),
        ("measure", [], [1]),
    ]
    assert d["ops"][2]["params"][0] == pytest.approx(1.5707963267948966)
    assert d["num_clbits"] == 2 and d["ops"][4]["clbits"] == [1]
    # раскладка для конструктора: каждая операция в какой-то колонке
    cols = d["layout"]["columns"]
    assert sorted(i for col in cols for i in col) == list(range(5))
    assert cols[0] == [0] and cols[1] == [1]


async def test_import_qasm3_default_title(client: Client) -> None:
    r = await client.http.post(f"{API}/circuits/import", json={"qasm": QASM3})
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["title"] and _gates(out["definition"])[:2] == [("h", [], [0]), ("cx", [0], [1])]
    assert (await client.http.get(f"{API}/circuits/{out['id']}")).status_code == 200


async def test_import_unsupported_gate(client: Client) -> None:
    text = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\ncu1(0.5) q[0],q[1];\n'
    r = await client.http.post(f"{API}/circuits/import", json={"qasm": text})
    assert r.status_code == 422 and r.json()["code"] == "UNSUPPORTED_GATE"
    assert "cu1" in r.json()["title"]


async def test_import_qubits_limit(client: Client) -> None:
    text = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[11];\nh q[0];\n'
    r = await client.http.post(f"{API}/circuits/import", json={"qasm": text})
    assert r.status_code == 422 and r.json()["code"] == "QUBITS_LIMIT"


@pytest.mark.parametrize(
    "text",
    [
        'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0]\ncx q[0],q[1];\n',
        "OPENQASM 3.0;\nqubit[2] q;\nthis is not qasm;\n",
    ],
)
async def test_import_parse_error(client: Client, text: str) -> None:
    r = await client.http.post(f"{API}/circuits/import", json={"qasm": text})
    assert r.status_code == 422, r.text
    assert r.json()["code"] == "QASM_PARSE_ERROR"
    assert r.json()["errors"][0]["field"] == "qasm"


async def test_import_too_large(client: Client) -> None:
    r = await client.http.post(f"{API}/circuits/import", json={"qasm": "// " + "x" * 102_400})
    assert r.status_code == 422 and r.json()["code"] == "QASM_TOO_LARGE"


async def test_roundtrip_export_import(client: Client) -> None:
    """Экспорт OpenQASM 3 схемы платформы читается обратно импортом."""
    qasm = export_circuit(CircuitDefinition.model_validate(GOLDEN["part"]["def"]), "qasm3")
    r = await client.http.post(f"{API}/circuits/import", json={"qasm": qasm})
    assert r.status_code == 201, r.text
    assert _gates(r.json()["definition"])[:2] == [("h", [], [0]), ("ccx", [0, 1], [2])]
