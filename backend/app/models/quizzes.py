"""4.4. Тесты: контрольный тест занятия, тест анализа лабораторной, задания модуля
и вопросы шагов."""

import uuid
from datetime import datetime
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import UUIDPk, fk, locale_check


class Quiz(UUIDPk, Base):
    """Тест занятия, тест анализа лабораторной или задание модуля — ровно одно из трёх."""

    __tablename__ = "quizzes"
    __table_args__ = (
        sa.CheckConstraint("num_nonnulls(lesson_id, lab_id, module_id) = 1", name="one_owner"),
        sa.CheckConstraint("module_id IS NULL OR is_control", name="module_task_control"),
        # самопроверка — шаги-вопросы; тест занятия только контрольный (БД 1.5)
        sa.CheckConstraint("lesson_id IS NULL OR is_control", name="lesson_quiz_control"),
        sa.UniqueConstraint("module_id", "position"),
    )

    lesson_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), unique=True
    )
    lab_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), unique=True
    )
    module_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("modules.id", "CASCADE"), index=True
    )
    position: Mapped[int | None] = mapped_column(sa.SmallInteger)  # порядок заданий в модуле
    # контрольное: от него зависит открытие следующего модуля
    is_control: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")
    pass_ratio: Mapped[Decimal] = mapped_column(
        sa.Numeric(3, 2), nullable=False, server_default="0.60"
    )
    is_final: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")


class QuizTranslation(Base):
    """Название задания модуля; у тестов занятий не заполняется."""

    __tablename__ = "quiz_translations"
    __table_args__ = (locale_check(),)

    quiz_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quizzes.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = mapped_column(sa.Text, primary_key=True)
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)


class QuizQuestion(UUIDPk, Base):
    """Вопрос с ответами студентов не удаляется, а скрывается (is_hidden).

    Типы: single — выбор варианта, text — короткий ответ, circuit — «собери схему».
    """

    __tablename__ = "quiz_questions"
    __table_args__ = (
        sa.UniqueConstraint("quiz_id", "position"),
        sa.CheckConstraint("kind IN ('single', 'text', 'circuit')", name="kind"),
        sa.CheckConstraint("(kind = 'circuit') = (circuit_id IS NOT NULL)", name="circuit_ref"),
        # вопрос теста или вопрос шага (БД 1.5)
        sa.CheckConstraint("num_nonnulls(quiz_id, step_id) = 1", name="one_owner"),
        sa.CheckConstraint("(quiz_id IS NULL) = (position IS NULL)", name="position_in_quiz"),
    )

    quiz_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("quizzes.id", "CASCADE")
    )
    step_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lesson_steps.id", "CASCADE"), unique=True
    )
    position: Mapped[int | None] = mapped_column(sa.SmallInteger)
    kind: Mapped[str] = mapped_column(sa.Text, nullable=False, server_default="single")
    is_hidden: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")
    # эталонная схема вопроса «собери схему»; наружу не отдаётся
    circuit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("circuits.id", "RESTRICT")
    )


class QuizQuestionTranslation(Base):
    __tablename__ = "quiz_question_translations"
    __table_args__ = (locale_check(),)

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_questions.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = mapped_column(sa.Text, primary_key=True)
    prompt: Mapped[str] = mapped_column(sa.Text, nullable=False)
    explanation: Mapped[str] = mapped_column(sa.Text, nullable=False)


class QuizOption(UUIDPk, Base):
    __tablename__ = "quiz_options"
    __table_args__ = (
        sa.UniqueConstraint("question_id", "position"),
        # ровно один верный вариант на вопрос
        sa.Index(
            "uq_quiz_options_one_correct",
            "question_id",
            unique=True,
            postgresql_where=sa.text("is_correct"),
        ),
    )

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_questions.id", "CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    is_correct: Mapped[bool] = mapped_column(sa.Boolean, nullable=False)


class QuizOptionTranslation(Base):
    __tablename__ = "quiz_option_translations"
    __table_args__ = (locale_check(),)

    option_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_options.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = mapped_column(sa.Text, primary_key=True)
    text: Mapped[str] = mapped_column(sa.Text, nullable=False)


class QuizAcceptedAnswer(UUIDPk, Base):
    """Правильный ответ вопроса «короткий ответ»; locale NULL — подходит на любом языке."""

    __tablename__ = "quiz_accepted_answers"
    __table_args__ = (
        sa.CheckConstraint("locale IS NULL OR locale IN ('kk', 'ru', 'en')", name="locale"),
        sa.UniqueConstraint("question_id", "locale", "text", postgresql_nulls_not_distinct=True),
    )

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_questions.id", "CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(sa.Text, nullable=False)
    locale: Mapped[str | None] = mapped_column(sa.Text)


class QuizAttempt(UUIDPk, Base):
    __tablename__ = "quiz_attempts"
    __table_args__ = (sa.Index("ix_quiz_attempts_best", "user_id", "quiz_id", "finished_at"),)

    quiz_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quizzes.id", "CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False
    )
    started_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
    finished_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    score: Mapped[int | None] = mapped_column(sa.SmallInteger)
    max_score: Mapped[int | None] = mapped_column(sa.SmallInteger)


class QuizAnswer(Base):
    """Ответ ровно одного вида: вариант, короткий текст или собранная схема."""

    __tablename__ = "quiz_answers"
    __table_args__ = (
        sa.CheckConstraint(
            "num_nonnulls(option_id, text_answer, circuit_definition) = 1", name="one_kind"
        ),
    )

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_attempts.id", "CASCADE"), primary_key=True
    )
    # без каскада: вопрос с ответами нельзя удалить отдельно (только скрыть)
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_questions.id"), primary_key=True, index=True
    )
    option_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("quiz_options.id"), index=True
    )
    text_answer: Mapped[str | None] = mapped_column(sa.Text)
    circuit_definition: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    is_correct: Mapped[bool] = mapped_column(sa.Boolean, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
