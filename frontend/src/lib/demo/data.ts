/**
 * Демо-данные для вёрстки страниц, пока у бэкенда нет публичных эндпоинтов.
 * Повторяют backend/app/seed.py (курс QC 101), чтобы при переходе на API
 * страницы показывали то же самое. Это содержимое из БД, а не текст интерфейса,
 * поэтому оно не в messages/*.json. Когда появятся эндпоинты, файл удаляется,
 * а функции из ./index.ts начинают ходить в API.
 */

export type Locale = "ru" | "kk" | "en";
/** Переводимое поле: русский обязателен, остальные — если есть. */
export type Tr = { ru: string; kk?: string; en?: string };

export type DemoLesson = {
  number: number;
  slug: string;
  module: number;
  durationMin: number;
  title: Tr;
  isPreview: boolean;
  parts: ("theory" | "qiskit" | "pennylane" | "quiz" | "device")[];
};

export type DemoModule = { number: number; title: Tr };

export type DemoLab = {
  number: number;
  id: string;
  title: Tr;
  goal: Tr;
  lessonNumber: number;
  requiresDevice: boolean;
  device: string | null;
  minFidelity: number;
};

export type DemoDiscipline = {
  code: string;
  slug: string;
  credits: number;
  semester: number;
  updatedAt: string;
  languages: Locale[];
  libraries: { qiskit: string; pennylane: string };
  title: Tr;
  summary: Tr;
  outcomes: Tr[];
  modules: DemoModule[];
  lessons: DemoLesson[];
  labs: DemoLab[];
  authors: { name: string; role: Tr }[];
};

export type DemoTerm = {
  slug: string;
  term: Tr;
  definition: Tr;
  formula?: string;
  lessons: number[];
};

export type LibraryKind = "textbook" | "article" | "online" | "appendix";
export type DemoLibraryItem = {
  kind: LibraryKind;
  authors?: string;
  title: string;
  source?: string;
  year?: number;
  url?: string;
  doi?: string;
  discipline?: string;
};

export type DemoDevice = {
  name: string;
  qubits: number;
  nuclei: string;
  technology: Tr;
  temperature: Tr;
  status: "available" | "busy" | "maintenance" | "offline";
  usedIn: string[];
};

export const DISCIPLINES: DemoDiscipline[] = [
  {
    code: "QC 101",
    slug: "qc101",
    credits: 5,
    semester: 1,
    updatedAt: "2026-11-13",
    languages: ["ru"],
    libraries: { qiskit: "2.6", pennylane: "0.45" },
    title: {
      ru: "Основы квантовых вычислений: от кубита до квантовых нейросетей",
      en: "Quantum computing fundamentals: from a qubit to quantum neural networks",
      kk: "Кванттық есептеулер негіздері: кубиттен кванттық нейрондық желілерге дейін",
    },
    summary: {
      ru: "Вводный курс: нотация Дирака, однокубитные и многокубитные вентили, запутанность, алгоритмы Дойча–Йожи и Гровера, вариационные схемы. Код на Qiskit и PennyLane, лабораторные работы на настольных ЯМР-компьютерах SpinQ.",
      en: "An introductory course: Dirac notation, single- and multi-qubit gates, entanglement, the Deutsch–Jozsa and Grover algorithms, variational circuits. Code in Qiskit and PennyLane, lab work on SpinQ desktop NMR computers.",
    },
    outcomes: [
      { ru: "Описывать состояние кубита и многокубитной системы в нотации Дирака" },
      { ru: "Строить квантовые схемы из стандартных вентилей" },
      { ru: "Запускать схемы на симуляторе в Qiskit и PennyLane" },
      { ru: "Выполнять эксперименты на устройстве SpinQ и сравнивать их с симуляцией" },
      { ru: "Объяснять работу алгоритмов Дойча–Йожи и Гровера" },
    ],
    modules: [
      { number: 1, title: { ru: "Математический аппарат и кубит", en: "Math foundations and the qubit" } },
      { number: 2, title: { ru: "Однокубитные вентили и фазовые сдвиги", en: "Single-qubit gates and phases" } },
      { number: 3, title: { ru: "Многокубитные системы и запутанность", en: "Multi-qubit systems and entanglement" } },
      { number: 4, title: { ru: "Практикум на квантовом компьютере SpinQ", en: "Practice on the SpinQ quantum computer" } },
    ],
    lessons: [
      { number: 1, module: 1, slug: "01-computing", durationMin: 25, isPreview: true, parts: ["theory", "quiz"], title: { ru: "Классические и квантовые вычисления", en: "Classical and quantum computing" } },
      { number: 2, module: 1, slug: "02-qubit", durationMin: 25, isPreview: false, parts: ["theory", "qiskit", "pennylane", "quiz"], title: { ru: "Что такое кубит", en: "What is a qubit" } },
      { number: 3, module: 1, slug: "03-bloch", durationMin: 30, isPreview: false, parts: ["theory", "qiskit", "quiz"], title: { ru: "Сфера Блоха и измерение", en: "The Bloch sphere and measurement" } },
      { number: 4, module: 2, slug: "04-linear-algebra", durationMin: 30, isPreview: false, parts: ["theory", "quiz"], title: { ru: "Линейная алгебра для кубита", en: "Linear algebra for a qubit" } },
      { number: 5, module: 2, slug: "05-single-gates", durationMin: 30, isPreview: false, parts: ["theory", "qiskit", "pennylane", "quiz"], title: { ru: "Однокубитные вентили и фазовые сдвиги", en: "Single-qubit gates and phase shifts" } },
      { number: 6, module: 2, slug: "06-rotations", durationMin: 30, isPreview: false, parts: ["theory", "qiskit", "quiz"], title: { ru: "Поворотные вентили RX, RY, RZ", en: "Rotation gates RX, RY, RZ" } },
      { number: 7, module: 3, slug: "07-multi-qubit", durationMin: 30, isPreview: false, parts: ["theory", "quiz"], title: { ru: "Многокубитные системы", en: "Multi-qubit systems" } },
      { number: 8, module: 3, slug: "08-entanglement", durationMin: 35, isPreview: false, parts: ["theory", "qiskit", "pennylane", "quiz", "device"], title: { ru: "Запутанность и состояния Белла", en: "Entanglement and Bell states" } },
      { number: 9, module: 3, slug: "09-teleportation", durationMin: 35, isPreview: false, parts: ["theory", "qiskit", "quiz"], title: { ru: "Квантовая телепортация", en: "Quantum teleportation" } },
      { number: 10, module: 3, slug: "10-deutsch-jozsa", durationMin: 35, isPreview: false, parts: ["theory", "qiskit", "quiz"], title: { ru: "Алгоритм Дойча–Йожи", en: "The Deutsch–Jozsa algorithm" } },
      { number: 11, module: 4, slug: "11-grover", durationMin: 40, isPreview: false, parts: ["theory", "qiskit", "quiz"], title: { ru: "Алгоритм Гровера", en: "Grover's algorithm" } },
      { number: 12, module: 4, slug: "12-noise", durationMin: 30, isPreview: false, parts: ["theory", "device", "quiz"], title: { ru: "Шум и декогеренция на реальных устройствах", en: "Noise and decoherence on real devices" } },
      { number: 13, module: 4, slug: "13-variational", durationMin: 40, isPreview: false, parts: ["theory", "pennylane", "quiz"], title: { ru: "Вариационные схемы и PennyLane", en: "Variational circuits and PennyLane" } },
      { number: 14, module: 4, slug: "14-qnn", durationMin: 40, isPreview: false, parts: ["theory", "pennylane", "quiz"], title: { ru: "Квантовые нейросети", en: "Quantum neural networks" } },
    ],
    labs: [
      {
        number: 1,
        id: "bell",
        lessonNumber: 8,
        requiresDevice: true,
        device: "SpinQ Gemini Mini",
        minFidelity: 0.8,
        title: { ru: "Состояния Белла на двух кубитах" },
        goal: { ru: "Приготовить состояние Белла |Φ⁺⟩ на симуляторе и устройстве SpinQ и сравнить результаты." },
      },
    ],
    authors: [
      { name: "Дарибаев", role: { ru: "автор", en: "author", kk: "автор" } },
      { name: "Шинасылов", role: { ru: "автор", en: "author", kk: "автор" } },
      { name: "Муханбет", role: { ru: "автор", en: "author", kk: "автор" } },
      { name: "Азатбекулы", role: { ru: "автор", en: "author", kk: "автор" } },
      { name: "Сарсенбай", role: { ru: "автор", en: "author", kk: "автор" } },
    ],
  },
];

export const TERMS: DemoTerm[] = [
  { slug: "amplitude", term: { ru: "Амплитуда", en: "Amplitude" }, definition: { ru: "Комплексный коэффициент при базисном состоянии; квадрат её модуля равен вероятности исхода измерения." }, formula: "|ψ⟩ = α|0⟩ + β|1⟩,  |α|² + |β|² = 1", lessons: [2, 3] },
  { slug: "hadamard-gate", term: { ru: "Вентиль Адамара", en: "Hadamard gate" }, definition: { ru: "Однокубитный вентиль H, переводящий |0⟩ в равную суперпозицию (|0⟩ + |1⟩)/√2." }, formula: "H|0⟩ = |+⟩,  H|1⟩ = |−⟩", lessons: [2, 5] },
  { slug: "decoherence", term: { ru: "Декогеренция", en: "Decoherence" }, definition: { ru: "Потеря квантовых свойств состояния из-за взаимодействия с окружающей средой." }, lessons: [12] },
  { slug: "entanglement", term: { ru: "Запутанность", en: "Entanglement" }, definition: { ru: "Связь кубитов, при которой состояние системы нельзя описать состояниями отдельных кубитов." }, formula: "|Φ⁺⟩ = (|00⟩ + |11⟩)/√2", lessons: [8, 9] },
  { slug: "measurement", term: { ru: "Измерение", en: "Measurement" }, definition: { ru: "Операция, которая переводит кубит в одно из базисных состояний с вероятностью, равной квадрату амплитуды." }, lessons: [2, 3] },
  { slug: "qubit", term: { ru: "Кубит", en: "Qubit" }, definition: { ru: "Наименьшая единица квантовой информации: может находиться в суперпозиции состояний |0⟩ и |1⟩." }, lessons: [1, 2] },
  { slug: "superposition", term: { ru: "Суперпозиция", en: "Superposition" }, definition: { ru: "Состояние кубита, которое является комбинацией базисных состояний с комплексными амплитудами." }, lessons: [2, 5] },
  { slug: "bloch-sphere", term: { ru: "Сфера Блоха", en: "Bloch sphere" }, definition: { ru: "Геометрическое представление чистого состояния одного кубита точкой на единичной сфере." }, formula: "|ψ⟩ = cos(θ/2)|0⟩ + e^{iφ} sin(θ/2)|1⟩", lessons: [3] },
];

export const LIBRARY: DemoLibraryItem[] = [
  { kind: "textbook", authors: "Nielsen M. A., Chuang I. L.", title: "Quantum Computation and Quantum Information", source: "Cambridge University Press", year: 2010, discipline: "qc101" },
  { kind: "online", title: "Документация Qiskit", source: "IBM", url: "https://quantum.cloud.ibm.com/docs", discipline: "qc101" },
  { kind: "online", title: "Документация PennyLane", source: "Xanadu", url: "https://docs.pennylane.ai", discipline: "qc101" },
  { kind: "appendix", title: "Версии библиотек", source: "qiskit 2.6.2 · qiskit-aer 0.18.2 · pennylane 0.45.1", discipline: "qc101" },
];

export const DEVICES: DemoDevice[] = [
  { name: "SpinQ Gemini Mini", qubits: 2, nuclei: "¹H, ³¹P", technology: { ru: "ЯМР", en: "NMR", kk: "ЯМР" }, temperature: { ru: "комнатная", en: "room temperature", kk: "бөлме температурасы" }, status: "available", usedIn: ["QC 101"] },
  { name: "SpinQ Triangulum", qubits: 3, nuclei: "¹H, ¹³C, ³¹P", technology: { ru: "ЯМР", en: "NMR", kk: "ЯМР" }, temperature: { ru: "комнатная", en: "room temperature", kk: "бөлме температурасы" }, status: "available", usedIn: [] },
];
