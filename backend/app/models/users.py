"""4.1. Пользователи и доступ.

Учётными записями управляет Better Auth (Next.js). Здесь — те же таблицы под
нашими именами: схему создают миграции Alembic, Better Auth в них только пишет.
Имена колонок совпадают с `fields` в frontend/src/lib/auth.ts.
"""

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import CITEXT, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.common import (
    LOCALE_SQL,
    CreatedAt,
    Timestamps,
    UserRole,
    UUIDPk,
    fk,
    pg_enum,
)


class User(UUIDPk, Timestamps, Base):
    """Модель `user` Better Auth + поля платформы (роль, язык, доступ в лабораторию)."""

    __tablename__ = "users"
    __table_args__ = (sa.CheckConstraint(LOCALE_SQL, name="locale"),)

    email: Mapped[str] = mapped_column(CITEXT, unique=True, nullable=False)
    email_verified: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, server_default="false"
    )
    full_name: Mapped[str] = mapped_column(sa.Text, nullable=False)
    image_url: Mapped[str | None] = mapped_column(sa.Text)
    role: Mapped[UserRole] = mapped_column(
        pg_enum(UserRole, "user_role"), nullable=False, server_default=UserRole.student.value
    )
    locale: Mapped[str] = mapped_column(sa.Text, nullable=False, server_default="ru")
    lab_access: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default="false")
    banned_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))


class AuthAccount(UUIDPk, Timestamps, Base):
    """Способ входа: `credential` (почта и пароль) или провайдер (google, github…)."""

    __tablename__ = "auth_accounts"
    __table_args__ = (sa.UniqueConstraint("provider_id", "account_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    provider_id: Mapped[str] = mapped_column(sa.Text, nullable=False)
    account_id: Mapped[str] = mapped_column(sa.Text, nullable=False)
    password: Mapped[str | None] = mapped_column(sa.Text)  # argon2id, только у credential
    access_token: Mapped[str | None] = mapped_column(sa.Text)
    refresh_token: Mapped[str | None] = mapped_column(sa.Text)
    id_token: Mapped[str | None] = mapped_column(sa.Text)
    access_token_expires_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    refresh_token_expires_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    scope: Mapped[str | None] = mapped_column(sa.Text)


class AuthSession(UUIDPk, Timestamps, Base):
    """Активный вход: одна строка на браузер или устройство."""

    __tablename__ = "auth_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "CASCADE"), nullable=False, index=True
    )
    token: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    ip_address: Mapped[str | None] = mapped_column(sa.Text)
    user_agent: Mapped[str | None] = mapped_column(sa.Text)


class AuthVerification(UUIDPk, Timestamps, Base):
    """Одноразовые коды: подтверждение почты, сброс пароля, ссылка для входа."""

    __tablename__ = "auth_verifications"

    identifier: Mapped[str] = mapped_column(sa.Text, nullable=False, index=True)
    value: Mapped[str] = mapped_column(sa.Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)


class AuthJwk(UUIDPk, CreatedAt, Base):
    """Ключи подписи JWT (плагин jwt). Закрытый ключ зашифрован BETTER_AUTH_SECRET."""

    __tablename__ = "auth_jwks"

    public_key: Mapped[str] = mapped_column(sa.Text, nullable=False)
    private_key: Mapped[str] = mapped_column(sa.Text, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    alg: Mapped[str | None] = mapped_column(sa.Text)
    crv: Mapped[str | None] = mapped_column(sa.Text)


class Group(UUIDPk, CreatedAt, Base):
    """v2 — роль преподавателя."""

    __tablename__ = "groups"

    code: Mapped[str] = mapped_column(sa.Text, unique=True, nullable=False)
    faculty: Mapped[str] = mapped_column(sa.Text, nullable=False)
    admission_year: Mapped[int | None] = mapped_column(sa.SmallInteger)
    curator_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), fk("users.id", "SET NULL"), index=True
    )


class GroupMember(Base):
    """v2 — роль преподавателя."""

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
