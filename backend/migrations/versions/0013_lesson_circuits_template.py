"""Данные: схемы из занятий — шаблоны

Импортёр занятий записывал схемы курса с is_template = false, из-за чего они попадали
в «Мои схемы» автора и не открывались гостю (ТЗ бэкенда, 6.4 «Сохранённые схемы»).
Помечаем шаблонами все схемы, на которые ссылается блок занятия.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-08
"""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "UPDATE circuits SET is_template = true WHERE NOT is_template AND EXISTS "
        "(SELECT 1 FROM lesson_blocks b WHERE b.circuit_id = circuits.id)"
    )


def downgrade() -> None:
    # прежнее значение не восстановить и не нужно: false было ошибкой импорта
    pass
