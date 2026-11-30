/**
 * Демо-данные личного кабинета: прогресс, попытки тестов, лабораторные, схемы.
 * Повторяют таблицы lesson_progress, quiz_attempts, lab_submissions, circuits.
 * Пока у бэкенда нет эндпоинтов кабинета, каждый вошедший видит этот набор;
 * имя и почта при этом настоящие — из сессии.
 */

export type DemoLessonProgress = {
  discipline: string;
  lessonNumber: number;
  status: "in_progress" | "completed";
  lastAnchor?: string;
  timeSpentSec: number;
  updatedAt: string;
};

export type DemoQuizAttempt = {
  discipline: string;
  lessonNumber: number;
  score: number;
  maxScore: number;
  finishedAt: string;
};

/** Статусы работы: нет записи — не начата; draft — в работе; accepted — засчитана. */
export type DemoLabSubmission = {
  discipline: string;
  labId: string;
  status: "draft" | "accepted";
  step: number;
  fidelity?: number;
  usedDemoRun?: boolean;
  updatedAt: string;
};

export type DemoCircuit = { id: string; title: string; numQubits: number; gates: number; updatedAt: string };

export const ENROLLMENTS = [{ discipline: "qc101", enrolledAt: "2026-11-01" }];

export const PROGRESS: DemoLessonProgress[] = [
  { discipline: "qc101", lessonNumber: 1, status: "completed", timeSpentSec: 1620, updatedAt: "2026-11-10T15:20:00+05:00" },
  { discipline: "qc101", lessonNumber: 2, status: "completed", timeSpentSec: 1980, updatedAt: "2026-11-14T18:05:00+05:00" },
  { discipline: "qc101", lessonNumber: 3, status: "completed", timeSpentSec: 2100, updatedAt: "2026-11-20T19:40:00+05:00" },
  { discipline: "qc101", lessonNumber: 4, status: "completed", timeSpentSec: 1750, updatedAt: "2026-11-25T17:10:00+05:00" },
  { discipline: "qc101", lessonNumber: 5, status: "in_progress", lastAnchor: "theory", timeSpentSec: 640, updatedAt: "2026-11-29T18:42:00+05:00" },
];

export const QUIZ_ATTEMPTS: DemoQuizAttempt[] = [
  { discipline: "qc101", lessonNumber: 4, score: 5, maxScore: 6, finishedAt: "2026-11-25T17:30:00+05:00" },
  { discipline: "qc101", lessonNumber: 3, score: 6, maxScore: 7, finishedAt: "2026-11-20T20:00:00+05:00" },
  { discipline: "qc101", lessonNumber: 2, score: 3, maxScore: 3, finishedAt: "2026-11-14T18:20:00+05:00" },
  { discipline: "qc101", lessonNumber: 1, score: 4, maxScore: 5, finishedAt: "2026-11-10T15:40:00+05:00" },
];

export const LAB_SUBMISSIONS: DemoLabSubmission[] = [
  { discipline: "qc101", labId: "bell", status: "draft", step: 3, updatedAt: "2026-11-28T16:00:00+05:00" },
];

export const CIRCUITS: DemoCircuit[] = [
  { id: "demo-bell", title: "Состояние Белла", numQubits: 2, gates: 3, updatedAt: "2026-11-28T15:30:00+05:00" },
  { id: "demo-hadamard", title: "Вентиль Адамара", numQubits: 1, gates: 2, updatedAt: "2026-11-14T18:00:00+05:00" },
];
