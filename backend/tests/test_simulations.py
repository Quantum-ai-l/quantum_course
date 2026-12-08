"""API симуляции: POST /simulations, GET /simulations/{id} (ТЗ бэкенда, 6.3)."""

import uuid
from typing import Any

import pytest
from conftest import API, Client

from app.core.config import get_settings
from app.models import Circuit, SimulationJob
from app.models.common import JobStatus, UserRole
from app.services import simulations

BELL: dict[str, Any] = {
    "version": 1,
    "num_qubits": 2,
    "num_clbits": 2,
    "ops": [
        {"gate": "h", "targets": [0]},
        {"gate": "cx", "controls": [0], "targets": [1]},
        {"gate": "measure", "targets": [0, 1], "clbits": [0, 1]},
    ],
}


def ghz(n: int) -> dict[str, Any]:
    return {"version": 1, "num_qubits": n, "num_clbits": 0, "ops": [{"gate": "h", "targets": [0]}]}


def guest_headers() -> dict[str, str]:
    # свой «IP» у каждого теста: счётчик лимита в Redis общий
    return {"X-Forwarded-For": f"10.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}.1"}


async def test_sync_user_saves_job(client: Client) -> None:
    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": BELL, "shots": 500}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "done" and body["id"]
    res = body["result"]
    assert res["probabilities"] == pytest.approx({"00": 0.5, "11": 0.5})
    assert set(res["counts"]) <= {"00", "11"} and sum(res["counts"].values()) == 500
    job = await client.session.get(SimulationJob, uuid.UUID(body["id"]))
    assert job is not None and job.status == JobStatus.done and job.noise_model is None
    got = await client.http.get(f"{API}/simulations/{body['id']}")
    assert got.status_code == 200 and got.json()["result"]["shots"] == 500


async def test_circuit_id(client: Client) -> None:
    user = (await client.http.get(f"{API}/me")).json()["id"]
    c = Circuit(
        id=uuid.uuid4(), owner_id=uuid.UUID(user), title="Белл", num_qubits=2, definition=BELL
    )
    client.session.add(c)
    await client.session.flush()
    r = await client.http.post(f"{API}/simulations?sync=true", json={"circuit_id": str(c.id)})
    assert r.status_code == 200 and r.json()["result"]["counts"]
    other = await client.user(UserRole.student)
    client.act_as(other)
    r = await client.http.post(f"{API}/simulations?sync=true", json={"circuit_id": str(c.id)})
    assert r.status_code == 404


async def test_need_definition_or_circuit(client: Client) -> None:
    r = await client.http.post(f"{API}/simulations?sync=true", json={})
    assert r.status_code == 422 and r.json()["code"] == "DEFINITION_REQUIRED"


async def test_noise_sync_and_limit(client: Client) -> None:
    r = await client.http.post(
        f"{API}/simulations?sync=true",
        json={"definition": BELL, "shots": 8192, "noise": "spinq_gemini_mini"},
    )
    assert r.status_code == 200, r.text
    res = r.json()["result"]
    assert res["statevector"] is None and r.json()["noise"] == "spinq_gemini_mini"
    assert res["probabilities"].get("01", 0) > 0
    job = await client.session.get(SimulationJob, uuid.UUID(r.json()["id"]))
    assert job is not None and job.noise_model == "spinq_gemini_mini"

    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": ghz(3), "noise": "spinq_gemini_mini"}
    )
    assert r.status_code == 422 and r.json()["code"] == "NOISE_QUBITS_LIMIT"
    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": BELL, "noise": "x"}
    )
    assert r.status_code == 422


@pytest.mark.parametrize(
    ("definition", "code"),
    [
        ({**BELL, "num_qubits": 11}, "QUBITS_LIMIT"),
        ({**BELL, "ops": [{"gate": "nope", "targets": [0]}]}, "UNKNOWN_GATE"),
        (
            {**BELL, "ops": [{"gate": "cx", "controls": [1], "targets": [1]}]},
            "CONTROL_EQUALS_TARGET",
        ),
        ({**BELL, "ops": BELL["ops"] + [{"gate": "x", "targets": [0]}]}, "MID_CIRCUIT_MEASUREMENT"),
    ],
)
async def test_validation_422(client: Client, definition: dict[str, Any], code: str) -> None:
    r = await client.http.post(f"{API}/simulations?sync=true", json={"definition": definition})
    assert r.status_code == 422 and r.json()["code"] == code


async def test_shots_limit(client: Client) -> None:
    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": BELL, "shots": 9000}
    )
    assert r.status_code == 422 and r.json()["code"] == "SHOTS_LIMIT"


async def test_sync_user_limited_to_5_qubits(client: Client) -> None:
    r = await client.http.post(f"{API}/simulations?sync=true", json={"definition": ghz(6)})
    assert r.status_code == 422 and r.json()["code"] == "SYNC_QUBITS_LIMIT"


async def test_async_flow(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    r = await client.http.post(f"{API}/simulations", json={"definition": ghz(6), "shots": 10})
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    got = (await client.http.get(f"{API}/simulations/{job_id}")).json()
    assert got["status"] == "queued" and got["result"] is None
    # задачу Celery вызываем напрямую: берёт задание, считает, пишет статус
    await simulations.execute_job(client.session, uuid.UUID(job_id))
    got = (await client.http.get(f"{API}/simulations/{job_id}")).json()
    assert got["status"] == "done" and got["duration_ms"] is not None
    assert len(got["result"]["probabilities"]) == 2 and got["result"]["counts"] is None


async def test_async_failed_timeout(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    r = await client.http.post(f"{API}/simulations", json={"definition": BELL})
    job_id = r.json()["job_id"]
    from app.quantum.schema import SimError

    def boom(*a: Any) -> None:
        raise SimError("SIM_TIMEOUT", "Simulation timed out")

    monkeypatch.setattr(simulations, "run", boom)
    await simulations.execute_job(client.session, uuid.UUID(job_id))
    got = (await client.http.get(f"{API}/simulations/{job_id}")).json()
    assert got["status"] == "failed" and got["error"] == "SIM_TIMEOUT"


async def test_other_users_job_404(client: Client) -> None:
    r = await client.http.post(f"{API}/simulations?sync=true", json={"definition": BELL})
    job_id = r.json()["id"]
    client.act_as(await client.user(UserRole.student))
    assert (await client.http.get(f"{API}/simulations/{job_id}")).status_code == 404
    assert (await client.http.get(f"{API}/simulations/{uuid.uuid4()}")).status_code == 404


async def test_guest(client: Client) -> None:
    client.state.pop("user")
    h = guest_headers()
    from sqlalchemy import func, select

    count = select(func.count()).select_from(SimulationJob)
    before = await client.session.scalar(count)
    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": BELL, "shots": 100}, headers=h
    )
    assert r.status_code == 200, r.text
    assert r.json()["id"] is None and r.json()["result"]["probabilities"]
    # не сохраняется
    assert await client.session.scalar(count) == before
    # асинхронно — только после входа
    r = await client.http.post(f"{API}/simulations", json={"definition": BELL}, headers=h)
    assert r.status_code == 401 and r.json()["code"] == "LOGIN_REQUIRED"
    # больше 5 кубитов — 401 (нужен вход)
    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": ghz(6)}, headers=h
    )
    assert r.status_code == 401
    # GET без входа
    assert (await client.http.get(f"{API}/simulations/{uuid.uuid4()}")).status_code == 401


async def test_guest_rate_limit(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    client.state.pop("user")
    monkeypatch.setattr(get_settings(), "sim_rate_guest", 3)
    h = guest_headers()
    for _ in range(3):
        r = await client.http.post(
            f"{API}/simulations?sync=true", json={"definition": ghz(1), "shots": 1}, headers=h
        )
        assert r.status_code == 200
    r = await client.http.post(
        f"{API}/simulations?sync=true", json={"definition": ghz(1), "shots": 1}, headers=h
    )
    assert r.status_code == 429 and r.json()["code"] == "RATE_LIMITED"
    assert r.headers["Retry-After"] == "60"


async def test_user_rate_limit(client: Client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "sim_rate_user", 2)
    client.act_as(await client.user(UserRole.student))
    codes = [
        (
            await client.http.post(f"{API}/simulations?sync=true", json={"definition": ghz(1)})
        ).status_code
        for _ in range(3)
    ]
    assert codes == [200, 200, 429]
