"""4.5. Обучение пользователя: запись на курс, открытые модули, прогресс занятий и шагов."""

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import EnrollmentStatus, ProgressStatus, UUIDPk, fk, pg_enum


class Enrollment(Base):
    __tablename__ = "enrollments"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), primary_key=True
    )
    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), primary_key=True, index=True
    )
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("groups.id", "SET NULL"), index=True
    )
    status: Mapped[EnrollmentStatus] = mapped_column(
        pg_enum(EnrollmentStatus, "enrollment_status"),
        nullable=False,
        server_default=EnrollmentStatus.active.value,
    )
    enrolled_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class ModuleProgress(Base):
    """Модуль открыт пользователю (строка не удаляется — открытый модуль не закрывается)."""

    __tablename__ = "module_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), primary_key=True
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("modules.id", "CASCADE"), primary_key=True, index=True
    )
    unlocked_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
    # сданы все контрольные задания модуля
    completed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class LessonProgress(Base):
    __tablename__ = "lesson_progress"
    __table_args__ = (
        sa.Index("ix_lesson_progress_continue", "user_id", sa.text("updated_at DESC")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), primary_key=True
    )
    lesson_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), primary_key=True, index=True
    )
    status: Mapped[ProgressStatus] = mapped_column(
        pg_enum(ProgressStatus, "progress_status"),
        nullable=False,
        server_default=ProgressStatus.not_started.value,
    )
    # шаг, на котором остановился, — для «Продолжить»
    last_step_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lesson_steps.id", "SET NULL"), index=True
    )
    time_spent_sec: Mapped[int] = mapped_column(sa.Integer, nullable=False, server_default="0")
    completed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        onupdate=sa.func.now(),
        nullable=False,
    )


class StepProgress(Base):
    """Шаг открыт (viewed_at); шаг-вопрос решён (solved_at — первый верный ответ)."""

    __tablename__ = "step_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), primary_key=True
    )
    step_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lesson_steps.id", "CASCADE"), primary_key=True, index=True
    )
    viewed_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
    solved_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class StepAnswer(UUIDPk, Base):
    """Ответ на шаг-вопрос; попытки не ограничены, в оценку не идут."""

    __tablename__ = "step_answers"
    __table_args__ = (
        sa.CheckConstraint(
            "num_nonnulls(option_id, text_answer, circuit_definition) = 1", name="one_kind"
        ),
        sa.Index("ix_step_answers_last", "user_id", "step_id", sa.text("answered_at DESC")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False
    )
    step_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lesson_steps.id", "CASCADE"), nullable=False, index=True
    )
    option_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("quiz_options.id", "CASCADE"), index=True
    )
    text_answer: Mapped[str | None] = mapped_column(sa.Text)
    circuit_definition: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    is_correct: Mapped[bool] = mapped_column(sa.Boolean, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
