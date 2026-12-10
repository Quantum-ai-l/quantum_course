"""4.8. Файлы, сертификаты, уведомления, журнал действий."""

import uuid
from datetime import datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY, INET, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import CreatedAt, UUIDPk, fk


class File(UUIDPk, CreatedAt, Base):
    __tablename__ = "files"

    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    bucket: Mapped[str] = mapped_column(sa.Text, nullable=False)
    object_key: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    filename: Mapped[str] = mapped_column(sa.Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(sa.Text, nullable=False)
    size_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    sha256: Mapped[str | None] = mapped_column(sa.Text)
    # ширины готовых копий картинки; копия лежит по ключу `{object_key}_w{ширина}`
    variants: Mapped[list[int] | None] = mapped_column(ARRAY(sa.Integer))


class Certificate(UUIDPk, Base):
    __tablename__ = "certificates"
    __table_args__ = (sa.UniqueConstraint("user_id", "discipline_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False
    )
    discipline_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("disciplines.id", "CASCADE"), nullable=False, index=True
    )
    number: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    issued_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    file_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("files.id", "SET NULL"), index=True
    )


class Notification(UUIDPk, CreatedAt, Base):
    __tablename__ = "notifications"
    __table_args__ = (sa.Index("ix_notifications_user_read", "user_id", "read_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False
    )
    type: Mapped[str] = mapped_column(sa.Text, nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    read_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class AuditLog(UUIDPk, CreatedAt, Base):
    """Журнал действий. Приложение не изменяет и не удаляет записи."""

    __tablename__ = "audit_log"
    __table_args__ = (
        sa.Index("ix_audit_log_entity", "entity_type", "entity_id"),
        sa.Index("ix_audit_log_created_at", "created_at"),
    )

    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )
    action: Mapped[str] = mapped_column(sa.Text, nullable=False)
    entity_type: Mapped[str | None] = mapped_column(sa.Text)
    entity_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    ip: Mapped[str | None] = mapped_column(INET)
