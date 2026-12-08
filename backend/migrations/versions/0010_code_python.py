"""БД 1.9: вариант «обычный Python» в блоке кода

- lesson_blocks: колонка code_python;
- CHECK code_fields: у блока кода заполнен хотя бы один из трёх вариантов.

Откат переносит обычный Python в code_qiskit, если там пусто, и возвращает старый CHECK.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

CK = "ck_lesson_blocks_code_fields"


def upgrade() -> None:
    op.add_column("lesson_blocks", sa.Column("code_python", sa.Text(), nullable=True))
    op.drop_constraint(op.f(CK), "lesson_blocks", type_="check")
    op.create_check_constraint(
        op.f(CK), "lesson_blocks",
        "type <> 'code' OR code_python IS NOT NULL OR code_qiskit IS NOT NULL"
        " OR code_pennylane IS NOT NULL",
    )


def downgrade() -> None:
    op.execute(
        "UPDATE lesson_blocks SET code_qiskit = code_python "
        "WHERE code_python IS NOT NULL AND code_qiskit IS NULL"
    )
    op.drop_constraint(op.f(CK), "lesson_blocks", type_="check")
    op.create_check_constraint(
        op.f(CK), "lesson_blocks",
        "type <> 'code' OR code_qiskit IS NOT NULL OR code_pennylane IS NOT NULL",
    )
    op.drop_column("lesson_blocks", "code_python")
