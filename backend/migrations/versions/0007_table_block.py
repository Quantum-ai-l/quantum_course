"""БД 1.6: блок «таблица»

- block_type: значение table;
- lesson_blocks: CHECK table_fields (у таблицы есть text).

Таблица — одна строка блока: строки через перевод строки, ячейки через |, первая строка —
заголовки; форму проверяет сервер. Откат удаляет табличные блоки и пересоздаёт тип.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-05
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

OLD_VALUES = ("heading", "paragraph", "list", "callout", "formula", "code", "figure", "circuit")


def upgrade() -> None:
    # новое значение enum нельзя использовать в той же транзакции, поэтому отдельный блок
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE block_type ADD VALUE IF NOT EXISTS 'table'")
    op.create_check_constraint(
        op.f("ck_lesson_blocks_table_fields"), "lesson_blocks",
        "type <> 'table' OR text IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_lesson_blocks_table_fields"), "lesson_blocks", type_="check")
    op.execute("DELETE FROM lesson_blocks WHERE type = 'table'")
    # CHECK-и сравнивают type с литералами enum — на время смены типа их снимаем
    checks = {
        "heading_fields": "type <> 'heading' OR (text IS NOT NULL AND heading_level IS NOT NULL"
        " AND anchor IS NOT NULL)",
        "paragraph_fields": "type <> 'paragraph' OR text IS NOT NULL",
        "list_fields": "type <> 'list' OR (text IS NOT NULL AND list_ordered IS NOT NULL)",
        "callout_fields": "type <> 'callout' OR (text IS NOT NULL AND callout_kind IS NOT NULL)",
        "formula_fields": "type <> 'formula' OR tex IS NOT NULL",
        "code_fields": "type <> 'code' OR code_qiskit IS NOT NULL OR code_pennylane IS NOT NULL",
        "figure_fields": "type <> 'figure' OR (file_id IS NOT NULL AND alt IS NOT NULL)",
        "circuit_fields": "type <> 'circuit' OR circuit_id IS NOT NULL",
    }
    for name in checks:
        op.drop_constraint(op.f(f"ck_lesson_blocks_{name}"), "lesson_blocks", type_="check")
    op.execute("ALTER TYPE block_type RENAME TO block_type_old")
    values = ", ".join(f"'{v}'" for v in OLD_VALUES)
    op.execute(f"CREATE TYPE block_type AS ENUM ({values})")
    op.execute(
        "ALTER TABLE lesson_blocks ALTER COLUMN type TYPE block_type "
        "USING type::text::block_type"
    )
    op.execute("DROP TYPE block_type_old")
    for name, sql in checks.items():
        op.create_check_constraint(op.f(f"ck_lesson_blocks_{name}"), "lesson_blocks", sql)
