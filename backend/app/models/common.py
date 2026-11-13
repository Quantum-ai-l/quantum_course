"""Общие части моделей: первичный ключ, отметки времени, язык, перечисления."""

import enum
import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.ids import uuid7

LOCALES = ("kk", "ru", "en")
LOCALE_SQL = "locale IN ('kk', 'ru', 'en')"


def pg_enum(enum_cls: type[enum.Enum], name: str) -> sa.Enum:
    """Тип PostgreSQL ENUM, в БД хранятся значения (`student`), а не имена (`STUDENT`)."""
    return sa.Enum(enum_cls, name=name, values_callable=lambda e: [m.value for m in e])


def locale_check(name: str = "locale") -> sa.CheckConstraint:
    return sa.CheckConstraint(LOCALE_SQL, name=name)


def fk(target: str, ondelete: str | None = None, **kw: object) -> sa.ForeignKey:
    return sa.ForeignKey(target, ondelete=ondelete, **kw)  # type: ignore[arg-type]


class UUIDPk:
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)


class CreatedAt:
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


class Timestamps(CreatedAt):
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        onupdate=sa.func.now(),
        nullable=False,
    )


class SoftDelete:
    deleted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


# ---------- перечисления (ТЗ БД, раздел 3) ----------


class UserRole(enum.StrEnum):
    student = "student"
    teacher = "teacher"
    admin = "admin"


class UserStatus(enum.StrEnum):
    pending = "pending"
    active = "active"
    blocked = "blocked"


class PublishStatus(enum.StrEnum):
    draft = "draft"
    published = "published"
    archived = "archived"


class ProgressStatus(enum.StrEnum):
    not_started = "not_started"
    in_progress = "in_progress"
    completed = "completed"


class EnrollmentStatus(enum.StrEnum):
    active = "active"
    completed = "completed"
    dropped = "dropped"


class SubmissionStatus(enum.StrEnum):
    draft = "draft"
    submitted = "submitted"
    returned = "returned"
    accepted = "accepted"


class JobStatus(enum.StrEnum):
    queued = "queued"
    running = "running"
    done = "done"
    failed = "failed"


class DeviceStatus(enum.StrEnum):
    available = "available"
    busy = "busy"
    maintenance = "maintenance"
    offline = "offline"


class SlotStatus(enum.StrEnum):
    booked = "booked"
    cancelled = "cancelled"
    completed = "completed"
    no_show = "no_show"


class RunSource(enum.StrEnum):
    manual = "manual"
    file_upload = "file_upload"
    api = "api"


class TokenPurpose(enum.StrEnum):
    verify_email = "verify_email"
    reset_password = "reset_password"
    invite = "invite"


class BlockType(enum.StrEnum):
    heading = "heading"
    paragraph = "paragraph"
    list = "list"
    callout = "callout"
    formula = "formula"
    code = "code"
    figure = "figure"
    circuit = "circuit"


class CalloutKind(enum.StrEnum):
    goals = "goals"
    analogy = "analogy"
    note = "note"
    try_ = "try"
    remember = "remember"


class LibraryKind(enum.StrEnum):
    textbook = "textbook"
    article = "article"
    online = "online"
    appendix = "appendix"


ALL_ENUMS: list[tuple[type[enum.Enum], str]] = [
    (UserRole, "user_role"),
    (UserStatus, "user_status"),
    (PublishStatus, "publish_status"),
    (ProgressStatus, "progress_status"),
    (EnrollmentStatus, "enrollment_status"),
    (SubmissionStatus, "submission_status"),
    (JobStatus, "job_status"),
    (DeviceStatus, "device_status"),
    (SlotStatus, "slot_status"),
    (RunSource, "run_source"),
    (TokenPurpose, "token_purpose"),
    (BlockType, "block_type"),
    (CalloutKind, "callout_kind"),
    (LibraryKind, "library_kind"),
]
