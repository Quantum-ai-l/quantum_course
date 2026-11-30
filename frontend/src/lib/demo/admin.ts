import type { Block } from "@/lib/admin/blocks";

/**
 * Демо-данные админки: исходные блоки занятий (lesson_blocks), пользователи и журнал действий.
 * Повторяют backend/app/seed.py. Правки в админке пока сохраняются в браузере.
 */

const QISKIT_H = `from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator

qc = QuantumCircuit(1, 1)
qc.h(0)
qc.measure(0, 0)

counts = AerSimulator().run(qc, shots=1024).result().get_counts()
print(counts)`;

const PENNYLANE_H = `import pennylane as qml

dev = qml.device("default.qubit", wires=1, shots=1024)

@qml.qnode(dev)
def circuit():
    qml.Hadamard(wires=0)
    return qml.counts()

print(circuit())`;

/** Блоки по номеру занятия курса qc101, язык ru (как _blocks_lesson_1/2 в сиде). */
export const LESSON_BLOCKS: Record<number, Block[]> = {
  1: [
    { id: "l1b1", type: "callout", kind: "goals", text: "Узнать, зачем нужны квантовые компьютеры\nПознакомиться с устройствами SpinQ" },
    { id: "l1b2", type: "heading", level: 2, text: "Введение", anchor: "intro" },
    { id: "l1b3", type: "paragraph", text: "Квантовый компьютер использует законы квантовой механики для обработки информации. Основной элемент — [[термин:qubit|кубит]]." },
    { id: "l1b4", type: "list", ordered: false, text: "Теория — объяснения и формулы\nСимулятор — конструктор схем\nУстройство SpinQ — лабораторные работы" },
  ],
  2: [
    { id: "l2b1", type: "callout", kind: "goals", text: "Понять, чем [[термин:qubit|кубит]] отличается от бита\nЗаписывать состояние кубита через [[термин:amplitude|амплитуды]]\nСвязать амплитуды с вероятностями [[термин:measurement|измерения]]" },
    { id: "l2b2", type: "heading", level: 2, text: "Теория", anchor: "theory" },
    { id: "l2b3", type: "paragraph", text: "Классический бит принимает одно из двух значений: 0 или 1. Кубит может находиться в [[термин:superposition|суперпозиции]] — комбинации состояний $|0\\rangle$ и $|1\\rangle$ с комплексными **амплитудами** $\\alpha$ и $\\beta$." },
    { id: "l2b4", type: "formula", tex: "|\\psi\\rangle = \\alpha|0\\rangle + \\beta|1\\rangle,\\quad |\\alpha|^2 + |\\beta|^2 = 1" },
    { id: "l2b5", type: "callout", kind: "analogy", text: "Представьте монету, которая вращается на столе: пока она крутится, нельзя сказать, орёл это или решка. Измерение — это момент, когда монета падает." },
    { id: "l2b6", type: "heading", level: 2, text: "Схема цепи", anchor: "circuit" },
    { id: "l2b7", type: "paragraph", text: "[[термин:hadamard-gate|Вентиль Адамара]] переводит $|0\\rangle$ в равную суперпозицию. При измерении 0 и 1 выпадают примерно поровну." },
    { id: "l2b8", type: "circuit", circuitId: "demo-hadamard" },
    { id: "l2b9", type: "heading", level: 2, text: "Код", anchor: "code" },
    { id: "l2b10", type: "code", qiskit: QISKIT_H, pennylane: PENNYLANE_H },
    { id: "l2b11", type: "callout", kind: "try", text: "Запустите код с `shots=10` и `shots=10000` — как меняется разброс результатов?\nУберите вентиль H — что покажет измерение?" },
    { id: "l2b12", type: "callout", kind: "remember", text: "Кубит описывается двумя амплитудами\nВероятность исхода равна квадрату модуля амплитуды\nИзмерение разрушает суперпозицию" },
  ],
};

export type DemoUser = {
  id: string;
  name: string;
  email: string;
  providers: string[];
  createdAt: string;
  labAccess: boolean;
  role: "admin" | "student";
  banned: boolean;
};

export const USERS: DemoUser[] = [
  { id: "u-admin", name: "Администратор", email: "admin@digitalem.kz", providers: ["credential"], createdAt: "2026-11-13T10:00:00+05:00", labAccess: true, role: "admin", banned: false },
  { id: "u-user", name: "Алия Касымова", email: "user@digitalem.kz", providers: ["credential"], createdAt: "2026-11-13T10:00:00+05:00", labAccess: true, role: "student", banned: false },
  { id: "u-user2", name: "Данияр Омаров", email: "user2@digitalem.kz", providers: ["credential"], createdAt: "2026-11-13T10:00:00+05:00", labAccess: false, role: "student", banned: false },
];

export type AuditEvent = { id: string; at: string; actor: string; action: string; entity: string; data?: string };

export const AUDIT: AuditEvent[] = [
  { id: "a1", at: "2026-11-14T12:05:00+05:00", actor: "Администратор", action: "publish_discipline", entity: "QC 101" },
  { id: "a2", at: "2026-11-14T11:40:00+05:00", actor: "Администратор", action: "edit_lesson", entity: "QC 101 · Занятие 2" },
  { id: "a3", at: "2026-11-13T16:20:00+05:00", actor: "Администратор", action: "grant_lab_access", entity: "Алия Касымова" },
  { id: "a4", at: "2026-11-13T15:00:00+05:00", actor: "Администратор", action: "edit_device", entity: "SpinQ Gemini Mini", data: "status: available" },
];
