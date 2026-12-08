"""БД 1.10: убраны поля «Семестр» и «Кредиты» курса

- disciplines: удалён CHECK credits_positive и колонки semester, credits.

Откат возвращает пустые колонки и CHECK.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

CK = "ck_disciplines_credits_positive"


def upgrade() -> None:
    op.drop_constraint(op.f(CK), "disciplines", type_="check")
    op.drop_column("disciplines", "credits")
    op.drop_column("disciplines", "semester")


def downgrade() -> None:
    op.add_column("disciplines", sa.Column("semester", sa.SmallInteger(), nullable=True))
    op.add_column("disciplines", sa.Column("credits", sa.SmallInteger(), nullable=True))
    op.create_check_constraint(op.f(CK), "disciplines", "credits > 0")
