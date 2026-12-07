"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";

const PERIOD_MS = 30_000;
const IDLE_MS = 60_000;

/**
 * Прогресс занятия (ТЗ фронтенда, 5.1): при показе шага сразу — PUT /lessons/{id}/progress
 * с step_id (шаг открыт и становится последним); раз в 30 секунд и при уходе со страницы —
 * активное время. Время идёт, только когда вкладка видна и пользователь что-то делал
 * последние 60 секунд. Плашка в полоске уже показана открытой — ответа не ждём.
 */
export function LessonProgress({ lessonId, stepId, done }: { lessonId: string; stepId: string | null; done: boolean }) {
  const router = useRouter();
  // свежее значение без повторной отметки шага после обновления страницы
  const wasDone = useRef(done);
  wasDone.current = done;
  const sendTime = useRef<(keepalive?: boolean) => void>(() => {});

  // показан шаг
  useEffect(() => {
    if (!stepId) return;
    sendTime.current();
    api<{ status: string }>(`/lessons/${lessonId}/progress`, { method: "PUT", body: { step_id: stepId, time_spent_delta: 0 } })
      .then((r) => {
        // занятие стало пройденным — обновить полоску и навигацию курса
        if (r.status === "completed" && !wasDone.current) router.refresh();
      })
      .catch(() => {
        // прогресс не критичен: следующий показ шага отметит его снова
      });
  }, [lessonId, stepId, router]);

  // активное время
  useEffect(() => {
    let lastActivity = Date.now();
    let activeMs = 0;
    let tick = Date.now();

    const count = () => {
      const now = Date.now();
      if (document.visibilityState === "visible" && now - lastActivity < IDLE_MS) activeMs += now - tick;
      tick = now;
    };
    const onActivity = () => {
      count();
      lastActivity = Date.now();
    };
    const send = (keepalive = false) => {
      count();
      const seconds = Math.round(activeMs / 1000);
      if (seconds <= 0) return;
      activeMs -= seconds * 1000;
      api(`/lessons/${lessonId}/progress`, { method: "PUT", body: { time_spent_delta: seconds }, keepalive }).catch(() => {
        // следующий запрос передаст накопленное
      });
    };
    sendTime.current = send;

    const timer = window.setInterval(() => send(), PERIOD_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") send(true);
      else tick = Date.now();
    };
    const onPageHide = () => send(true);
    const events = ["mousemove", "keydown", "pointerdown", "wheel", "touchstart", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      send(true);
      sendTime.current = () => {};
      window.clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [lessonId]);

  return null;
}
