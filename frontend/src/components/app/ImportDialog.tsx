"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useRouter } from "@/i18n/routing";
import { api, ApiError, type FieldError } from "@/lib/api";

/** Предел сервера: текст до 100 КБ (ТЗ бэкенда, 6.4) */
const MAX_BYTES = 100 * 1024;

/** Импорт OpenQASM 2/3 (ТЗ фронтенда, 5.5): текст или файл `.qasm`, необязательное название. */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("app.circuits.import");
  const te = useTranslations("composer.errors");
  const ts = useTranslations("composer.saveErrors");
  const router = useRouter();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && dialog.current) {
        const items = dialog.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, textarea");
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(t("errors.QASM_TOO_LARGE"));
      return;
    }
    setError(null);
    setText(await file.text());
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
  };

  /** Текст ошибки сервера по коду; подробности (вентиль, строка) берём из ответа. */
  const describe = (e: unknown): string => {
    if (!(e instanceof ApiError)) return t("errors.unknown");
    const first = e.errors[0] as (FieldError & { line?: number | null }) | undefined;
    if (e.code === "UNSUPPORTED_GATE") {
      const gate = /'([^']+)'/.exec(first?.message ?? "")?.[1] ?? "";
      return t("errors.UNSUPPORTED_GATE", { gate });
    }
    if (e.code === "QASM_PARSE_ERROR") {
      const detail = (first?.message ?? "").replace(/^Cannot parse OpenQASM:\s*/, "");
      return first?.line ? t("errors.parseLine", { line: first.line, detail }) : t("errors.QASM_PARSE_ERROR", { detail });
    }
    if (e.code === "CIRCUITS_LIMIT") return ts("CIRCUITS_LIMIT");
    if (t.has(`errors.${e.code}`)) return t(`errors.${e.code}`);
    if (te.has(e.code)) return te(e.code);
    return e.status === 0 || e.status >= 500 ? t("errors.network") : t("errors.unknown");
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!text.trim()) {
      setError(t("errors.empty"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const out = await api<{ id: string }>("/circuits/import", {
        method: "POST",
        body: { qasm: text, ...(title.trim() ? { title: title.trim() } : {}) },
      });
      router.push(`/composer/${out.id}`);
    } catch (e) {
      setError(describe(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        ref={dialog}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        className="flex max-h-full w-full max-w-lesson flex-col overflow-y-auto rounded border border-line bg-white"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="import-title" className="text-h4">{t("title")}</h2>
          <button type="button" onClick={onClose} aria-label={t("close")} className="inline-flex h-11 w-11 items-center justify-center rounded hover:bg-surface">
            <X aria-hidden="true" size={20} strokeWidth={1.5} />
          </button>
        </div>
        <div className="flex flex-col gap-4 p-6">
          <p className="text-muted">{t("hint")}</p>
          <label className="flex flex-col gap-2">
            <span className="text-label uppercase text-muted">{t("titleLabel")}</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              data-autofocus
              className="h-11 rounded border border-line bg-white px-4 text-text focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-label uppercase text-muted">{t("file")}</span>
            <input
              type="file"
              accept=".qasm,.txt,text/plain"
              onChange={(e) => void onFile(e.target.files?.[0])}
              className="rounded border border-line bg-white p-2 text-code file:mr-4 file:h-9 file:rounded file:border file:border-ink file:bg-white file:px-4 file:font-medium"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-label uppercase text-muted">{t("text")}</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "import-error" : undefined}
              placeholder={'OPENQASM 3.0;\ninclude "stdgates.inc";\nqubit[2] q;\n…'}
              className={`rounded border bg-surface p-4 font-mono text-code text-ink ${error ? "border-danger" : "border-line focus:border-primary"}`}
            />
          </label>
          {error && (
            <p id="import-error" role="alert" className="border-l-2 border-danger bg-surface px-4 py-2">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-4 border-t border-line px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" loading={busy}>{t("submit")}</Button>
        </div>
      </form>
    </div>
  );
}
