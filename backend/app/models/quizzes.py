"""4.4. Тесты (самопроверка)."""

import uuid
from datetime import datetime
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import UUIDPk, fk, locale_check


class Quiz(UUIDPk, Base):
    """Тест занятия (самопроверка) или тест анализа лабораторной — ровно одно из двух."""

    __tablename__ = "quizzes"
    __table_args__ = (
        sa.CheckConstraint("num_nonnulls(lesson_id, lab_id) = 1", name="one_owner"),
    )

    lesson_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), unique=True
    )
    lab_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("labs.id", "CASCADE"), unique=True
    )
    pass_ratio: Mapped[Decimal] = mapped_column(
        sa.Numeric(3, 2), nullable=False, server_default="0.60"
    )
    is_final: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")


class QuizQuestion(UUIDPk, Base):
    """Вопрос с ответами студентов не удаляется, а скрывается (is_hidden)."""

    __tablename__ = "quiz_questions"
    __table_args__ = (sa.UniqueConstraint("quiz_id", "position"),)

    quiz_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quizzes.id", "CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    kind: Mapped[str] = mapped_column(sa.Text, nullable=False, server_default="single")
    is_hidden: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")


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


class QuizAttempt(UUIDPk, Base):
    __tablename__ = "quiz_attempts"
    __table_args__ = (
        sa.Index("ix_quiz_attempts_best", "user_id", "quiz_id", "finished_at"),
    )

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
    __tablename__ = "quiz_answers"

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_attempts.id", "CASCADE"), primary_key=True
    )
    # без каскада: вопрос с ответами нельзя удалить отдельно (только скрыть)
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_questions.id"), primary_key=True, index=True
    )
    option_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("quiz_options.id"), nullable=False, index=True
    )
    is_correct: Mapped[bool] = mapped_column(sa.Boolean, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
