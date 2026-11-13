"""4.1. Пользователи и доступ."""

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import CITEXT, INET, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import (
    LOCALE_SQL,
    CreatedAt,
    SoftDelete,
    Timestamps,
    TokenPurpose,
    UserRole,
    UserStatus,
    UUIDPk,
    fk,
    pg_enum,
)


class User(UUIDPk, Timestamps, SoftDelete, Base):
    __tablename__ = "users"
    __table_args__ = (sa.CheckConstraint(LOCALE_SQL, name="locale"),)

    email: Mapped[str] = mapped_column(CITEXT, unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(sa.Text, nullable=False)
    full_name: Mapped[str] = mapped_column(sa.Text, nullable=False)
    role: Mapped[UserRole] = mapped_column(
        pg_enum(UserRole, "user_role"), nullable=False, server_default=UserRole.student.value
    )
    status: Mapped[UserStatus] = mapped_column(
        pg_enum(UserStatus, "user_status"), nullable=False, server_default=UserStatus.pending.value
    )
    locale: Mapped[str] = mapped_column(sa.Text, nullable=False, server_default="ru")
    email_verified_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class AuthSession(UUIDPk, CreatedAt, Base):
    """Refresh-токены: одна запись на устройство входа, хранится только хеш."""

    __tablename__ = "auth_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    user_agent: Mapped[str | None] = mapped_column(sa.Text)
    ip: Mapped[str | None] = mapped_column(INET)
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class AuthToken(UUIDPk, CreatedAt, Base):
    """Одноразовые ссылки: подтверждение почты, сброс пароля, приглашение."""

    __tablename__ = "auth_tokens"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    purpose: Mapped[TokenPurpose] = mapped_column(
        pg_enum(TokenPurpose, "token_purpose"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class Group(UUIDPk, CreatedAt, Base):
    __tablename__ = "groups"

    code: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    faculty: Mapped[str] = mapped_column(sa.Text, nullable=False)
    admission_year: Mapped[int | None] = mapped_column(sa.SmallInteger)
    curator_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )


class GroupMember(Base):
    __tablename__ = "group_members"

    group_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("groups.id", "CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), primary_key=True, index=True
    )
    joined_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
