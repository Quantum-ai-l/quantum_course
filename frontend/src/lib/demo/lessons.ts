/**
 * Демо-содержимое занятий: HTML в том виде, в каком его соберёт сервер из блоков
 * (ТЗ бэкенда, 7.2), оглавление, схемы и тесты. Повторяет _blocks_lesson_1/2 и
 * _add_quiz из backend/app/seed.py. У остальных занятий содержимого пока нет.
 */

export type TocItem = { id: string; text: string; level: 2 | 3 };

export type LessonContent = {
  locale: "ru";
  html: string;
  toc: TocItem[];
  terms: string[];
  colabUrl?: string;
};

/** Формат схемы — как в таблице circuits.definition. */
export type CircuitOp = { gate: string; targets: number[]; controls?: number[]; clbits?: number[]; params?: number[] };
export type CircuitDef = {
  version: 1;
  num_qubits: number;
  num_clbits: number;
  ops: CircuitOp[];
  layout: { columns: number[][] };
};

export type QuizQuestion = { prompt: string; options: string[]; correct: number; explanation: string };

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

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const CIRCUITS: Record<string, { title: string; definition: CircuitDef }> = {
  "demo-hadamard": {
    title: "Вентиль Адамара",
    definition: {
      version: 1,
      num_qubits: 1,
      num_clbits: 1,
      ops: [
        { gate: "h", targets: [0] },
        { gate: "measure", targets: [0], clbits: [0] },
      ],
      layout: { columns: [[0], [1]] },
    },
  },
  "demo-bell": {
    title: "Состояние Белла",
    definition: {
      version: 1,
      num_qubits: 2,
      num_clbits: 2,
      ops: [
        { gate: "h", targets: [0] },
        { gate: "cx", controls: [0], targets: [1] },
        { gate: "measure", targets: [0, 1], clbits: [0, 1] },
      ],
      layout: { columns: [[0], [1], [2]] },
    },
  },
};

const LESSON_1_HTML = `
<div class="callout" data-kind="goals"><ul><li>Узнать, зачем нужны квантовые компьютеры</li><li>Познакомиться с устройствами SpinQ</li></ul></div>
<h2 id="intro">Введение</h2>
<p>Квантовый компьютер использует законы квантовой механики для обработки информации. Основной элемент — <span class="term" data-term="qubit">кубит</span>.</p>
<ul><li>Теория — объяснения и формулы</li><li>Симулятор — конструктор схем</li><li>Устройство SpinQ — лабораторные работы</li></ul>
`;

const LESSON_2_HTML = `
<div class="callout" data-kind="goals"><ul><li>Понять, чем <span class="term" data-term="qubit">кубит</span> отличается от бита</li><li>Записывать состояние кубита через <span class="term" data-term="amplitude">амплитуды</span></li><li>Связать амплитуды с вероятностями <span class="term" data-term="measurement">измерения</span></li></ul></div>
<h2 id="theory">Теория</h2>
<p>Классический бит принимает одно из двух значений: 0 или 1. Кубит может находиться в <span class="term" data-term="superposition">суперпозиции</span> — комбинации состояний <span class="math inline">|0\\rangle</span> и <span class="math inline">|1\\rangle</span> с комплексными <strong>амплитудами</strong> <span class="math inline">\\alpha</span> и <span class="math inline">\\beta</span>.</p>
<div class="math display">|\\psi\\rangle = \\alpha|0\\rangle + \\beta|1\\rangle,\\quad |\\alpha|^2 + |\\beta|^2 = 1</div>
<div class="callout" data-kind="analogy"><p>Представьте монету, которая вращается на столе: пока она крутится, нельзя сказать, орёл это или решка. Измерение — это момент, когда монета падает.</p></div>
<h2 id="circuit">Схема цепи</h2>
<p><span class="term" data-term="hadamard-gate">Вентиль Адамара</span> переводит <span class="math inline">|0\\rangle</span> в равную суперпозицию. При измерении 0 и 1 выпадают примерно поровну.</p>
<div class="circuit" data-circuit-id="demo-hadamard"></div>
<h2 id="code">Код</h2>
<div class="code-tabs"><pre data-lib="qiskit">${esc(QISKIT_H)}</pre><pre data-lib="pennylane">${esc(PENNYLANE_H)}</pre></div>
<div class="callout" data-kind="try"><ol><li>Запустите код с <code>shots=10</code> и <code>shots=10000</code> — как меняется разброс результатов?</li><li>Уберите вентиль H — что покажет измерение?</li></ol></div>
<div class="callout" data-kind="remember"><ul><li>Кубит описывается двумя амплитудами</li><li>Вероятность исхода равна квадрату модуля амплитуды</li><li>Измерение разрушает суперпозицию</li></ul></div>
`;

/** Содержимое по номеру занятия курса qc101; только русская версия, как в сиде. */
export const LESSON_CONTENT: Record<number, LessonContent> = {
  1: { locale: "ru", html: LESSON_1_HTML, toc: [{ id: "intro", text: "Введение", level: 2 }], terms: ["qubit"] },
  2: {
    locale: "ru",
    html: LESSON_2_HTML,
    toc: [
      { id: "theory", text: "Теория", level: 2 },
      { id: "circuit", text: "Схема цепи", level: 2 },
      { id: "code", text: "Код", level: 2 },
    ],
    terms: ["qubit", "amplitude", "measurement", "superposition", "hadamard-gate"],
  },
};

export const QUIZZES: Record<number, QuizQuestion[]> = {
  2: [
    {
      prompt: "Кубит в состоянии 0.8|0⟩ + 0.6|1⟩. С какой вероятностью выпадет 0?",
      options: ["0.8", "0.64", "0.36", "0.6"],
      correct: 1,
      explanation: "Вероятность равна квадрату амплитуды: 0.8² = 0.64.",
    },
    {
      prompt: "Какой вентиль переводит |0⟩ в равную суперпозицию?",
      options: ["X", "Z", "H", "S"],
      correct: 2,
      explanation: "Вентиль Адамара: H|0⟩ = (|0⟩ + |1⟩)/√2.",
    },
    {
      prompt: "Что происходит с суперпозицией при измерении?",
      options: ["Сохраняется", "Разрушается", "Усиливается", "Меняет фазу"],
      correct: 1,
      explanation: "Измерение переводит кубит в одно из базисных состояний.",
    },
  ],
};
