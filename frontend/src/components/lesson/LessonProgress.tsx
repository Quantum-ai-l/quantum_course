"use client";

import { useEffect, useRef } from "react";
import { api } from "@/lib/api";

const PERIOD_MS = 30_000;
const IDLE_MS = 60_000;

/**
 * Прогресс занятия (ТЗ фронтенда, 5.1): раз в 30 секунд и при уходе со страницы —
 * PUT /lessons/{id}/progress с последним видимым разделом и активным временем.
 * Время идёт, только когда вкладка видна и пользователь что-то делал последние 60 секунд.
 * Когда виден конец занятия, передаётся reached_end.
 */
export function LessonProgress({ lessonId }: { lessonId: string }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let lastActivity = Date.now();
    let activeMs = 0;
    let tick = Date.now();
    let anchor: string | null = null;
    let reachedEnd = false;
    let sentEnd = false;
    let sentAnchor: string | null = null;

    const count = () => {
      const now = Date.now();
      if (document.visibilityState === "visible" && now - lastActivity < IDLE_MS) activeMs += now - tick;
      tick = now;
    };
    const onActivity = () => {
      count();
      lastActivity = Date.now();
    };

    // последний раздел, заголовок которого уже прокручен к верху экрана
    const headings = Array.from(document.querySelectorAll<HTMLElement>("#content h2[id], #content h3[id]"));
    const onScroll = () => {
      let current: string | null = null;
      for (const h of headings) if (h.getBoundingClientRect().top < window.innerHeight * 0.3) current = h.id;
      if (current) anchor = current;
      onActivity();
    };

    const send = (keepalive = false, force = false) => {
      count();
      const seconds = Math.round(activeMs / 1000);
      const changed = force || seconds > 0 || (reachedEnd && !sentEnd) || (anchor && anchor !== sentAnchor);
      if (!changed) return;
      activeMs -= seconds * 1000;
      sentEnd = sentEnd || reachedEnd;
      sentAnchor = anchor;
      api(`/lessons/${lessonId}/progress`, {
        method: "PUT",
        body: { last_anchor: anchor, time_spent_delta: seconds, reached_end: reachedEnd },
        keepalive,
      }).catch(() => {
        // прогресс не критичен: следующий запрос передаст накопленное
      });
    };

    const end = endRef.current;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !reachedEnd) {
        reachedEnd = true;
        send();
      }
    });
    if (end) observer.observe(end);

    const timer = window.setInterval(() => send(), PERIOD_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") send(true);
      else tick = Date.now();
    };
    const events = ["mousemove", "keydown", "pointerdown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    const onPageHide = () => send(true);
    window.addEventListener("pagehide", onPageHide);
    // занятие открыто — оно «начато» сразу
    send(false, true);

    return () => {
      send(true);
      window.clearInterval(timer);
      observer.disconnect();
      events.forEach((e) => window.removeEventListener(e, onActivity));
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [lessonId]);

  return <div ref={endRef} aria-hidden="true" className="h-px" />;
}
