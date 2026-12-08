"""БД 1.8: направления и уровень курса

- enum course_level (beginner, intermediate, advanced);
- таблицы directions и direction_translations; пять начальных направлений;
- disciplines.level: text → course_level; disciplines.direction (text) заменён на
  direction_id (FK directions, RESTRICT);
- QC 101 → направление fundamentals, уровень beginner.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.ids import uuid7

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

TS = sa.DateTime(timezone=True)
LEVELS = ("beginner", "intermediate", "advanced")

DIRECTIONS = [
    (
        "fundamentals",
        {
            "ru": "Основы квантовых вычислений",
            "kk": "Кванттық есептеулер негіздері",
            "en": "Quantum computing fundamentals",
        },
    ),
    (
        "algorithms",
        {"ru": "Квантовые алгоритмы", "kk": "Кванттық алгоритмдер", "en": "Quantum algorithms"},
    ),
    (
        "qml",
        {
            "ru": "Квантовое машинное обучение",
            "kk": "Кванттық машиналық оқыту",
            "en": "Quantum machine learning",
        },
    ),
    (
        "programming",
        {
            "ru": "Программирование: Qiskit и PennyLane",
            "kk": "Бағдарламалау: Qiskit және PennyLane",
            "en": "Programming: Qiskit and PennyLane",
        },
    ),
    (
        "hardware",
        {
            "ru": "Квантовое оборудование и эксперимент",
            "kk": "Кванттық жабдық және эксперимент",
            "en": "Quantum hardware and experiment",
        },
    ),
]


def upgrade() -> None:
    level = postgresql.ENUM(*LEVELS, name="course_level")
    level.create(op.get_bind())

    directions = op.create_table(
        "directions",
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_directions")),
        sa.UniqueConstraint("slug", name=op.f("uq_directions_slug")),
    )
    translations = op.create_table(
        "direction_translations",
        sa.Column("direction_id", sa.UUID(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "locale IN ('kk', 'ru', 'en')", name=op.f("ck_direction_translations_locale")
        ),
        sa.ForeignKeyConstraint(
            ["direction_id"],
            ["directions.id"],
            name=op.f("fk_direction_translations_direction_id_directions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("direction_id", "locale", name=op.f("pk_direction_translations")),
    )
    rows, titles = [], []
    for position, (slug, names) in enumerate(DIRECTIONS, start=1):
        did = uuid7()
        rows.append({"id": did, "slug": slug, "position": position})
        titles += [{"direction_id": did, "locale": loc, "title": t} for loc, t in names.items()]
    op.bulk_insert(directions, rows)
    op.bulk_insert(translations, titles)

    op.execute(
        "ALTER TABLE disciplines ALTER COLUMN level TYPE course_level USING level::course_level"
    )
    op.drop_column("disciplines", "direction")
    op.add_column("disciplines", sa.Column("direction_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_disciplines_direction_id_directions"),
        "disciplines",
        "directions",
        ["direction_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index(op.f("ix_disciplines_direction_id"), "disciplines", ["direction_id"])

    op.execute(
        "UPDATE disciplines SET level = 'beginner', "
        "direction_id = (SELECT id FROM directions WHERE slug = 'fundamentals') "
        "WHERE code = 'QC 101'"
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_disciplines_direction_id"), table_name="disciplines")
    op.drop_constraint(
        op.f("fk_disciplines_direction_id_directions"), "disciplines", type_="foreignkey"
    )
    op.drop_column("disciplines", "direction_id")
    op.add_column("disciplines", sa.Column("direction", sa.Text(), nullable=True))
    op.execute("ALTER TABLE disciplines ALTER COLUMN level TYPE text USING level::text")
    op.drop_table("direction_translations")
    op.drop_table("directions")
    postgresql.ENUM(name="course_level").drop(op.get_bind())
