"""БД 1.2: вход через Better Auth, лабораторные с автопроверкой

- users: пароль уходит в auth_accounts, статус заменяют email_verified и banned_at;
- auth_sessions / auth_tokens заменяются таблицами Better Auth
  (auth_accounts, auth_sessions, auth_verifications, auth_jwks);
- quizzes: тест принадлежит занятию или лабораторной;
- labs, lab_submissions: эталонная схема, порог F, данные лаборатории,
  работа привязана к лабораторной, а не к назначению группы.

Существующие данные переносятся: хеши argon2id из users.password_hash
подходят Better Auth без изменений (тот же формат PHC).

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-14
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

TS = sa.DateTime(timezone=True)


def _timestamps() -> list[sa.Column]:  # type: ignore[type-arg]
    return [
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", TS, server_default=sa.text("now()"), nullable=False),
    ]


def upgrade() -> None:
    # ---------- users ----------
    op.add_column("users", sa.Column("email_verified", sa.Boolean(), server_default="false",
                                     nullable=False))
    op.add_column("users", sa.Column("image_url", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("lab_access", sa.Boolean(), server_default="false",
                                     nullable=False))
    op.add_column("users", sa.Column("banned_at", TS, nullable=True))
    op.execute("""
        UPDATE users SET
            email_verified = email_verified_at IS NOT NULL,
            banned_at = CASE WHEN status = 'blocked' THEN now() END
    """)
    # мягко удалённых пользователей в новой схеме нет — удаляем физически
    op.execute("DELETE FROM users WHERE deleted_at IS NOT NULL")

    # ---------- auth_accounts: пароль переезжает сюда ----------
    op.create_table(
        "auth_accounts",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("provider_id", sa.Text(), nullable=False),
        sa.Column("account_id", sa.Text(), nullable=False),
        sa.Column("password", sa.Text(), nullable=True),
        sa.Column("access_token", sa.Text(), nullable=True),
        sa.Column("refresh_token", sa.Text(), nullable=True),
        sa.Column("id_token", sa.Text(), nullable=True),
        sa.Column("access_token_expires_at", TS, nullable=True),
        sa.Column("refresh_token_expires_at", TS, nullable=True),
        sa.Column("scope", sa.Text(), nullable=True),
        *_timestamps(),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_auth_accounts_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_accounts")),
        sa.UniqueConstraint("provider_id", "account_id",
                            name=op.f("uq_auth_accounts_provider_id_account_id")),
    )
    op.create_index(op.f("ix_auth_accounts_user_id"), "auth_accounts", ["user_id"])
    op.execute("""
        INSERT INTO auth_accounts (id, user_id, provider_id, account_id, password)
        SELECT gen_random_uuid(), id, 'credential', id::text, password_hash FROM users
    """)

    op.drop_column("users", "password_hash")
    op.drop_column("users", "status")
    op.drop_column("users", "email_verified_at")
    op.drop_column("users", "last_login_at")
    op.drop_column("users", "deleted_at")
    op.execute("DROP TYPE user_status")

    # ---------- сессии и одноразовые коды Better Auth ----------
    op.drop_table("auth_tokens")
    op.execute("DROP TYPE token_purpose")
    op.drop_table("auth_sessions")  # старые refresh-токены недействительны
    op.create_table(
        "auth_sessions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("token", sa.Text(), nullable=False),
        sa.Column("expires_at", TS, nullable=False),
        sa.Column("ip_address", sa.Text(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        *_timestamps(),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_auth_sessions_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_sessions")),
        sa.UniqueConstraint("token", name=op.f("uq_auth_sessions_token")),
    )
    op.create_index(op.f("ix_auth_sessions_user_id"), "auth_sessions", ["user_id"])
    op.create_table(
        "auth_verifications",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("identifier", sa.Text(), nullable=False),
        sa.Column("value", sa.Text(), nullable=False),
        sa.Column("expires_at", TS, nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_verifications")),
    )
    op.create_index(op.f("ix_auth_verifications_identifier"), "auth_verifications",
                    ["identifier"])
    op.create_table(
        "auth_jwks",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("public_key", sa.Text(), nullable=False),
        sa.Column("private_key", sa.Text(), nullable=False),
        sa.Column("expires_at", TS, nullable=True),
        sa.Column("alg", sa.Text(), nullable=True),
        sa.Column("crv", sa.Text(), nullable=True),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_jwks")),
    )

    # ---------- labs ----------
    op.add_column("labs", sa.Column("reference_circuit_id", sa.UUID(), nullable=True))
    op.add_column("labs", sa.Column("requires_device", sa.Boolean(), server_default="true",
                                    nullable=False))
    op.add_column("labs", sa.Column("min_fidelity", sa.Numeric(3, 2), nullable=True))
    op.add_column("labs", sa.Column("demo_device_run_id", sa.UUID(), nullable=True))
    # у демо-лабораторной эталоном становится её стартовая схема
    op.execute("UPDATE labs SET reference_circuit_id = template_circuit_id")
    op.execute("DELETE FROM labs WHERE reference_circuit_id IS NULL")
    op.alter_column("labs", "reference_circuit_id", nullable=False)
    op.alter_column("labs", "max_score", existing_type=sa.SmallInteger(), nullable=True)
    op.create_index(op.f("ix_labs_reference_circuit_id"), "labs", ["reference_circuit_id"])
    op.create_index(op.f("ix_labs_demo_device_run_id"), "labs", ["demo_device_run_id"])
    op.create_foreign_key(op.f("fk_labs_reference_circuit_id_circuits"), "labs", "circuits",
                          ["reference_circuit_id"], ["id"], ondelete="RESTRICT")
    op.create_foreign_key("fk_labs_demo_device_run_id_device_runs", "labs", "device_runs",
                          ["demo_device_run_id"], ["id"], ondelete="SET NULL")
    op.create_check_constraint(op.f("ck_labs_min_fidelity_range"), "labs",
                               "min_fidelity BETWEEN 0 AND 1")
    op.create_check_constraint(
        op.f("ck_labs_device_params"), "labs",
        "requires_device OR (min_fidelity IS NULL AND demo_device_run_id IS NULL)",
    )

    # ---------- quizzes: тест занятия или тест анализа лабораторной ----------
    op.add_column("quizzes", sa.Column("lab_id", sa.UUID(), nullable=True))
    op.alter_column("quizzes", "lesson_id", existing_type=sa.UUID(), nullable=True)
    op.create_unique_constraint(op.f("uq_quizzes_lab_id"), "quizzes", ["lab_id"])
    op.create_foreign_key(op.f("fk_quizzes_lab_id_labs"), "quizzes", "labs",
                          ["lab_id"], ["id"], ondelete="CASCADE")
    op.create_check_constraint(op.f("ck_quizzes_one_owner"), "quizzes",
                               "num_nonnulls(lesson_id, lab_id) = 1")

    # ---------- lab_submissions ----------
    op.add_column("lab_submissions", sa.Column("lab_id", sa.UUID(), nullable=True))
    op.add_column("lab_submissions", sa.Column("current_step", sa.SmallInteger(),
                                               server_default="1", nullable=False))
    op.add_column("lab_submissions", sa.Column("circuit_fidelity", sa.Numeric(5, 4),
                                               nullable=True))
    op.add_column("lab_submissions", sa.Column("accepted_at", TS, nullable=True))
    op.execute("""
        UPDATE lab_submissions s SET lab_id = a.lab_id
        FROM lab_assignments a WHERE a.id = s.assignment_id
    """)
    op.execute("DELETE FROM lab_submissions WHERE lab_id IS NULL")
    op.alter_column("lab_submissions", "lab_id", nullable=False)
    op.alter_column("lab_submissions", "assignment_id", existing_type=sa.UUID(), nullable=True)
    op.drop_index(op.f("ix_lab_submissions_queue"), table_name="lab_submissions")
    op.drop_constraint(op.f("uq_lab_submissions_assignment_id_user_id"), "lab_submissions",
                       type_="unique")
    op.drop_constraint(op.f("fk_lab_submissions_assignment_id_lab_assignments"),
                       "lab_submissions", type_="foreignkey")
    op.create_foreign_key(op.f("fk_lab_submissions_assignment_id_lab_assignments"),
                          "lab_submissions", "lab_assignments", ["assignment_id"], ["id"],
                          ondelete="SET NULL")
    op.create_foreign_key(op.f("fk_lab_submissions_lab_id_labs"), "lab_submissions", "labs",
                          ["lab_id"], ["id"], ondelete="CASCADE")
    op.create_unique_constraint(op.f("uq_lab_submissions_lab_id_user_id"), "lab_submissions",
                                ["lab_id", "user_id"])
    op.create_index(op.f("ix_lab_submissions_assignment_id"), "lab_submissions",
                    ["assignment_id"])
    op.create_index("ix_lab_submissions_user_recent", "lab_submissions",
                    ["user_id", sa.literal_column("updated_at DESC")])
    op.create_check_constraint(op.f("ck_lab_submissions_current_step_range"), "lab_submissions",
                               "current_step BETWEEN 1 AND 6")
    op.create_check_constraint(op.f("ck_lab_submissions_circuit_fidelity_range"),
                               "lab_submissions", "circuit_fidelity BETWEEN 0 AND 1")


def downgrade() -> None:
    # ---------- lab_submissions ----------
    op.drop_constraint(op.f("ck_lab_submissions_circuit_fidelity_range"), "lab_submissions",
                       type_="check")
    op.drop_constraint(op.f("ck_lab_submissions_current_step_range"), "lab_submissions",
                       type_="check")
    op.drop_index("ix_lab_submissions_user_recent", table_name="lab_submissions")
    op.drop_index(op.f("ix_lab_submissions_assignment_id"), table_name="lab_submissions")
    op.drop_constraint(op.f("uq_lab_submissions_lab_id_user_id"), "lab_submissions",
                       type_="unique")
    op.drop_constraint(op.f("fk_lab_submissions_lab_id_labs"), "lab_submissions",
                       type_="foreignkey")
    op.drop_constraint(op.f("fk_lab_submissions_assignment_id_lab_assignments"),
                       "lab_submissions", type_="foreignkey")
    op.execute("DELETE FROM lab_submissions WHERE assignment_id IS NULL")
    op.alter_column("lab_submissions", "assignment_id", existing_type=sa.UUID(), nullable=False)
    op.create_foreign_key(op.f("fk_lab_submissions_assignment_id_lab_assignments"),
                          "lab_submissions", "lab_assignments", ["assignment_id"], ["id"],
                          ondelete="CASCADE")
    op.create_unique_constraint(op.f("uq_lab_submissions_assignment_id_user_id"),
                                "lab_submissions", ["assignment_id", "user_id"])
    op.create_index(op.f("ix_lab_submissions_queue"), "lab_submissions",
                    ["status", "submitted_at"])
    for col in ("accepted_at", "circuit_fidelity", "current_step", "lab_id"):
        op.drop_column("lab_submissions", col)

    # ---------- quizzes ----------
    op.drop_constraint(op.f("ck_quizzes_one_owner"), "quizzes", type_="check")
    op.drop_constraint(op.f("fk_quizzes_lab_id_labs"), "quizzes", type_="foreignkey")
    op.drop_constraint(op.f("uq_quizzes_lab_id"), "quizzes", type_="unique")
    op.execute("DELETE FROM quizzes WHERE lesson_id IS NULL")
    op.alter_column("quizzes", "lesson_id", existing_type=sa.UUID(), nullable=False)
    op.drop_column("quizzes", "lab_id")

    # ---------- labs ----------
    op.drop_constraint(op.f("ck_labs_device_params"), "labs", type_="check")
    op.drop_constraint(op.f("ck_labs_min_fidelity_range"), "labs", type_="check")
    op.drop_constraint("fk_labs_demo_device_run_id_device_runs", "labs", type_="foreignkey")
    op.drop_constraint(op.f("fk_labs_reference_circuit_id_circuits"), "labs", type_="foreignkey")
    op.drop_index(op.f("ix_labs_demo_device_run_id"), table_name="labs")
    op.drop_index(op.f("ix_labs_reference_circuit_id"), table_name="labs")
    op.execute("UPDATE labs SET max_score = 0 WHERE max_score IS NULL")
    op.alter_column("labs", "max_score", existing_type=sa.SmallInteger(), nullable=False)
    for col in ("demo_device_run_id", "min_fidelity", "requires_device", "reference_circuit_id"):
        op.drop_column("labs", col)

    # ---------- таблицы Better Auth → прежние таблицы входа ----------
    op.drop_table("auth_jwks")
    op.drop_index(op.f("ix_auth_verifications_identifier"), table_name="auth_verifications")
    op.drop_table("auth_verifications")
    op.drop_index(op.f("ix_auth_sessions_user_id"), table_name="auth_sessions")
    op.drop_table("auth_sessions")

    user_status = postgresql.ENUM("pending", "active", "blocked", name="user_status")
    user_status.create(op.get_bind())
    token_purpose = postgresql.ENUM("verify_email", "reset_password", "invite",
                                    name="token_purpose")
    token_purpose.create(op.get_bind())

    op.create_table(
        "auth_sessions",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("ip", postgresql.INET(), nullable=True),
        sa.Column("expires_at", TS, nullable=False),
        sa.Column("revoked_at", TS, nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_auth_sessions_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_sessions")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_auth_sessions_token_hash")),
    )
    op.create_index(op.f("ix_auth_sessions_user_id"), "auth_sessions", ["user_id"])
    op.create_table(
        "auth_tokens",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("purpose", postgresql.ENUM(name="token_purpose", create_type=False),
                  nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False),
        sa.Column("expires_at", TS, nullable=False),
        sa.Column("used_at", TS, nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_auth_tokens_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_auth_tokens")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_auth_tokens_token_hash")),
    )
    op.create_index(op.f("ix_auth_tokens_user_id"), "auth_tokens", ["user_id"])

    # ---------- users ----------
    op.add_column("users", sa.Column("deleted_at", TS, nullable=True))
    op.add_column("users", sa.Column("last_login_at", TS, nullable=True))
    op.add_column("users", sa.Column("email_verified_at", TS, nullable=True))
    op.add_column("users", sa.Column(
        "status", postgresql.ENUM(name="user_status", create_type=False),
        server_default="pending", nullable=False,
    ))
    op.add_column("users", sa.Column("password_hash", sa.Text(), nullable=True))
    op.execute("""
        UPDATE users u SET
            password_hash = COALESCE(
                (SELECT a.password FROM auth_accounts a
                 WHERE a.user_id = u.id AND a.provider_id = 'credential'), '!'),
            email_verified_at = CASE WHEN u.email_verified THEN u.created_at END,
            status = (CASE WHEN u.banned_at IS NOT NULL THEN 'blocked'
                           WHEN u.email_verified THEN 'active'
                           ELSE 'pending' END)::user_status
    """)
    op.alter_column("users", "password_hash", nullable=False)
    op.drop_index(op.f("ix_auth_accounts_user_id"), table_name="auth_accounts")
    op.drop_table("auth_accounts")
    for col in ("banned_at", "lab_access", "image_url", "email_verified"):
        op.drop_column("users", col)
