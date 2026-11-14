"""4.7. Лаборатория и устройства SpinQ."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import (
    CreatedAt,
    DeviceStatus,
    PublishStatus,
    RunSource,
    SlotStatus,
    SubmissionStatus,
    Timestamps,
    UUIDPk,
    fk,
    locale_check,
    pg_enum,
)


class Device(UUIDPk, Timestamps, Base):
    __tablename__ = "devices"

    name: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    model: Mapped[str] = mapped_column(sa.Text, nullable=False)
    qubits: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    technology: Mapped[str | None] = mapped_column(sa.Text)
    status: Mapped[DeviceStatus] = mapped_column(
        pg_enum(DeviceStatus, "device_status"),
        nullable=False,
        server_default=DeviceStatus.available.value,
    )
    location: Mapped[str | None] = mapped_column(sa.Text)
    # У разных моделей SpinQ разный набор характеристик.
    specs: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")


class DeviceSlot(UUIDPk, CreatedAt, Base):
    """Запись на устройство. Запрет пересечений — EXCLUDE в миграции."""

    __tablename__ = "device_slots"
    __table_args__ = (sa.CheckConstraint("ends_at > starts_at", name="time_order"),)

    device_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("devices.id", "CASCADE"), nullable=False, index=True
    )
    starts_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("groups.id", "SET NULL"), index=True
    )
    booked_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    lab_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "SET NULL"), index=True
    )
    status: Mapped[SlotStatus] = mapped_column(
        pg_enum(SlotStatus, "slot_status"), nullable=False, server_default=SlotStatus.booked.value
    )


class Lab(UUIDPk, Base):
    __tablename__ = "labs"
    __table_args__ = (
        sa.UniqueConstraint("discipline_id", "number"),
        sa.CheckConstraint("min_fidelity BETWEEN 0 AND 1", name="min_fidelity_range"),
        # у лабораторной на симуляторе нет параметров устройства
        sa.CheckConstraint(
            "requires_device OR (min_fidelity IS NULL AND demo_device_run_id IS NULL)",
            name="device_params",
        ),
    )

    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), nullable=False
    )
    lesson_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "SET NULL"), index=True
    )
    number: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    template_circuit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("circuits.id", "SET NULL"), index=True
    )
    # Эталон: с ним сравнивается схема пользователя (автопроверка). Наружу не отдаётся.
    reference_circuit_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("circuits.id", "RESTRICT"), nullable=False, index=True
    )
    requires_device: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, server_default="true"
    )
    min_qubits: Mapped[int | None] = mapped_column(sa.SmallInteger)
    min_fidelity: Mapped[Decimal | None] = mapped_column(sa.Numeric(3, 2))
    # Запуск на настоящем SpinQ, записанный администратором, — для пользователей
    # без доступа в лабораторию. use_alter: device_runs создаётся позже labs.
    demo_device_run_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        fk(
            "device_runs.id",
            "SET NULL",
            use_alter=True,
            name="fk_labs_demo_device_run_id_device_runs",
        ),
        index=True,
    )
    max_score: Mapped[int | None] = mapped_column(sa.SmallInteger)  # v2: ручная проверка
    status: Mapped[PublishStatus] = mapped_column(
        pg_enum(PublishStatus, "publish_status"),
        nullable=False,
        server_default=PublishStatus.draft.value,
    )


class LabTranslation(Base):
    __tablename__ = "lab_translations"
    __table_args__ = (locale_check(),)

    lab_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = mapped_column(sa.Text, primary_key=True)
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)
    goal: Mapped[str | None] = mapped_column(sa.Text)
    instructions: Mapped[str | None] = mapped_column(sa.Text)


class LabQuestion(UUIDPk, Base):
    __tablename__ = "lab_questions"
    __table_args__ = (sa.UniqueConstraint("lab_id", "position"),)

    lab_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)


class LabQuestionTranslation(Base):
    __tablename__ = "lab_question_translations"
    __table_args__ = (locale_check(),)

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lab_questions.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = mapped_column(sa.Text, primary_key=True)
    text: Mapped[str] = mapped_column(sa.Text, nullable=False)


class LabCriterion(UUIDPk, Base):
    __tablename__ = "lab_criteria"
    __table_args__ = (
        sa.UniqueConstraint("lab_id", "position"),
        sa.CheckConstraint("max_points > 0", name="max_points_positive"),
    )

    lab_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    max_points: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)


class LabCriterionTranslation(Base):
    __tablename__ = "lab_criterion_translations"
    __table_args__ = (locale_check(),)

    criterion_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lab_criteria.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = mapped_column(sa.Text, primary_key=True)
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)


class LabAssignment(UUIDPk, CreatedAt, Base):
    __tablename__ = "lab_assignments"
    __table_args__ = (
        sa.UniqueConstraint("lab_id", "group_id"),
        sa.CheckConstraint("due_at > opens_at", name="time_order"),
    )

    lab_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), nullable=False
    )
    group_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("groups.id", "CASCADE"), nullable=False, index=True
    )
    teacher_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    opens_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    due_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)


class DeviceRun(UUIDPk, CreatedAt, Base):
    __tablename__ = "device_runs"
    __table_args__ = (sa.CheckConstraint("shots > 0", name="shots_positive"),)

    device_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("devices.id", "RESTRICT"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    slot_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("device_slots.id", "SET NULL"), index=True
    )
    circuit_snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    shots: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    counts: Mapped[dict[str, int]] = mapped_column(JSONB, nullable=False)
    source: Mapped[RunSource] = mapped_column(pg_enum(RunSource, "run_source"), nullable=False)
    raw_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "SET NULL"), index=True
    )
    ran_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class LabSubmission(UUIDPk, Base):
    """Работа пользователя по лабораторной; засчитывается автопроверкой."""

    __tablename__ = "lab_submissions"
    __table_args__ = (
        sa.UniqueConstraint("lab_id", "user_id"),
        sa.CheckConstraint("current_step BETWEEN 1 AND 6", name="current_step_range"),
        sa.CheckConstraint("circuit_fidelity BETWEEN 0 AND 1", name="circuit_fidelity_range"),
        sa.CheckConstraint("fidelity BETWEEN 0 AND 1", name="fidelity_range"),
        sa.CheckConstraint("tvd BETWEEN 0 AND 1", name="tvd_range"),
        sa.Index("ix_lab_submissions_user_recent", "user_id", sa.text("updated_at DESC")),
    )

    lab_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    # v2: работа по назначению группы
    assignment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lab_assignments.id", "SET NULL"), index=True
    )
    current_step: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False, server_default="1")
    circuit_fidelity: Mapped[Decimal | None] = mapped_column(sa.Numeric(5, 4))
    circuit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("circuits.id", "SET NULL"), index=True
    )
    simulation_job_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("simulation_jobs.id", "SET NULL"), index=True
    )
    device_run_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("device_runs.id", "SET NULL"), index=True
    )
    fidelity: Mapped[Decimal | None] = mapped_column(sa.Numeric(5, 4))
    tvd: Mapped[Decimal | None] = mapped_column(sa.Numeric(5, 4))
    report_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "SET NULL"), index=True
    )
    status: Mapped[SubmissionStatus] = mapped_column(
        pg_enum(SubmissionStatus, "submission_status"),
        nullable=False,
        server_default=SubmissionStatus.draft.value,
    )
    accepted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    # v2: ручная проверка преподавателем
    total_score: Mapped[int | None] = mapped_column(sa.SmallInteger)
    teacher_comment: Mapped[str | None] = mapped_column(sa.Text)
    grader_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    submitted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    graded_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        onupdate=sa.func.now(),
        nullable=False,
    )


class LabAnswer(Base):
    __tablename__ = "lab_answers"

    submission_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lab_submissions.id", "CASCADE"), primary_key=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lab_questions.id", "RESTRICT"), primary_key=True, index=True
    )
    answer: Mapped[str] = mapped_column(sa.Text, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        onupdate=sa.func.now(),
        nullable=False,
    )


class LabScore(Base):
    __tablename__ = "lab_scores"
    __table_args__ = (sa.CheckConstraint("points >= 0", name="points_non_negative"),)

    submission_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lab_submissions.id", "CASCADE"), primary_key=True
    )
    criterion_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lab_criteria.id", "CASCADE"), primary_key=True, index=True
    )
    points: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
