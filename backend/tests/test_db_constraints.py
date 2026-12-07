"""Критерии приёмки ТЗ БД, раздел 10, п. 2: ограничения работают на уровне базы."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection


async def _insert(db: AsyncConnection, sql: str, **params: object) -> uuid.UUID:
    row = (await db.execute(text(sql + " RETURNING id"), params)).one()
    return row[0]  # type: ignore[no-any-return]


async def _user(db: AsyncConnection, email: str = "s@kaznu.kz") -> uuid.UUID:
    return await _insert(
        db,
        "INSERT INTO users (id, email, full_name) VALUES (gen_random_uuid(), :e, 'Тест')",
        e=email,
    )


async def _lesson(db: AsyncConnection) -> uuid.UUID:
    d = await _insert(
        db,
        "INSERT INTO disciplines (id, code, slug) VALUES (gen_random_uuid(), 'TEST 1', 'test-1')",
    )
    m = await _insert(
        db,
        "INSERT INTO modules (id, discipline_id, number) VALUES (gen_random_uuid(), :d, 1)",
        d=d,
    )
    return await _insert(
        db,
        "INSERT INTO lessons (id, module_id, discipline_id, number, slug) "
        "VALUES (gen_random_uuid(), :m, :d, 1, 'l1')",
        m=m,
        d=d,
    )


async def _step(
    db: AsyncConnection, lesson: uuid.UUID, kind: str = "theory", pos: int = 1
) -> uuid.UUID:
    return await _insert(
        db,
        "INSERT INTO lesson_steps (id, lesson_id, position, kind) "
        "VALUES (gen_random_uuid(), :l, :p, CAST(:k AS step_kind))",
        l=lesson,
        p=pos,
        k=kind,
    )


async def _expect_violation(db: AsyncConnection, sql: str, **params: object) -> None:
    """Выполняет запрос в точке сохранения и ждёт ошибку ограничения."""
    nested = await db.begin_nested()
    with pytest.raises((IntegrityError, DBAPIError)):
        await db.execute(text(sql), params)
    await nested.rollback()


async def test_email_unique_case_insensitive(db: AsyncConnection) -> None:
    await _user(db, "ConstraintTest@KazNU.kz")
    await _expect_violation(
        db,
        "INSERT INTO users (id, email, full_name) "
        "VALUES (gen_random_uuid(), 'constrainttest@kaznu.kz', 'Дубль')",
    )


async def test_device_slots_cannot_overlap(db: AsyncConnection) -> None:
    dev = await _insert(
        db,
        "INSERT INTO devices (id, name, model, qubits) "
        "VALUES (gen_random_uuid(), 'SpinQ constraint test', 'Gemini Mini', 2)",
    )
    slot = (
        "INSERT INTO device_slots (id, device_id, starts_at, ends_at) "
        "VALUES (gen_random_uuid(), :d, :s, :e)"
    )
    t0 = datetime(2026, 11, 20, 10, 0, tzinfo=timezone(timedelta(hours=5)))
    h = timedelta(hours=1)
    await db.execute(text(slot), {"d": dev, "s": t0, "e": t0 + h})
    await _expect_violation(db, slot, d=dev, s=t0 + h / 2, e=t0 + h * 1.5)
    # Соседний слот без пересечения разрешён.
    await db.execute(text(slot), {"d": dev, "s": t0 + h, "e": t0 + 2 * h})


async def test_question_has_one_correct_option(db: AsyncConnection) -> None:
    lesson = await _lesson(db)
    quiz = await _insert(
        db,
        "INSERT INTO quizzes (id, lesson_id, is_control) VALUES (gen_random_uuid(), :l, true)",
        l=lesson,
    )
    q = await _insert(
        db,
        "INSERT INTO quiz_questions (id, quiz_id, position) VALUES (gen_random_uuid(), :q, 1)",
        q=quiz,
    )
    opt = (
        "INSERT INTO quiz_options (id, question_id, position, is_correct) "
        "VALUES (gen_random_uuid(), :q, :p, :c)"
    )
    await db.execute(text(opt), {"q": q, "p": 1, "c": True})
    await db.execute(text(opt), {"q": q, "p": 2, "c": False})
    await _expect_violation(db, opt, q=q, p=3, c=True)


@pytest.mark.parametrize(
    ("block_type", "extra"),
    [
        ("formula", ""),  # формула без TeX
        ("figure", ""),  # рисунок без файла и alt
        ("table", ""),  # таблица без text
        ("callout", ", text"),  # callout без вида
        ("heading", ", text"),  # заголовок без уровня и anchor
    ],
)
async def test_block_requires_fields_of_its_type(
    db: AsyncConnection, block_type: str, extra: str
) -> None:
    lesson = await _lesson(db)
    step = await _step(db, lesson)
    cols = "id, lesson_id, step_id, locale, position, type" + extra
    vals = "gen_random_uuid(), :l, :s, 'ru', 1, :t" + (", 'текст'" if extra else "")
    await _expect_violation(
        db, f"INSERT INTO lesson_blocks ({cols}) VALUES ({vals})", l=lesson, s=step, t=block_type
    )
    # тот же блок с нужным полем проходит — значит, мешало именно оно
    await db.execute(
        text(
            "INSERT INTO lesson_blocks (id, lesson_id, step_id, locale, position, type, text) "
            "VALUES (gen_random_uuid(), :l, :s, 'ru', 1, 'paragraph', 'ок')"
        ),
        {"l": lesson, "s": step},
    )


async def test_used_file_and_term_cannot_be_deleted(db: AsyncConnection) -> None:
    lesson = await _lesson(db)
    f = await _insert(
        db,
        "INSERT INTO files (id, bucket, object_key, filename, mime_type, size_bytes) "
        "VALUES (gen_random_uuid(), 'quantum', 'a/b.png', 'b.png', 'image/png', 10)",
    )
    await db.execute(
        text(
            "INSERT INTO lesson_blocks "
            "(id, lesson_id, step_id, locale, position, type, file_id, alt) "
            "VALUES (gen_random_uuid(), :l, :s, 'ru', 1, 'figure', :f, 'Сфера Блоха')"
        ),
        {"l": lesson, "s": await _step(db, lesson), "f": f},
    )
    await _expect_violation(db, "DELETE FROM files WHERE id = :f", f=f)

    term = await _insert(
        db, "INSERT INTO terms (id, slug) VALUES (gen_random_uuid(), 'test-term-qubit')"
    )
    await db.execute(
        text("INSERT INTO lesson_terms (lesson_id, term_id) VALUES (:l, :t)"),
        {"l": lesson, "t": term},
    )
    await _expect_violation(db, "DELETE FROM terms WHERE id = :t", t=term)


async def test_block_cannot_go_to_other_lesson_step(db: AsyncConnection) -> None:
    """Составной FK (step_id, lesson_id): блок нельзя положить в шаг чужого занятия."""
    lesson = await _lesson(db)
    other = await _insert(
        db,
        "INSERT INTO lessons (id, module_id, discipline_id, number, slug) "
        "SELECT gen_random_uuid(), module_id, discipline_id, 2, 'l2' FROM lessons WHERE id = :l",
        l=lesson,
    )
    step = await _step(db, other)
    await _expect_violation(
        db,
        "INSERT INTO lesson_blocks (id, lesson_id, step_id, locale, position, type, text) "
        "VALUES (gen_random_uuid(), :l, :s, 'ru', 1, 'paragraph', 'x')",
        l=lesson,
        s=step,
    )


async def test_step_question_owner_and_lesson_quiz_control(db: AsyncConnection) -> None:
    """Вопрос — у теста (с номером) или у шага (без номера), не у обоих; у шага один вопрос.
    Тест занятия — только контрольный."""
    lesson = await _lesson(db)
    step = await _step(db, lesson, "question")
    await _expect_violation(
        db, "INSERT INTO quizzes (id, lesson_id) VALUES (gen_random_uuid(), :l)", l=lesson
    )
    quiz = await _insert(
        db,
        "INSERT INTO quizzes (id, lesson_id, is_control) VALUES (gen_random_uuid(), :l, true)",
        l=lesson,
    )
    q = (
        "INSERT INTO quiz_questions (id, quiz_id, step_id, position) "
        "VALUES (gen_random_uuid(), :q, :s, :p)"
    )
    await _expect_violation(db, q, q=quiz, s=step, p=1)
    await _expect_violation(db, q, q=None, s=None, p=None)
    await _expect_violation(db, q, q=None, s=step, p=1)
    await db.execute(text(q), {"q": None, "s": step, "p": None})
    await _expect_violation(db, q, q=None, s=step, p=None)
    # позиция шага уникальна в занятии (проверка отложена до конца транзакции)
    await db.execute(text("SET CONSTRAINTS uq_lesson_steps_position IMMEDIATE"))
    await _expect_violation(
        db,
        "INSERT INTO lesson_steps (id, lesson_id, position, kind) "
        "VALUES (gen_random_uuid(), :l, 1, 'theory')",
        l=lesson,
    )


async def test_translation_locale_is_checked(db: AsyncConnection) -> None:
    lesson = await _lesson(db)
    await _expect_violation(
        db,
        "INSERT INTO lesson_translations (lesson_id, locale, title) VALUES (:l, 'de', 'X')",
        l=lesson,
    )


async def test_quiz_belongs_to_exactly_one_owner(db: AsyncConnection) -> None:
    """Тест принадлежит занятию или лабораторной — не обоим и не никому."""
    lesson = await _lesson(db)
    await _expect_violation(db, "INSERT INTO quizzes (id) VALUES (gen_random_uuid())")
    lab = await _lab(db)
    await _expect_violation(
        db,
        "INSERT INTO quizzes (id, lesson_id, lab_id) VALUES (gen_random_uuid(), :l, :b)",
        l=lesson,
        b=lab,
    )
    await db.execute(
        text("INSERT INTO quizzes (id, lab_id) VALUES (gen_random_uuid(), :b)"), {"b": lab}
    )


async def test_login_method_is_unique(db: AsyncConnection) -> None:
    u1 = await _user(db, "acc-1@example.com")
    u2 = await _user(db, "acc-2@example.com")
    acc = (
        "INSERT INTO auth_accounts (id, user_id, provider_id, account_id) "
        "VALUES (gen_random_uuid(), :u, 'github', '12345')"
    )
    await db.execute(text(acc), {"u": u1})
    await _expect_violation(db, acc, u=u2)


async def test_one_submission_per_lab_and_user(db: AsyncConnection) -> None:
    lab = await _lab(db)
    user = await _user(db, "lab-user@example.com")
    sub = "INSERT INTO lab_submissions (id, lab_id, user_id) VALUES (gen_random_uuid(), :b, :u)"
    await db.execute(text(sub), {"b": lab, "u": user})
    await _expect_violation(db, sub, b=lab, u=user)


async def test_simulator_lab_has_no_device_params(db: AsyncConnection) -> None:
    lab = await _lab(db)
    await _expect_violation(
        db, "UPDATE labs SET requires_device = false, min_fidelity = 0.8 WHERE id = :b", b=lab
    )


async def _lab(db: AsyncConnection) -> uuid.UUID:
    owner = await _user(db, f"lab-owner-{uuid.uuid4().hex[:6]}@example.com")
    d = await _insert(
        db,
        "INSERT INTO disciplines (id, code, slug) VALUES (gen_random_uuid(), :c, :s)",
        c=f"LAB {uuid.uuid4().hex[:6]}",
        s=f"lab-{uuid.uuid4().hex[:6]}",
    )
    circuit = await _insert(
        db,
        "INSERT INTO circuits (id, owner_id, title, num_qubits, definition) "
        "VALUES (gen_random_uuid(), :o, 'Белл', 2, '{}')",
        o=owner,
    )
    return await _insert(
        db,
        "INSERT INTO labs (id, discipline_id, number, reference_circuit_id) "
        "VALUES (gen_random_uuid(), :d, 1, :c)",
        d=d,
        c=circuit,
    )


async def test_course_permission_only_for_teacher_and_admin(db: AsyncConnection) -> None:
    await _expect_violation(
        db,
        "INSERT INTO users (id, email, full_name, can_create_courses) "
        "VALUES (gen_random_uuid(), 'perm-student@kaznu.kz', 'Тест', true)",
    )
    await _insert(
        db,
        "INSERT INTO users (id, email, full_name, role, can_create_courses, course_limit) "
        "VALUES (gen_random_uuid(), 'perm-teacher@kaznu.kz', 'Тест', 'teacher', true, 2)",
    )


async def test_course_limit_is_positive(db: AsyncConnection) -> None:
    await _expect_violation(
        db,
        "INSERT INTO users (id, email, full_name, role, course_limit) "
        "VALUES (gen_random_uuid(), 'limit-zero@kaznu.kz', 'Тест', 'teacher', 0)",
    )


async def test_only_draft_course_can_be_on_review(db: AsyncConnection) -> None:
    await _expect_violation(
        db,
        "INSERT INTO disciplines (id, code, slug, status, review_requested_at) "
        "VALUES (gen_random_uuid(), 'REV 1', 'rev-1', 'published', now())",
    )
    await _insert(
        db,
        "INSERT INTO disciplines (id, code, slug, review_requested_at) "
        "VALUES (gen_random_uuid(), 'REV 2', 'rev-2', now())",
    )
