"""БД 1.11: модель шума у запуска симуляции

- simulation_jobs.noise_model text NULL + CHECK (NULL или 'spinq_gemini_mini').

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-08
"""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

CK = "ck_simulation_jobs_noise_model"


def upgrade() -> None:
    op.add_column("simulation_jobs", sa.Column("noise_model", sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f(CK), "simulation_jobs", "noise_model IS NULL OR noise_model = 'spinq_gemini_mini'"
    )


def downgrade() -> None:
    op.drop_constraint(op.f(CK), "simulation_jobs", type_="check")
    op.drop_column("simulation_jobs", "noise_model")
