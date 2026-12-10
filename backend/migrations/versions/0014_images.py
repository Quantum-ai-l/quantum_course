"""Изображения: обложка курса и аватар пользователя

files.variants — ширины готовых копий картинки; users.avatar_file_id и
disciplines.cover_file_id — ссылки на файлы (ТЗ БД, 4.8; ТЗ бэкенда, 10.1).

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-09
"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("files", sa.Column("variants", sa.ARRAY(sa.Integer()), nullable=True))
    op.add_column("users", sa.Column("avatar_file_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_users_avatar_file_id_files"),
        "users",
        "files",
        ["avatar_file_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_users_avatar_file_id"), "users", ["avatar_file_id"])
    op.add_column("disciplines", sa.Column("cover_file_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_disciplines_cover_file_id_files"),
        "disciplines",
        "files",
        ["cover_file_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_disciplines_cover_file_id"), "disciplines", ["cover_file_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_disciplines_cover_file_id"), table_name="disciplines")
    op.drop_constraint(
        op.f("fk_disciplines_cover_file_id_files"), "disciplines", type_="foreignkey"
    )
    op.drop_column("disciplines", "cover_file_id")
    op.drop_index(op.f("ix_users_avatar_file_id"), table_name="users")
    op.drop_constraint(op.f("fk_users_avatar_file_id_files"), "users", type_="foreignkey")
    op.drop_column("users", "avatar_file_id")
    op.drop_column("files", "variants")
