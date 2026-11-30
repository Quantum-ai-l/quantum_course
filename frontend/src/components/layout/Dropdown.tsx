"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * Простое раскрывающееся меню: кнопка с aria-expanded и панель под ней.
 * Закрывается по Esc (фокус возвращается на кнопку), по клику вне меню и при переходе по ссылке.
 */
export function Dropdown({
  label,
  trigger,
  align = "right",
  children,
}: {
  label: string;
  trigger: React.ReactNode;
  align?: "left" | "right";
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded px-2 text-ink hover:bg-surface"
      >
        {trigger}
      </button>
      {open && (
        <div
          id={id}
          className={`absolute top-full z-20 mt-2 flex min-w-60 flex-col rounded border border-line bg-white py-2 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Пункт меню: ссылка или кнопка одинакового вида. */
export const menuItemClass = "flex h-11 w-full items-center px-4 text-left text-text hover:bg-surface hover:text-primary";
