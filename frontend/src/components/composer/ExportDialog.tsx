"use client";

import { Check, Copy, Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { exportCircuit, type ExportFormat } from "@/lib/circuit/export";
import type { CircuitDef } from "@/lib/demo";

const FORMATS: ExportFormat[] = ["qiskit", "pennylane", "qasm3"];
const EXT: Record<ExportFormat, string> = { qiskit: "py", pennylane: "py", qasm3: "qasm" };

/** Экспорт (ТЗ фронтенда, 5.3): вкладки Qiskit / PennyLane / OpenQASM, «Копировать», «Скачать». */
export function ExportDialog({
  def,
  shots,
  title,
  onClose,
}: {
  def: CircuitDef;
  shots: number;
  title: string;
  onClose: () => void;
}) {
  const t = useTranslations("composer.export");
  const [format, setFormat] = useState<ExportFormat>("qiskit");
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const code = exportCircuit(def, format, shots);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // Фокус не уходит из диалога
      if (e.key === "Tab" && dialog.current) {
        const items = dialog.current.querySelectorAll<HTMLElement>("button, a, [tabindex='0']");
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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const name = (title.trim() || "circuit").replace(/[^\p{L}\p{N}_-]+/gu, "_");
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}.${EXT[format]}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="export-title" className="flex max-h-full w-full max-w-lesson flex-col rounded border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="export-title" className="text-h4">{t("title")}</h2>
          <button type="button" onClick={onClose} aria-label={t("close")} className="inline-flex h-11 w-11 items-center justify-center rounded hover:bg-surface">
            <X aria-hidden="true" size={20} strokeWidth={1.5} />
          </button>
        </div>
        <div role="tablist" aria-label={t("format")} className="flex gap-6 border-b border-line px-6">
          {FORMATS.map((f, i) => (
            <button
              key={f}
              role="tab"
              type="button"
              aria-selected={f === format}
              data-autofocus={i === 0 ? true : undefined}
              onClick={() => setFormat(f)}
              className={`-mb-px h-11 border-b-2 ${f === format ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}
            >
              {t(f)}
            </button>
          ))}
        </div>
        <pre tabIndex={0} className="min-h-0 flex-1 overflow-auto bg-surface p-6 font-mono text-code text-ink">{code}</pre>
        <div className="flex flex-wrap justify-end gap-4 border-t border-line px-6 py-4">
          <button type="button" onClick={copy} className="inline-flex h-11 items-center gap-2 rounded border border-ink px-6 font-medium text-ink hover:bg-surface">
            {copied ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} strokeWidth={1.5} />}
            <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
          </button>
          <button type="button" onClick={download} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover">
            <Download aria-hidden="true" size={16} strokeWidth={1.5} /> {t("download", { ext: EXT[format] })}
          </button>
        </div>
      </div>
    </div>
  );
}
