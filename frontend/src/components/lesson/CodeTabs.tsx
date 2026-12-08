"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

type Lib = "python" | "qiskit" | "pennylane";
type Pane = { lib: Lib; html: string; code: string };

const STORAGE_KEY = "qq.codeLib";
const EVENT = "qq:code-lib";

function readLib(): Lib | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "python" || v === "qiskit" || v === "pennylane" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Код Python / Qiskit / PennyLane (ТЗ фронтенда, 4.3): подсветка готова с сервера, здесь — вкладки,
 * «Копировать» и «Открыть в Colab». Выбор вкладки запоминается для всего курса и сразу
 * переключает остальные блоки кода на странице.
 */
export function CodeTabs({ panes, colabUrl }: { panes: Pane[]; colabUrl?: string }) {
  const t = useTranslations("lesson.code");
  const [lib, setLib] = useState<Lib>(panes[0]!.lib);
  const [copied, setCopied] = useState(false);
  const base = useId();

  useEffect(() => {
    const saved = readLib();
    if (saved && panes.some((p) => p.lib === saved)) setLib(saved);
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<Lib>).detail;
      if (panes.some((p) => p.lib === next)) setLib(next);
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [panes]);

  const choose = (next: Lib) => {
    setLib(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // приватный режим — выбор просто не запомнится
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  };

  const active = panes.find((p) => p.lib === lib) ?? panes[0]!;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  // Стрелки влево/вправо переключают вкладки (шаблон WAI-ARIA Tabs)
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = panes.findIndex((p) => p.lib === lib);
    const next = panes[(i + (e.key === "ArrowRight" ? 1 : panes.length - 1)) % panes.length]!;
    choose(next.lib);
    document.getElementById(`${base}-tab-${next.lib}`)?.focus();
  };

  return (
    <div className="code-tabs my-6 rounded border border-line">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4">
        {panes.length === 1 ? (
          <span className="flex h-11 items-center font-medium text-ink">{t(active.lib)}</span>
        ) : (
        <div role="tablist" aria-label={t("label")} className="flex gap-4" onKeyDown={onKey}>
          {panes.map((p) => (
            <button
              key={p.lib}
              id={`${base}-tab-${p.lib}`}
              role="tab"
              type="button"
              aria-selected={p.lib === lib}
              aria-controls={`${base}-panel`}
              tabIndex={p.lib === lib ? 0 : -1}
              onClick={() => choose(p.lib)}
              className={`-mb-px h-11 border-b-2 ${
                p.lib === lib ? "border-primary font-medium text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t(p.lib)}
            </button>
          ))}
        </div>
        )}
        <div className="flex items-center gap-4">
          <button type="button" onClick={copy} className="inline-flex items-center gap-1 text-label uppercase text-primary hover:underline">
            {copied ? <Check aria-hidden="true" size={14} strokeWidth={1.5} /> : <Copy aria-hidden="true" size={14} strokeWidth={1.5} />}
            <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
          </button>
          {colabUrl && (
            <a
              href={colabUrl}
              target="_blank"
              rel="noopener"
              className="inline-flex h-11 items-center gap-1 text-label uppercase text-primary hover:underline"
            >
              {t("colab")} <ExternalLink aria-hidden="true" size={14} strokeWidth={1.5} />
            </a>
          )}
        </div>
      </div>
      <div
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${active.lib}`}
        tabIndex={0}
        className="code-body overflow-x-auto bg-surface"
        dangerouslySetInnerHTML={{ __html: active.html }}
      />
    </div>
  );
}
