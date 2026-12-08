"""Схемы API симуляции (ТЗ бэкенда, 6.3)."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.core.config import get_settings


class SimulationRequest(BaseModel):
    # одно из двух: схема целиком или id сохранённой схемы пользователя
    definition: dict[str, Any] | None = None
    circuit_id: uuid.UUID | None = None
    shots: int = Field(default=1024)
    noise: Literal["spinq_gemini_mini"] | None = None


class SimulationOut(BaseModel):
    """Результат в том же виде для синхронного ответа и для GET /simulations/{id}.

    id = null у гостя: его запуски не сохраняются.
    """

    id: uuid.UUID | None
    status: Literal["queued", "running", "done", "failed"]
    noise: str | None
    engine: str
    shots: int
    # shots, counts, probabilities, statevector, bloch, measured — как SimResult во фронтенде
    result: dict[str, Any] | None
    error: str | None = None
    duration_ms: int | None = None
    created_at: datetime | None = None


class JobCreated(BaseModel):
    job_id: uuid.UUID


MAX_SHOTS = get_settings().sim_max_shots
