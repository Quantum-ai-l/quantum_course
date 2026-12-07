import type { CircuitDef, QuizQuestion } from "./lessons";
import type { Tr } from "./data";

/**
 * Подробности лабораторных: стартовая и эталонная схемы, эталонный запуск на SpinQ
 * (для пользователей без доступа в лабораторию), тест анализа. Повторяет seed.py.
 * Эталонная схема на фронт в настоящем API не приходит — сервер сам сравнивает;
 * здесь она нужна только демо-проверке.
 */
export type LabDetails = {
  theory: Tr;
  lessons: number[];
  starter: CircuitDef;
  reference: CircuitDef;
  demoRun: { device: string; shots: number; ranAt: string; counts: Record<string, number> };
  quiz: QuizQuestion[];
};

export const LAB_DETAILS: Record<string, LabDetails> = {
  bell: {
    theory: {
      ru: "Состояние Белла |Φ⁺⟩ = (|00⟩ + |11⟩)/√2 — максимально запутанное состояние двух кубитов. Его готовят вентилем Адамара на первом кубите и CNOT. При измерении идеальное устройство даёт только 00 и 11 примерно поровну; на настоящем ЯМР-компьютере SpinQ из-за шума появляются и редкие 01, 10. Сравните распределения по верности F и расстоянию TVD.",
    },
    lessons: [7, 8],
    starter: { version: 1, num_qubits: 2, num_clbits: 2, ops: [], layout: { columns: [] } },
    reference: {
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
    demoRun: { device: "SpinQ Gemini Mini №1", shots: 1024, ranAt: "2026-11-27T11:30:00+05:00", counts: { "00": 479, "01": 35, "10": 30, "11": 480 } },
    quiz: [
      {
        prompt: "Почему на устройстве SpinQ появляются исходы 01 и 10, которых нет на симуляторе?",
        options: ["Ошибка в схеме", "Шум устройства: релаксация и неточность импульсов", "Так работает вентиль CNOT", "Мало shots"],
        correct: 1,
        explanation: "Настоящее устройство шумит: релаксация спинов и неточность импульсов дают небольшую вероятность «запрещённых» исходов.",
      },
      {
        prompt: "Что показывает fidelity F = 0.93 между устройством и симулятором?",
        options: ["Распределения почти совпадают", "Кубиты не запутаны", "Устройство неисправно", "Результат случайный"],
        correct: 0,
        explanation: "F близка к 1: распределения почти совпадают, состояние Белла приготовлено с небольшими искажениями от шума.",
      },
    ],
  },
};
