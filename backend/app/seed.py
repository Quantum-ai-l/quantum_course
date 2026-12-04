"""Демо-данные: `make seed` / `.\\make.ps1 seed`.

Повторный запуск не дублирует данные: каждая сущность ищется по уникальному ключу.
Пароли демо-пользователей берутся из SEED_*_PASSWORD (.env), в коде их нет.
Пароль записывается в auth_accounts (способ входа `credential`) хешем argon2id —
Better Auth проверяет его так же, как пароль, заданный при регистрации.

Программа курса QC 101 здесь демонстрационная — настоящие тексты занятий
вносит администратор в редакторе дисциплины.
"""

import asyncio
import os
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from argon2 import PasswordHasher
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.ids import uuid7
from app.db.session import SessionLocal, engine
from app.models import (
    AuthAccount,
    Circuit,
    Device,
    DeviceRun,
    Discipline,
    DisciplineTranslation,
    Enrollment,
    Lab,
    LabTranslation,
    LearningOutcome,
    LearningOutcomeTranslation,
    Lesson,
    LessonBlock,
    LessonTerm,
    LessonTranslation,
    LibraryItem,
    Module,
    ModuleTranslation,
    Quiz,
    QuizOption,
    QuizOptionTranslation,
    QuizQuestion,
    QuizQuestionTranslation,
    Term,
    TermTranslation,
    User,
)
from app.models.common import (
    BlockType,
    CalloutKind,
    DeviceStatus,
    LibraryKind,
    PublishStatus,
    RunSource,
    UserRole,
)
from app.services.lessons import rebuild

NOW = datetime.now(UTC)


def _password(var: str) -> str:
    value = os.environ.get(var)
    if not value:
        raise SystemExit(f"seed: задайте {var} в .env")
    return value


async def get_or_create[M: Base](
    s: AsyncSession, cls: type[M], lookup: dict[str, Any], **values: Any
) -> M:
    found = (await s.execute(select(cls).filter_by(**lookup))).scalar_one_or_none()
    if found is not None:
        return found
    obj = cls(**lookup, **values)
    if hasattr(cls, "id") and "id" not in values:
        obj.id = uuid7()  # type: ignore[attr-defined]
    s.add(obj)
    await s.flush()
    return obj


# ---------- люди и устройства ----------

_hasher = PasswordHasher()  # argon2id, формат PHC — его же проверяет Better Auth


async def seed_people(s: AsyncSession) -> dict[str, User]:
    # (почта, имя, роль, доступ в лабораторию, переменная с паролем)
    people = {
        "admin": ("admin@digitalem.kz", "Администратор", UserRole.admin, True,
                  "SEED_ADMIN_PASSWORD"),
        "user": ("user@digitalem.kz", "Алия Касымова", UserRole.student, True,
                 "SEED_USER_PASSWORD"),
        "user2": ("user2@digitalem.kz", "Данияр Омаров", UserRole.student, False,
                  "SEED_USER_PASSWORD"),
    }
    users: dict[str, User] = {}
    for key, (email, name, role, lab_access, pw_var) in people.items():
        user = await get_or_create(
            s, User, {"email": email},
            full_name=name, role=role, lab_access=lab_access, email_verified=True,
        )
        await get_or_create(
            s, AuthAccount, {"provider_id": "credential", "account_id": str(user.id)},
            user_id=user.id, password=_hasher.hash(_password(pw_var)),
        )
        users[key] = user
    return users


async def seed_devices(s: AsyncSession) -> Device:
    # технология и температура — ключи, подписи на трёх языках во фронтенде (about.*)
    devices = {}
    for name, model, qubits, nuclei in (
        ("SpinQ Gemini Mini", "Gemini Mini", 2, "¹H, ³¹P"),
        ("SpinQ Triangulum", "Triangulum", 3, "¹H, ¹³C, ³¹P"),
    ):
        d = await get_or_create(
            s,
            Device,
            {"name": name},
            model=model,
            qubits=qubits,
            technology="nmr",
            status=DeviceStatus.available,
            location="Лаборатория квантовых вычислений",
            specs={"nuclei": nuclei, "temperature": "room"},
        )
        # повторный seed приводит старые записи к тем же ключам
        d.technology = "nmr"
        d.specs = {**d.specs, "nuclei": nuclei, "temperature": "room"}
        devices[name] = d
    return devices["SpinQ Gemini Mini"]


# ---------- курс QC 101 ----------

MODULES = [
    ("Математический аппарат и кубит", "Math foundations and the qubit"),
    ("Однокубитные вентили и фазовые сдвиги", "Single-qubit gates and phases"),
    ("Многокубитные системы и запутанность", "Multi-qubit systems and entanglement"),
    ("Практикум на квантовом компьютере SpinQ", "Practice on the SpinQ quantum computer"),
]

# (модуль, slug, длительность, название ru, название en)
LESSONS = [
    (1, "01-computing", 25, "Классические и квантовые вычисления", "Classical and quantum computing"),
    (1, "02-qubit", 25, "Что такое кубит", "What is a qubit"),
    (1, "03-bloch", 30, "Сфера Блоха и измерение", "The Bloch sphere and measurement"),
    (2, "04-linear-algebra", 30, "Линейная алгебра для кубита", "Linear algebra for a qubit"),
    (2, "05-single-gates", 30, "Однокубитные вентили и фазовые сдвиги", "Single-qubit gates and phase shifts"),
    (2, "06-rotations", 30, "Поворотные вентили RX, RY, RZ", "Rotation gates RX, RY, RZ"),
    (3, "07-multi-qubit", 30, "Многокубитные системы", "Multi-qubit systems"),
    (3, "08-entanglement", 35, "Запутанность и состояния Белла", "Entanglement and Bell states"),
    (3, "09-teleportation", 35, "Квантовая телепортация", "Quantum teleportation"),
    (3, "10-deutsch-jozsa", 35, "Алгоритм Дойча–Йожи", "The Deutsch–Jozsa algorithm"),
    (4, "11-grover", 40, "Алгоритм Гровера", "Grover's algorithm"),
    (4, "12-noise", 30, "Шум и декогеренция на реальных устройствах", "Noise and decoherence on real devices"),
    (4, "13-variational", 40, "Вариационные схемы и PennyLane", "Variational circuits and PennyLane"),
    (4, "14-qnn", 40, "Квантовые нейросети", "Quantum neural networks"),
]

TERMS = [
    ("qubit", "Кубит", "Qubit", "Наименьшая единица квантовой информации: может находиться в суперпозиции состояний |0⟩ и |1⟩."),
    ("superposition", "Суперпозиция", "Superposition", "Состояние кубита, которое является комбинацией базисных состояний с комплексными амплитудами."),
    ("amplitude", "Амплитуда", "Amplitude", "Комплексный коэффициент при базисном состоянии; квадрат её модуля равен вероятности исхода измерения."),
    ("bloch-sphere", "Сфера Блоха", "Bloch sphere", "Геометрическое представление чистого состояния одного кубита точкой на единичной сфере."),
    ("measurement", "Измерение", "Measurement", "Операция, которая переводит кубит в одно из базисных состояний с вероятностью, равной квадрату амплитуды."),
    ("hadamard-gate", "Вентиль Адамара", "Hadamard gate", "Однокубитный вентиль H, переводящий |0⟩ в равную суперпозицию (|0⟩ + |1⟩)/√2."),
    ("entanglement", "Запутанность", "Entanglement", "Связь кубитов, при которой состояние системы нельзя описать состояниями отдельных кубитов."),
    ("decoherence", "Декогеренция", "Decoherence", "Потеря квантовых свойств состояния из-за взаимодействия с окружающей средой."),
]

H_CIRCUIT = {
    "version": 1,
    "num_qubits": 1,
    "num_clbits": 1,
    "ops": [
        {"gate": "h", "targets": [0]},
        {"gate": "measure", "targets": [0], "clbits": [0]},
    ],
    "layout": {"columns": [[0], [1]]},
}

BELL_CIRCUIT = {
    "version": 1,
    "num_qubits": 2,
    "num_clbits": 2,
    "ops": [
        {"gate": "h", "targets": [0]},
        {"gate": "cx", "controls": [0], "targets": [1]},
        {"gate": "measure", "targets": [0, 1], "clbits": [0, 1]},
    ],
    "layout": {"columns": [[0], [1], [2]]},
}

QISKIT_H = """from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator

qc = QuantumCircuit(1, 1)
qc.h(0)
qc.measure(0, 0)

counts = AerSimulator().run(qc, shots=1024).result().get_counts()
print(counts)"""

PENNYLANE_H = """import pennylane as qml

dev = qml.device("default.qubit", wires=1, shots=1024)

@qml.qnode(dev)
def circuit():
    qml.Hadamard(wires=0)
    return qml.counts()

print(circuit())"""


def _blocks_lesson_2(circuit_id: uuid.UUID) -> list[dict[str, Any]]:
    return [
        {"type": BlockType.callout, "callout_kind": CalloutKind.goals,
         "text": "Понять, чем [[термин:qubit|кубит]] отличается от бита\n"
                 "Записывать состояние кубита через [[термин:amplitude|амплитуды]]\n"
                 "Связать амплитуды с вероятностями [[термин:measurement|измерения]]"},
        {"type": BlockType.heading, "heading_level": 2, "anchor": "theory", "text": "Теория"},
        {"type": BlockType.paragraph,
         "text": "Классический бит принимает одно из двух значений: 0 или 1. Кубит может находиться "
                 "в [[термин:superposition|суперпозиции]] — комбинации состояний $|0\\rangle$ и "
                 "$|1\\rangle$ с комплексными **амплитудами** $\\alpha$ и $\\beta$."},
        {"type": BlockType.formula, "tex": "|\\psi\\rangle = \\alpha|0\\rangle + \\beta|1\\rangle,"
                                           "\\quad |\\alpha|^2 + |\\beta|^2 = 1"},
        {"type": BlockType.callout, "callout_kind": CalloutKind.analogy,
         "text": "Представьте монету, которая вращается на столе: пока она крутится, нельзя сказать, "
                 "орёл это или решка. Измерение — это момент, когда монета падает."},
        {"type": BlockType.heading, "heading_level": 2, "anchor": "circuit", "text": "Схема цепи"},
        {"type": BlockType.paragraph,
         "text": "[[термин:hadamard-gate|Вентиль Адамара]] переводит $|0\\rangle$ в равную "
                 "суперпозицию. При измерении 0 и 1 выпадают примерно поровну."},
        {"type": BlockType.circuit, "circuit_id": circuit_id},
        {"type": BlockType.heading, "heading_level": 2, "anchor": "code", "text": "Код"},
        {"type": BlockType.code, "code_qiskit": QISKIT_H, "code_pennylane": PENNYLANE_H},
        {"type": BlockType.callout, "callout_kind": CalloutKind.try_,
         "text": "Запустите код с shots=10 и shots=10000 — как меняется разброс результатов?\n"
                 "Уберите вентиль H — что покажет измерение?"},
        {"type": BlockType.callout, "callout_kind": CalloutKind.remember,
         "text": "Кубит описывается двумя амплитудами\n"
                 "Вероятность исхода равна квадрату модуля амплитуды\n"
                 "Измерение разрушает суперпозицию"},
    ]


def _blocks_lesson_1() -> list[dict[str, Any]]:
    return [
        {"type": BlockType.callout, "callout_kind": CalloutKind.goals,
         "text": "Узнать, зачем нужны квантовые компьютеры\nПознакомиться с устройствами SpinQ"},
        {"type": BlockType.heading, "heading_level": 2, "anchor": "intro", "text": "Введение"},
        {"type": BlockType.paragraph,
         "text": "Квантовый компьютер использует законы квантовой механики для обработки "
                 "информации. Основной элемент — [[термин:qubit|кубит]]."},
        {"type": BlockType.list, "list_ordered": False,
         "text": "Теория — объяснения и формулы\nСимулятор — конструктор схем\n"
                 "Устройство SpinQ — лабораторные работы"},
    ]


async def _add_blocks(
    s: AsyncSession, lesson: Lesson, blocks: list[dict[str, Any]], term_ids: dict[str, uuid.UUID]
) -> None:
    for pos, b in enumerate(blocks, start=1):
        s.add(LessonBlock(id=uuid7(), lesson_id=lesson.id, locale="ru", position=pos, **b))
        for slug in term_ids:
            if f"[[термин:{slug}|" in (b.get("text") or ""):
                await get_or_create(
                    s, LessonTerm, {"lesson_id": lesson.id, "term_id": term_ids[slug]}
                )
    await s.flush()


async def _add_quiz(
    s: AsyncSession, quiz: Quiz, questions: list[tuple[str, str, list[str], int]]
) -> None:
    """Вопросы: (текст, объяснение, варианты, номер верного с нуля)."""
    s.add(quiz)
    await s.flush()
    for qpos, (prompt, expl, options, correct) in enumerate(questions, start=1):
        q = QuizQuestion(id=uuid7(), quiz_id=quiz.id, position=qpos)
        s.add(q)
        await s.flush()
        s.add(QuizQuestionTranslation(question_id=q.id, locale="ru", prompt=prompt,
                                      explanation=expl))
        for opos, text in enumerate(options):
            o = QuizOption(id=uuid7(), question_id=q.id, position=opos + 1,
                           is_correct=(opos == correct))
            s.add(o)
            await s.flush()
            s.add(QuizOptionTranslation(option_id=o.id, locale="ru", text=text))


async def seed_course(s: AsyncSession, users: dict[str, User], device: Device) -> None:
    existing = (
        await s.execute(select(Discipline).filter_by(code="QC 101"))
    ).scalar_one_or_none()
    if existing is not None:
        print("seed: курс QC 101 уже есть — пропускаю")
        return

    d = Discipline(
        id=uuid7(), code="QC 101", slug="qc101", credits=5, semester=1,
        status=PublishStatus.published, owner_id=users["admin"].id, published_at=NOW,
    )
    s.add(d)
    await s.flush()
    s.add_all([
        DisciplineTranslation(
            discipline_id=d.id, locale="ru",
            title="Основы квантовых вычислений: от кубита до квантовых нейросетей",
            summary="Вводный курс для бакалавров IT-факультета: теория, симулятор и "
                    "лабораторные работы на устройствах SpinQ.",
        ),
        DisciplineTranslation(
            discipline_id=d.id, locale="en",
            title="Quantum computing fundamentals: from a qubit to quantum neural networks",
        ),
        DisciplineTranslation(
            discipline_id=d.id, locale="kk",
            title="Кванттық есептеулер негіздері: кубиттен кванттық нейрондық желілерге дейін",
        ),
    ])
    # авторы курса пока не указываются — раздел «Авторы» на сайте остаётся пустым
    for pos, text in enumerate([
        "Описывать состояние кубита и многокубитной системы в нотации Дирака",
        "Строить квантовые схемы из стандартных вентилей",
        "Запускать схемы на симуляторе в Qiskit и PennyLane",
        "Выполнять эксперименты на устройстве SpinQ и сравнивать их с симуляцией",
        "Объяснять работу алгоритмов Дойча–Йожи и Гровера",
    ], start=1):
        o = LearningOutcome(id=uuid7(), discipline_id=d.id, position=pos)
        s.add(o)
        await s.flush()
        s.add(LearningOutcomeTranslation(outcome_id=o.id, locale="ru", text=text))

    modules: dict[int, Module] = {}
    for num, (ru, en) in enumerate(MODULES, start=1):
        m = Module(id=uuid7(), discipline_id=d.id, number=num)
        s.add(m)
        await s.flush()
        s.add_all([ModuleTranslation(module_id=m.id, locale="ru", title=ru),
                   ModuleTranslation(module_id=m.id, locale="en", title=en)])
        modules[num] = m

    lessons: dict[int, Lesson] = {}
    for num, (mod, slug, dur, ru, en) in enumerate(LESSONS, start=1):
        les = Lesson(
            id=uuid7(), module_id=modules[mod].id, discipline_id=d.id, number=num, slug=slug,
            duration_min=dur, is_preview=(num == 1), status=PublishStatus.published,
        )
        s.add(les)
        await s.flush()
        s.add_all([LessonTranslation(lesson_id=les.id, locale="ru", title=ru),
                   LessonTranslation(lesson_id=les.id, locale="en", title=en)])
        lessons[num] = les

    term_ids: dict[str, uuid.UUID] = {}
    for slug, ru, en, definition in TERMS:
        t = await get_or_create(s, Term, {"slug": slug})
        await get_or_create(s, TermTranslation, {"term_id": t.id, "locale": "ru"},
                            term=ru, definition=definition)
        await get_or_create(s, TermTranslation, {"term_id": t.id, "locale": "en"},
                            term=en, definition=definition)
        term_ids[slug] = t.id

    h_circuit = Circuit(id=uuid7(), owner_id=users["admin"].id, title="Вентиль Адамара",
                        num_qubits=1, definition=H_CIRCUIT, lesson_id=lessons[2].id,
                        is_template=True)
    bell = Circuit(id=uuid7(), owner_id=users["admin"].id, title="Состояние Белла",
                   num_qubits=2, definition=BELL_CIRCUIT, is_template=True)
    s.add_all([h_circuit, bell])
    await s.flush()

    await _add_blocks(s, lessons[1], _blocks_lesson_1(), term_ids)
    await _add_blocks(s, lessons[2], _blocks_lesson_2(h_circuit.id), term_ids)

    # Тест к занятию 2
    await _add_quiz(s, Quiz(id=uuid7(), lesson_id=lessons[2].id), [
        ("Кубит в состоянии 0.8|0⟩ + 0.6|1⟩. С какой вероятностью выпадет 0?",
         "Вероятность равна квадрату амплитуды: 0.8² = 0.64.",
         ["0.8", "0.64", "0.36", "0.6"], 1),
        ("Какой вентиль переводит |0⟩ в равную суперпозицию?",
         "Вентиль Адамара: H|0⟩ = (|0⟩ + |1⟩)/√2.",
         ["X", "Z", "H", "S"], 2),
        ("Что происходит с суперпозицией при измерении?",
         "Измерение переводит кубит в одно из базисных состояний.",
         ["Сохраняется", "Разрушается", "Усиливается", "Меняет фазу"], 1),
    ])

    # Лабораторная «Состояния Белла»: эталон — схема Белла, тест анализа,
    # эталонный запуск на настоящем SpinQ для пользователей без доступа в лабораторию
    demo_run = DeviceRun(
        id=uuid7(), device_id=device.id, user_id=users["admin"].id,
        circuit_snapshot=BELL_CIRCUIT, shots=1024,
        counts={"00": 479, "01": 35, "10": 30, "11": 480},
        source=RunSource.manual, ran_at=NOW - timedelta(days=3),
    )
    s.add(demo_run)
    await s.flush()
    lab = Lab(id=uuid7(), discipline_id=d.id, lesson_id=lessons[8].id, number=1,
              reference_circuit_id=bell.id, requires_device=True, min_qubits=2,
              min_fidelity=Decimal("0.80"), demo_device_run_id=demo_run.id,
              status=PublishStatus.published)
    s.add(lab)
    await s.flush()
    s.add(LabTranslation(
        lab_id=lab.id, locale="ru", title="Состояния Белла на двух кубитах",
        goal="Приготовить состояние Белла |Φ⁺⟩ на симуляторе и устройстве SpinQ и сравнить "
             "результаты.",
    ))
    await _add_quiz(s, Quiz(id=uuid7(), lab_id=lab.id), [
        ("Почему на устройстве SpinQ появляются исходы 01 и 10, которых нет на симуляторе?",
         "Настоящее устройство шумит: релаксация спинов и неточность импульсов дают "
         "небольшую вероятность «запрещённых» исходов.",
         ["Ошибка в схеме", "Шум устройства: релаксация и неточность импульсов",
          "Так работает вентиль CNOT", "Мало shots"], 1),
        ("Что показывает fidelity F = 0.93 между устройством и симулятором?",
         "F близка к 1: распределения почти совпадают, состояние Белла приготовлено "
         "с небольшими искажениями от шума.",
         ["Распределения почти совпадают", "Кубиты не запутаны",
          "Устройство неисправно", "Результат случайный"], 0),
    ])

    # Библиотека
    for pos, (kind, authors, title, source, year, url) in enumerate([
        (LibraryKind.textbook, "Nielsen M. A., Chuang I. L.",
         "Quantum Computation and Quantum Information", "Cambridge University Press", 2010, None),
        (LibraryKind.online, None, "Документация Qiskit", "IBM", None,
         "https://quantum.cloud.ibm.com/docs"),
        (LibraryKind.online, None, "Документация PennyLane", "Xanadu", None,
         "https://docs.pennylane.ai"),
        (LibraryKind.appendix, None, "Версии библиотек: qiskit 2.6.2, qiskit-aer 0.18.2, "
         "pennylane 0.45.1", None, None, None),
    ], start=1):
        s.add(LibraryItem(id=uuid7(), discipline_id=d.id, kind=kind, position=pos,
                          authors=authors, title=title, source=source, year=year, url=url))

    for key in ("user", "user2"):
        s.add(Enrollment(user_id=users[key].id, discipline_id=d.id))
    await s.flush()
    # собранное занятие (lesson_contents) — как после сохранения в редакторе
    for les in lessons.values():
        await rebuild(s, les.id, "ru")
    print("seed: курс QC 101 создан")


async def main() -> None:
    async with SessionLocal() as s, s.begin():
        users = await seed_people(s)
        device = await seed_devices(s)
        await seed_course(s, users, device)
    await engine.dispose()
    print("seed: готово")


if __name__ == "__main__":
    asyncio.run(main())
