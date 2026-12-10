"""4.2–4.3. Дисциплины, модули, занятия, шаги и блоки занятий, глоссарий, библиотека."""

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import (
    BlockType,
    CalloutKind,
    CourseLevel,
    CreatedAt,
    LibraryKind,
    PublishStatus,
    SoftDelete,
    StepKind,
    Timestamps,
    UUIDPk,
    fk,
    locale_check,
    pg_enum,
)


def _locale_pk() -> Mapped[str]:
    return mapped_column(sa.Text, primary_key=True)


# ---------- направления ----------


class Direction(UUIDPk, CreatedAt, Base):
    __tablename__ = "directions"

    slug: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)


class DirectionTranslation(Base):
    __tablename__ = "direction_translations"
    __table_args__ = (locale_check(),)

    direction_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("directions.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)


# ---------- дисциплины ----------


class Discipline(UUIDPk, Timestamps, SoftDelete, Base):
    __tablename__ = "disciplines"
    __table_args__ = (
        # «на проверке» бывает только у черновика
        sa.CheckConstraint(
            "review_requested_at IS NULL OR status = 'draft'", name="review_only_draft"
        ),
    )

    code: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    level: Mapped[CourseLevel | None] = mapped_column(pg_enum(CourseLevel, "course_level"))
    direction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("directions.id", "RESTRICT"), index=True
    )
    status: Mapped[PublishStatus] = mapped_column(
        pg_enum(PublishStatus, "publish_status"),
        nullable=False,
        server_default=PublishStatus.draft.value,
    )
    pdf_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "SET NULL"), index=True
    )
    cover_file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "SET NULL"), index=True
    )
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    # «модули по порядку»: следующий модуль открывается после контрольных заданий текущего
    sequential: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="true")
    published_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    # проверка курса преподавателя: когда отправлен и комментарий администратора при возврате
    review_requested_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    review_comment: Mapped[str | None] = mapped_column(sa.Text)


class DisciplineTranslation(Base):
    __tablename__ = "discipline_translations"
    __table_args__ = (locale_check(),)

    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(sa.Text)
    description: Mapped[str | None] = mapped_column(sa.Text)


class DisciplineAuthor(UUIDPk, Base):
    __tablename__ = "discipline_authors"

    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    display_name: Mapped[str] = mapped_column(sa.Text, nullable=False)
    role: Mapped[str | None] = mapped_column(sa.Text)
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)


class LearningOutcome(UUIDPk, Base):
    __tablename__ = "learning_outcomes"
    __table_args__ = (sa.UniqueConstraint("discipline_id", "position"),)

    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)


class LearningOutcomeTranslation(Base):
    __tablename__ = "learning_outcome_translations"
    __table_args__ = (locale_check(),)

    outcome_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("learning_outcomes.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    text: Mapped[str] = mapped_column(sa.Text, nullable=False)


class Module(UUIDPk, Base):
    __tablename__ = "modules"
    __table_args__ = (sa.UniqueConstraint("discipline_id", "number"),)

    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), nullable=False
    )
    number: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    # открыт для ознакомления — гостю и незаписанному пользователю
    is_preview: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")


class ModuleTranslation(Base):
    __tablename__ = "module_translations"
    __table_args__ = (locale_check(),)

    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("modules.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)
    description: Mapped[str | None] = mapped_column(sa.Text)


class LibraryItem(UUIDPk, Base):
    __tablename__ = "library_items"

    discipline_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), index=True
    )
    kind: Mapped[LibraryKind] = mapped_column(pg_enum(LibraryKind, "library_kind"), nullable=False)
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    authors: Mapped[str | None] = mapped_column(sa.Text)
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)
    source: Mapped[str | None] = mapped_column(sa.Text)
    year: Mapped[int | None] = mapped_column(sa.SmallInteger)
    url: Mapped[str | None] = mapped_column(sa.Text)
    doi: Mapped[str | None] = mapped_column(sa.Text)
    file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "SET NULL"), index=True
    )


# ---------- занятия ----------


class Lesson(UUIDPk, Timestamps, SoftDelete, Base):
    __tablename__ = "lessons"
    __table_args__ = (
        sa.UniqueConstraint("discipline_id", "number"),
        sa.UniqueConstraint("discipline_id", "slug"),
    )

    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("modules.id", "CASCADE"), nullable=False, index=True
    )
    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), nullable=False
    )
    number: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    slug: Mapped[str] = mapped_column(sa.Text, nullable=False)
    duration_min: Mapped[int | None] = mapped_column(sa.SmallInteger)
    colab_url: Mapped[str | None] = mapped_column(sa.Text)
    status: Mapped[PublishStatus] = mapped_column(
        pg_enum(PublishStatus, "publish_status"),
        nullable=False,
        server_default=PublishStatus.draft.value,
    )


class LessonTranslation(Base):
    __tablename__ = "lesson_translations"
    __table_args__ = (locale_check(),)

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)


class LessonStep(UUIDPk, Timestamps, Base):
    """Шаг занятия (БД 1.5): теория (блоки) или вопрос (один quiz_questions). Общий для языков."""

    __tablename__ = "lesson_steps"
    __table_args__ = (
        sa.UniqueConstraint(
            "lesson_id",
            "position",
            name="uq_lesson_steps_position",
            deferrable=True,
            initially="DEFERRED",
        ),
        # цель составного FK из lesson_blocks: блок не попадёт в шаг чужого занятия
        sa.UniqueConstraint("id", "lesson_id"),
    )

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    kind: Mapped[StepKind] = mapped_column(pg_enum(StepKind, "step_kind"), nullable=False)


class LessonStepTranslation(Base):
    __tablename__ = "lesson_step_translations"
    __table_args__ = (locale_check(),)

    step_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lesson_steps.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    title: Mapped[str] = mapped_column(sa.Text, nullable=False)


class LessonStepContent(Base):
    """Собранный шаг теории (кеш). Пересобирается при сохранении блоков шага."""

    __tablename__ = "lesson_step_contents"
    __table_args__ = (locale_check(),)

    step_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lesson_steps.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    html: Mapped[str] = mapped_column(sa.Text, nullable=False)
    built_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


class LessonBlock(UUIDPk, Timestamps, Base):
    """Исходник шага теории: одна строка на блок. Обязательные поля по типу — CHECK."""

    __tablename__ = "lesson_blocks"
    __table_args__ = (
        locale_check(),
        sa.ForeignKeyConstraint(
            ["step_id", "lesson_id"],
            ["lesson_steps.id", "lesson_steps.lesson_id"],
            ondelete="CASCADE",
        ),
        sa.Index("ix_lesson_blocks_step_id", "step_id", "lesson_id"),
        sa.UniqueConstraint(
            "step_id",
            "locale",
            "position",
            name="uq_lesson_blocks_position",
            deferrable=True,
            initially="DEFERRED",
        ),
        sa.UniqueConstraint("lesson_id", "locale", "anchor", name="uq_lesson_blocks_anchor"),
        sa.CheckConstraint("heading_level IN (2, 3)", name="heading_level"),
        sa.CheckConstraint(
            "type <> 'heading' OR (text IS NOT NULL AND heading_level IS NOT NULL"
            " AND anchor IS NOT NULL)",
            name="heading_fields",
        ),
        sa.CheckConstraint("type <> 'paragraph' OR text IS NOT NULL", name="paragraph_fields"),
        sa.CheckConstraint(
            "type <> 'list' OR (text IS NOT NULL AND list_ordered IS NOT NULL)",
            name="list_fields",
        ),
        sa.CheckConstraint(
            "type <> 'callout' OR (text IS NOT NULL AND callout_kind IS NOT NULL)",
            name="callout_fields",
        ),
        sa.CheckConstraint("type <> 'formula' OR tex IS NOT NULL", name="formula_fields"),
        sa.CheckConstraint(
            "type <> 'code' OR code_python IS NOT NULL OR code_qiskit IS NOT NULL"
            " OR code_pennylane IS NOT NULL",
            name="code_fields",
        ),
        sa.CheckConstraint(
            "type <> 'figure' OR (file_id IS NOT NULL AND alt IS NOT NULL)",
            name="figure_fields",
        ),
        sa.CheckConstraint("type <> 'circuit' OR circuit_id IS NOT NULL", name="circuit_fields"),
        sa.CheckConstraint("type <> 'table' OR text IS NOT NULL", name="table_fields"),
    )

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), nullable=False
    )
    step_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    locale: Mapped[str] = mapped_column(sa.Text, nullable=False)
    position: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False)
    type: Mapped[BlockType] = mapped_column(pg_enum(BlockType, "block_type"), nullable=False)
    text: Mapped[str | None] = mapped_column(sa.Text)
    heading_level: Mapped[int | None] = mapped_column(sa.SmallInteger)
    anchor: Mapped[str | None] = mapped_column(sa.Text)
    list_ordered: Mapped[bool | None] = mapped_column(sa.Boolean)
    callout_kind: Mapped[CalloutKind | None] = mapped_column(pg_enum(CalloutKind, "callout_kind"))
    tex: Mapped[str | None] = mapped_column(sa.Text)
    code_python: Mapped[str | None] = mapped_column(sa.Text)
    code_qiskit: Mapped[str | None] = mapped_column(sa.Text)
    code_pennylane: Mapped[str | None] = mapped_column(sa.Text)
    file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "RESTRICT"), index=True
    )
    alt: Mapped[str | None] = mapped_column(sa.Text)
    caption: Mapped[str | None] = mapped_column(sa.Text)
    circuit_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("circuits.id", "RESTRICT"), index=True
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )


class LessonContent(Base):
    """Поиск по занятию: текст всех шагов на языке. HTML — у шагов (LessonStepContent)."""

    __tablename__ = "lesson_contents"
    __table_args__ = (
        locale_check(),
        sa.Index("ix_lesson_contents_search", "search_text", postgresql_using="gin"),
    )

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    search_text: Mapped[str | None] = mapped_column(TSVECTOR)
    built_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


# ---------- глоссарий ----------


class Term(UUIDPk, Timestamps, Base):
    __tablename__ = "terms"

    slug: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)


class TermTranslation(Base):
    __tablename__ = "term_translations"
    __table_args__ = (
        locale_check(),
        sa.Index(
            "ix_term_translations_term_trgm",
            "term",
            postgresql_using="gin",
            postgresql_ops={"term": "gin_trgm_ops"},
        ),
    )

    term_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("terms.id", "CASCADE"), primary_key=True
    )
    locale: Mapped[str] = _locale_pk()
    term: Mapped[str] = mapped_column(sa.Text, nullable=False)
    definition: Mapped[str] = mapped_column(sa.Text, nullable=False)


class LessonTerm(Base):
    """Заполняет сервер из разметки [[термин:…]]; используемый термин удалить нельзя."""

    __tablename__ = "lesson_terms"

    lesson_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("lessons.id", "CASCADE"), primary_key=True
    )
    term_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("terms.id", "RESTRICT"), primary_key=True, index=True
    )
    is_introduced: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")
