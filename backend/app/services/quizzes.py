"""Тесты и вопросы шагов: редактирование (администратор) и ответы пользователя
(ТЗ бэкенда, 7.4 и 8; БД, 4.4).

Правила:
- вопрос, на который уже отвечали, не удаляется, а скрывается (is_hidden) — иначе пропадёт
  история попыток; если у такого вопроса меняются варианты или верный ответ, старый вопрос
  скрывается и создаётся новый;
- в прогресс идёт лучшая завершённая попытка, число попыток не ограничено;
- верный вариант пользователь узнаёт только в ответе на свой ответ; в контрольном задании —
  только после того, как задание сдано (ТЗ бэкенда, 7.4);
- короткий ответ сверяется со списком допустимых после нормализации (normalize_answer);
- вопрос шага (БД 1.5) — те же таблицы вопросов, вариантов и допустимых ответов, владелец —
  шаг, а не тест; это самопроверка, поэтому при смене вариантов вопрос просто пересоздаётся.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Literal

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import (
    Quiz,
    QuizAcceptedAnswer,
    QuizAnswer,
    QuizAttempt,
    QuizOption,
    QuizOptionTranslation,
    QuizQuestion,
    QuizQuestionTranslation,
)

LANGS = ("kk", "ru", "en")
Kind = Literal["single", "text"]


def normalize_answer(value: str) -> str:
    """Короткий ответ для сравнения: регистр, лишние пробелы, «ё» = «е»,
    в числах запятая = точка и .64 = 0.64 = 0.640."""
    s = " ".join(value.strip().lower().replace("ё", "е").split())
    try:
        d = Decimal(s.replace(",", ".").replace(" ", ""))
    except InvalidOperation:
        return s
    if not d.is_finite():
        return s
    out = format(d.normalize(), "f")
    return "0" if out in ("-0", "") else out


def _texts(rows: dict[str, str]) -> dict[str, str]:
    return {loc: rows.get(loc, "") for loc in LANGS}


def _pick(rows: dict[str, str], locale: str) -> str:
    return rows.get(locale) or rows.get("ru") or ""


# ---------- чтение ----------


@dataclass
class QuestionData:
    id: uuid.UUID
    position: int
    hidden: bool
    kind: str = "single"
    prompts: dict[str, str] = field(default_factory=dict)
    explanations: dict[str, str] = field(default_factory=dict)
    options: list[tuple[uuid.UUID, bool, dict[str, str]]] = field(default_factory=list)
    # допустимые короткие ответы: (текст, язык или None — любой)
    accepted: list[tuple[str, str | None]] = field(default_factory=list)

    def accepts(self, text: str, locale: str) -> bool:
        given = normalize_answer(text)
        return bool(given) and any(
            normalize_answer(t) == given for t, loc in self.accepted if loc in (None, locale)
        )


async def load_questions(
    session: AsyncSession, quiz_id: uuid.UUID, include_hidden: bool = False
) -> list[QuestionData]:
    stmt = sa.select(QuizQuestion).where(QuizQuestion.quiz_id == quiz_id)
    if not include_hidden:
        stmt = stmt.where(QuizQuestion.is_hidden.is_(False))
    return await _load(session, list(await session.scalars(stmt.order_by(QuizQuestion.position))))


async def load_step_questions(
    session: AsyncSession, step_ids: list[uuid.UUID]
) -> dict[uuid.UUID, QuestionData]:
    """Вопросы шагов: шаг → вопрос."""
    if not step_ids:
        return {}
    rows = list(
        await session.scalars(sa.select(QuizQuestion).where(QuizQuestion.step_id.in_(step_ids)))
    )
    owner = {q.id: q.step_id for q in rows}
    return {owner[q.id]: q for q in await _load(session, rows) if owner[q.id] is not None}  # type: ignore[misc]


async def _load(session: AsyncSession, questions: list[QuizQuestion]) -> list[QuestionData]:
    ids = [q.id for q in questions]
    if not ids:
        return []
    out = {q.id: QuestionData(q.id, q.position or 0, q.is_hidden, q.kind) for q in questions}
    for t in await session.scalars(
        sa.select(QuizQuestionTranslation).where(QuizQuestionTranslation.question_id.in_(ids))
    ):
        out[t.question_id].prompts[t.locale] = t.prompt
        out[t.question_id].explanations[t.locale] = t.explanation
    options = list(
        await session.scalars(
            sa.select(QuizOption)
            .where(QuizOption.question_id.in_(ids))
            .order_by(QuizOption.question_id, QuizOption.position)
        )
    )
    otexts: dict[uuid.UUID, dict[str, str]] = defaultdict(dict)
    if options:
        for ot in await session.scalars(
            sa.select(QuizOptionTranslation).where(
                QuizOptionTranslation.option_id.in_([o.id for o in options])
            )
        ):
            otexts[ot.option_id][ot.locale] = ot.text
    for o in options:
        out[o.question_id].options.append((o.id, o.is_correct, otexts[o.id]))
    for a in await session.scalars(
        sa.select(QuizAcceptedAnswer)
        .where(QuizAcceptedAnswer.question_id.in_(ids))
        .order_by(QuizAcceptedAnswer.question_id, QuizAcceptedAnswer.text)
    ):
        out[a.question_id].accepted.append((a.text, a.locale))
    return [out[i] for i in ids]


async def visible_quiz_id(session: AsyncSession, lesson_id: uuid.UUID) -> uuid.UUID | None:
    """Тест занятия, если в нём есть хотя бы один видимый вопрос."""
    return await session.scalar(
        sa.select(Quiz.id)
        .join(QuizQuestion, QuizQuestion.quiz_id == Quiz.id)
        .where(Quiz.lesson_id == lesson_id, QuizQuestion.is_hidden.is_(False))
        .limit(1)
    )


def question_editor_out(q: QuestionData) -> dict[str, Any]:
    return {
        "id": str(q.id),
        "kind": q.kind,
        "accepted": [{"text": t, "locale": loc} for t, loc in q.accepted],
        "prompts": _texts(q.prompts),
        # объяснение без перевода хранится русским (поле обязательно) — в редакторе пусто
        "explanations": {
            loc: "" if loc != "ru" and v == q.explanations.get("ru") else v
            for loc, v in _texts(q.explanations).items()
        },
        "options": [{"id": str(oid), "texts": _texts(t)} for oid, _, t in q.options],
        "correct": next((i for i, (_, ok, _) in enumerate(q.options) if ok), 0),
    }


def editor_out(
    quiz: Quiz | None, questions: list[QuestionData], titles: dict[str, str] | None = None
) -> dict[str, Any]:
    return {
        "id": str(quiz.id) if quiz else None,
        "pass_ratio": float(quiz.pass_ratio) if quiz else 0.6,
        "is_control": bool(quiz.is_control) if quiz else False,
        "titles": _texts(titles or {}),
        "questions": [question_editor_out(q) for q in questions],
    }


# ---------- редактирование ----------


@dataclass
class OptionIn:
    id: uuid.UUID | None
    texts: dict[str, str]


@dataclass
class QuestionIn:
    id: uuid.UUID | None
    prompts: dict[str, str]
    explanations: dict[str, str]
    options: list[OptionIn]
    correct: int
    kind: Kind = "single"
    accepted: list[tuple[str, str | None]] = field(default_factory=list)

    def accepted_clean(self) -> list[tuple[str, str | None]]:
        """Без пустых и повторов (повтор — тот же нормализованный текст на том же языке)."""
        seen: set[tuple[str, str | None]] = set()
        out = []
        for text, loc in self.accepted:
            t = " ".join(text.split())
            key = (normalize_answer(t), loc)
            if t and key not in seen:
                seen.add(key)
                out.append((t, loc))
        return out


def validate(questions: list[QuestionIn]) -> list[dict[str, Any]]:
    """Русские тексты обязательны: вопрос и объяснение; у выбора варианта — каждый вариант
    и 2–6 вариантов, у короткого ответа — хотя бы один допустимый ответ."""
    errors: list[dict[str, Any]] = []
    for i, q in enumerate(questions):
        if not q.prompts.get("ru", "").strip():
            errors.append({"field": f"questions.{i}.prompt", "code": "required"})
        if not q.explanations.get("ru", "").strip():
            errors.append({"field": f"questions.{i}.explanation", "code": "required"})
        if q.kind == "text":
            if not q.accepted_clean():
                errors.append({"field": f"questions.{i}.accepted", "code": "acceptedRequired"})
            continue
        if not 2 <= len(q.options) <= 6:
            errors.append({"field": f"questions.{i}.options", "code": "optionsCount"})
        for k, o in enumerate(q.options):
            if not o.texts.get("ru", "").strip():
                errors.append({"field": f"questions.{i}.options.{k}", "code": "required"})
        if not 0 <= q.correct < len(q.options):
            errors.append({"field": f"questions.{i}.correct", "code": "required"})
    return errors


async def _answered(session: AsyncSession, question_ids: list[uuid.UUID]) -> set[uuid.UUID]:
    if not question_ids:
        return set()
    rows = await session.scalars(
        sa.select(QuizAnswer.question_id).where(QuizAnswer.question_id.in_(question_ids)).distinct()
    )
    return set(rows.all())


async def _upsert(
    session: AsyncSession, model: Any, pk: tuple[uuid.UUID, str], values: dict[str, str] | None
) -> None:
    """Перевод: значения есть — записать, нет — удалить (перевода на этом языке нет)."""
    row = await session.get(model, pk)
    if values is None:
        if row is not None:
            await session.delete(row)
    elif row is None:
        key = "question_id" if model is QuizQuestionTranslation else "option_id"
        session.add(model(**{key: pk[0], "locale": pk[1], **values}))
    else:
        for k, v in values.items():
            setattr(row, k, v)


def _put_texts(session: AsyncSession, q_id: uuid.UUID, q: QuestionIn) -> None:
    for loc in LANGS:
        prompt = q.prompts.get(loc, "").strip()
        if prompt:
            # объяснение на языке без перевода берётся русское — чтобы не было пустого
            explanation = q.explanations.get(loc, "").strip() or q.explanations["ru"].strip()
            session.add(
                QuizQuestionTranslation(
                    question_id=q_id, locale=loc, prompt=prompt, explanation=explanation
                )
            )


async def _add_question(
    session: AsyncSession,
    q: QuestionIn,
    *,
    quiz_id: uuid.UUID | None = None,
    pos: int | None = None,
    step_id: uuid.UUID | None = None,
) -> None:
    qid = uuid7()
    session.add(QuizQuestion(id=qid, quiz_id=quiz_id, position=pos, step_id=step_id, kind=q.kind))
    # связей в моделях нет — порядок вставки задаём сами: вопрос раньше вариантов
    await session.flush()
    _put_texts(session, qid, q)
    if q.kind == "text":
        for text, loc in q.accepted_clean():
            session.add(QuizAcceptedAnswer(question_id=qid, text=text, locale=loc))
        return
    oids = [uuid7() for _ in q.options]
    for k, oid in enumerate(oids):
        session.add(QuizOption(id=oid, question_id=qid, position=k + 1, is_correct=k == q.correct))
    await session.flush()
    for oid, o in zip(oids, q.options, strict=True):
        for loc in LANGS:
            text = o.texts.get(loc, "").strip()
            if text:
                session.add(QuizOptionTranslation(option_id=oid, locale=loc, text=text))


async def replace_questions(session: AsyncSession, quiz: Quiz, questions: list[QuestionIn]) -> None:
    errors = validate(questions)
    if errors:
        raise AppError(422, "QUIZ_INVALID", "Quiz is invalid", errors=errors)
    existing = {q.id: q for q in await load_questions(session, quiz.id, include_hidden=True)}
    answered = await _answered(session, list(existing))

    # позиции уникальны и проверяются сразу: сначала все — во временные отрицательные
    rows = {
        r.id: r
        for r in await session.scalars(
            sa.select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id)
        )
    }
    for n, r in enumerate(rows.values(), start=1):
        r.position = -n
    await session.flush()

    kept: set[uuid.UUID] = set()
    pos = 0
    for q in questions:
        pos += 1
        old = existing.get(q.id) if q.id else None
        if old is not None:
            if q.kind != old.kind:
                same_shape = False
            elif q.kind == "text":
                same_shape = {(normalize_answer(t), loc) for t, loc in q.accepted_clean()} == {
                    (normalize_answer(t), loc) for t, loc in old.accepted
                }
            else:
                same_shape = [o.id for o in q.options] == [oid for oid, _, _ in old.options] and (
                    old.options[q.correct][1] if q.correct < len(old.options) else False
                )
            if old.id not in answered or same_shape:
                if old.id in answered:
                    # история ответов сохраняется: меняются только тексты
                    row = rows[old.id]
                    row.position = pos
                    row.is_hidden = False
                    for loc in LANGS:
                        prompt = q.prompts.get(loc, "").strip()
                        expl = q.explanations.get(loc, "").strip() or q.explanations["ru"].strip()
                        await _upsert(
                            session,
                            QuizQuestionTranslation,
                            (old.id, loc),
                            {"prompt": prompt, "explanation": expl} if prompt else None,
                        )
                    for (oid, _, _), o in zip(old.options, q.options, strict=True):
                        for loc in LANGS:
                            text = o.texts.get(loc, "").strip()
                            await _upsert(
                                session,
                                QuizOptionTranslation,
                                (oid, loc),
                                {"text": text} if text else None,
                            )
                    kept.add(old.id)
                    continue
        await _add_question(session, q, quiz_id=quiz.id, pos=pos)

    # остальные старые: с ответами — скрыть в конце списка, без ответов — удалить
    tail = 1000
    for qid, row in rows.items():
        if qid in kept:
            continue
        if qid in answered:
            tail += 1
            row.position = tail
            row.is_hidden = True
        else:
            await session.delete(row)
    await session.flush()


async def replace_step_question(session: AsyncSession, step_id: uuid.UUID, q: QuestionIn) -> None:
    """Вопрос шага. Тот же вид и те же варианты — меняются тексты и верный ответ (ответы
    пользователей остаются); иначе вопрос пересоздаётся, ответы по вариантам уходят с ним."""
    errors = [
        {**e, "field": e["field"].replace("questions.0.", "question.")} for e in validate([q])
    ]
    if errors:
        raise AppError(422, "QUIZ_INVALID", "Question is invalid", errors=errors)
    old = (await load_step_questions(session, [step_id])).get(step_id)
    same = (
        old is not None
        and old.kind == q.kind
        and (q.kind == "text" or [o.id for o in q.options] == [oid for oid, _, _ in old.options])
    )
    if old is None or not same:
        if old is not None:
            await session.execute(sa.delete(QuizQuestion).where(QuizQuestion.id == old.id))
        await _add_question(session, q, step_id=step_id)
        await session.flush()
        return
    assert old is not None
    await session.execute(
        sa.delete(QuizQuestionTranslation).where(QuizQuestionTranslation.question_id == old.id)
    )
    await session.flush()
    _put_texts(session, old.id, q)
    if q.kind == "text":
        await session.execute(
            sa.delete(QuizAcceptedAnswer).where(QuizAcceptedAnswer.question_id == old.id)
        )
        for text, loc in q.accepted_clean():
            session.add(QuizAcceptedAnswer(question_id=old.id, text=text, locale=loc))
    else:
        # верный вариант ровно один (частичный уникальный индекс) — сначала снять старый
        options = {
            o.id: o
            for o in await session.scalars(
                sa.select(QuizOption).where(QuizOption.question_id == old.id)
            )
        }
        for o in options.values():
            o.is_correct = False
        await session.flush()
        for k, (oid, _, _) in enumerate(old.options):
            options[oid].is_correct = k == q.correct
        for (oid, _, _), o_in in zip(old.options, q.options, strict=True):
            for loc in LANGS:
                text = o_in.texts.get(loc, "").strip()
                await _upsert(
                    session, QuizOptionTranslation, (oid, loc), {"text": text} if text else None
                )
    await session.flush()


def check(q: QuestionData, option_id: uuid.UUID | None, text: str | None, locale: str) -> bool:
    """Верен ли ответ: вариант (single) или короткий текст (text)."""
    if q.kind == "text":
        if text is None or not text.strip():
            raise AppError(422, "VALIDATION_ERROR", "Answer text is required")
        return q.accepts(text, locale)
    option = next((ok for oid, ok, _ in q.options if oid == option_id), None)
    if option is None:
        raise AppError(422, "VALIDATION_ERROR", "Option does not belong to the question")
    return option


# ---------- попытки ----------


def reveal_out(q: QuestionData, locale: str, reveal: bool) -> dict[str, Any]:
    """Верный ответ и объяснение — в самопроверке сразу, в контрольном — после сдачи."""
    if not reveal:
        return {"correct_option_id": None, "accepted": None, "explanation": None}
    correct = next((oid for oid, ok, _ in q.options if ok), None)
    return {
        "correct_option_id": str(correct) if correct else None,
        "accepted": [t for t, loc in q.accepted if loc in (None, locale)]
        if q.kind == "text"
        else None,
        "explanation": _pick(q.explanations, locale),
    }


def attempt_out(
    attempt: QuizAttempt,
    questions: list[QuestionData],
    answers: dict[uuid.UUID, QuizAnswer],
    locale: str,
    reveal: bool = True,
) -> dict[str, Any]:
    def answer_out(q: QuestionData) -> dict[str, Any] | None:
        a = answers.get(q.id)
        if a is None:
            return None
        return {
            "option_id": str(a.option_id) if a.option_id else None,
            "text": a.text_answer,
            # верно/неверно и разбор — только когда задание сдано
            "is_correct": a.is_correct if reveal else None,
            **reveal_out(q, locale, reveal),
        }

    return {
        "id": str(attempt.id),
        "quiz_id": str(attempt.quiz_id),
        "finished": attempt.finished_at is not None,
        "score": attempt.score,
        "max_score": attempt.max_score,
        "questions": [
            {
                "id": str(q.id),
                "kind": q.kind,
                "prompt": _pick(q.prompts, locale),
                "options": [{"id": str(oid), "text": _pick(t, locale)} for oid, _, t in q.options],
                "answer": answer_out(q),
            }
            for q in questions
        ],
    }


async def answers_of(session: AsyncSession, attempt_id: uuid.UUID) -> dict[uuid.UUID, QuizAnswer]:
    rows = await session.scalars(sa.select(QuizAnswer).where(QuizAnswer.attempt_id == attempt_id))
    return {a.question_id: a for a in rows}


async def questions_for_attempt(session: AsyncSession, attempt: QuizAttempt) -> list[QuestionData]:
    """Незавершённая попытка — видимые вопросы и уже отвеченные; завершённая — только отвеченные."""
    answered = set((await answers_of(session, attempt.id)).keys())
    return [
        q
        for q in await load_questions(session, attempt.quiz_id, include_hidden=True)
        if q.id in answered or (not q.hidden and attempt.finished_at is None)
    ]


async def answer(
    session: AsyncSession,
    attempt: QuizAttempt,
    question_id: uuid.UUID,
    option_id: uuid.UUID | None,
    text: str | None,
    locale: str,
) -> tuple[QuizAnswer, QuestionData]:
    if attempt.finished_at is not None:
        raise AppError(409, "QUIZ_ALREADY_FINISHED", "Attempt is finished")
    questions = {q.id: q for q in await load_questions(session, attempt.quiz_id)}
    q = questions.get(question_id)
    if q is None:
        raise AppError(404, "NOT_FOUND", "Question not found")
    if await session.get(QuizAnswer, (attempt.id, question_id)):
        raise AppError(409, "QUESTION_ALREADY_ANSWERED", "Answer cannot be changed")
    if q.kind == "text":
        if text is None or not text.strip():
            raise AppError(422, "VALIDATION_ERROR", "Answer text is required")
        a = QuizAnswer(
            attempt_id=attempt.id,
            question_id=question_id,
            text_answer=" ".join(text.split())[:100],
            is_correct=q.accepts(text, locale),
        )
        session.add(a)
        await session.flush()
        return a, q
    option = next(((oid, ok) for oid, ok, _ in q.options if oid == option_id), None)
    if option is None:
        raise AppError(422, "VALIDATION_ERROR", "Option does not belong to the question")
    a = QuizAnswer(
        attempt_id=attempt.id, question_id=question_id, option_id=option_id, is_correct=option[1]
    )
    session.add(a)
    await session.flush()
    return a, q


async def finish(session: AsyncSession, attempt: QuizAttempt) -> None:
    if attempt.finished_at is not None:
        raise AppError(409, "QUIZ_ALREADY_FINISHED", "Attempt is finished")
    questions = await questions_for_attempt(session, attempt)
    answers = await answers_of(session, attempt.id)
    attempt.score = sum(1 for a in answers.values() if a.is_correct)
    attempt.max_score = len(questions)
    attempt.finished_at = datetime.now(UTC)
    await session.flush()
