"""4.6. Конструктор схем и симуляция."""

import uuid
from datetime import datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import CreatedAt, JobStatus, Timestamps, UUIDPk, fk, pg_enum


class Circuit(UUIDPk, Timestamps, Base):
    __tablename__ = "circuits"
    __table_args__ = (sa.CheckConstraint("num_qubits BETWEEN 1 AND 10", name="num_qubits"),)

    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)
    num_qubits: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    # Формат схемы платформы (ТЗ бэкенда, 6.1); проверяется сервером.
    definition: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    qasm: Mapped[str | None] = mapped_column(sa.Text)
    lesson_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "SET NULL"), index=True
    )
    is_template: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")


class SimulationJob(UUIDPk, CreatedAt, Base):
    __tablename__ = "simulation_jobs"
    __table_args__ = (
        sa.CheckConstraint("shots BETWEEN 1 AND 8192", name="shots"),
        sa.CheckConstraint(
            "noise_model IS NULL OR noise_model = 'spinq_gemini_mini'", name="noise_model"
        ),
        sa.Index("ix_simulation_jobs_history", "user_id", sa.text("created_at DESC")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False
    )
    circuit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("circuits.id", "SET NULL"), index=True
    )
    definition: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    engine: Mapped[str] = mapped_column(sa.Text, nullable=False, server_default="qiskit_aer")
    # NULL — идеальный симулятор (БД 1.11)
    noise_model: Mapped[str | None] = mapped_column(sa.Text)
    shots: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    status: Mapped[JobStatus] = mapped_column(
        pg_enum(JobStatus, "job_status"), nullable=False, server_default=JobStatus.queued.value
    )
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    error: Mapped[str | None] = mapped_column(sa.Text)
    duration_ms: Mapped[int | None] = mapped_column(sa.Integer)
    started_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
