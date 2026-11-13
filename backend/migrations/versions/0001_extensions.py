"""расширения PostgreSQL

Revision ID: 0001
Revises:
Create Date: 2026-11-13
"""
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS citext")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")


def downgrade() -> None:
    # Расширения намеренно не удаляются: их создаёт и init-скрипт контейнера БД.
    pass
