"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Состояние админки с сохранением в localStorage — пока нет админского API.
 * Сначала отдаёт начальное значение (как на сервере), после монтирования подставляет сохранённое.
 * `ready` — сохранённое уже прочитано.
 */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const initialRef = useRef(initial);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      setValue(raw ? (JSON.parse(raw) as T) : initialRef.current);
    } catch {
      setValue(initialRef.current);
    }
    setReady(true);
  }, [key]);

  const update = useCallback(
    (next: T | ((prev: T) => T)) =>
      setValue((prev) => {
        const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          localStorage.setItem(key, JSON.stringify(v));
        } catch {
          // хранилище недоступно — правка останется до перезагрузки
        }
        return v;
      }),
    [key],
  );

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(key);
    } catch {
      // ничего страшного
    }
    setValue(initialRef.current);
  }, [key]);

  return [value, update, { ready, reset }] as const;
}
