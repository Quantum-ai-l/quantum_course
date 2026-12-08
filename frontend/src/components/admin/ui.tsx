"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

export type Lang = "kk" | "ru" | "en";
export const LANGS: Lang[] = ["kk", "ru", "en"];
const LABEL: Record<Lang, string> = { kk: "ҚАЗ", ru: "РУС", en: "ENG" };

/** Заголовок страницы админки: подпись, название, действия справа. */
export function AdminHeader({ label, title, children }: { label?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-6 py-6 md:px-12">
      <div className="flex flex-col gap-1">
        {label && <p className="text-label uppercase text-muted">{label}</p>}
        <h1 className="text-h3">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-4">{children}</div>}
    </div>
  );
}

/** Вкладки языков ҚАЗ / РУС / ENG; у вкладки без перевода — отметка «нет перевода» (ТЗ, 5.7). */
export function LangTabs({ value, onChange, missing }: { value: Lang; onChange: (l: Lang) => void; missing: Lang[] }) {
  const t = useTranslations("admin");
  return (
    <div role="tablist" aria-label={t("language")} className="flex gap-6 border-b border-line">
      {LANGS.map((l) => (
        <button
          key={l}
          role="tab"
          type="button"
          aria-selected={l === value}
          onClick={() => onChange(l)}
          className={`-mb-px flex h-11 items-center gap-2 border-b-2 font-mono text-code ${
            l === value ? "border-primary font-medium text-ink" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {LABEL[l]}
          {missing.includes(l) && <span className="font-sans text-label normal-case text-danger">{t("noTranslation")}</span>}
        </button>
      ))}
    </div>
  );
}

const fieldClass = (error?: string) =>
  `w-full rounded border bg-white px-4 text-text ${error ? "border-danger" : "border-line focus:border-primary"}`;

export function Field({
  label,
  value,
  onChange,
  error,
  hint,
  mono,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  mono?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label uppercase text-muted">{label}</label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        className={`h-11 ${fieldClass(error)} ${mono ? "font-mono text-code" : ""}`}
        {...rest}
      />
      {(error || hint) && <p className={`text-code ${error ? "text-danger" : "text-muted"}`}>{error ?? hint}</p>}
    </div>
  );
}

/** Выбор из списка в стиле Field; пустое значение — пункт `empty`. */
export function Select({
  label,
  value,
  onChange,
  options,
  empty,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  empty: string;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label uppercase text-muted">{label}</label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        className={`h-11 ${fieldClass(error)}`}
      >
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-code text-danger">{error}</p>}
    </div>
  );
}

export function Area({
  label,
  value,
  onChange,
  error,
  rows = 4,
  mono,
  textareaRef,
  onKeyDown,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  rows?: number;
  mono?: boolean;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label uppercase text-muted">{label}</label>
      <textarea
        id={id}
        ref={textareaRef}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        className={`py-2 ${fieldClass(error)} ${mono ? "font-mono text-code" : ""}`}
      />
      {error && <p className="text-code text-danger">{error}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`inline-flex items-center gap-2 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-primary" />
      <span>{label}</span>
    </label>
  );
}

/** Диалог подтверждения действия (смена роли, блокировка и т. п.) — без системного окна браузера. */
export function ConfirmDialog({
  title,
  text,
  confirm,
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  text: string;
  confirm: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("admin");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text" className="flex w-full max-w-120 flex-col gap-4 rounded border border-line bg-white p-6">
        <h2 id="confirm-title" className="text-h4">{title}</h2>
        <p id="confirm-text">{text}</p>
        <div className="flex justify-end gap-4">
          <Button variant="secondary" onClick={onCancel} data-autofocus>
            {t("cancel")}
          </Button>
          <button
            type="button"
            onClick={onConfirm}
            className={`inline-flex h-11 items-center rounded px-6 font-medium text-white ${danger ? "bg-danger" : "bg-primary hover:bg-primary-hover"}`}
          >
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Статус публикации: точка и текст. */
export function PublishDot({ status }: { status: "draft" | "published" }) {
  const t = useTranslations("admin.status");
  return (
    <span className={`inline-flex items-center gap-2 text-label uppercase ${status === "published" ? "text-ink" : "text-muted"}`}>
      <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-current" />
      {t(status)}
    </span>
  );
}

const COURSE_TONE = { draft: "text-muted", review: "text-ink", returned: "text-ink", published: "text-ink", archived: "text-muted" } as const;

/** Статус курса (1.7): Черновик / На проверке / Возвращён / Опубликован / В архиве — точка и текст. */
export function CourseStatusMark({ status }: { status: keyof typeof COURSE_TONE }) {
  const t = useTranslations("admin.courseStatus");
  // «На проверке» — точка-кольцо, «Возвращён» — точка со штрихом: форма, а не только цвет
  const dot =
    status === "review" ? "border-2 border-current" : status === "returned" ? "border-2 border-current bg-surface" : "bg-current";
  return (
    <span className={`inline-flex items-center gap-2 text-label uppercase ${COURSE_TONE[status]}`}>
      <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${dot}`} />
      {t(status)}
    </span>
  );
}

/** Диалог с обязательным комментарием (возврат курса на доработку). */
export function CommentDialog({
  title,
  label,
  confirm,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  label: string;
  confirm: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (comment: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("admin");
  const [comment, setComment] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="dialog" aria-modal="true" aria-labelledby="comment-title" className="flex w-full max-w-120 flex-col gap-4 rounded border border-line bg-white p-6">
        <h2 id="comment-title" className="text-h4">{title}</h2>
        <Area label={label} value={comment} onChange={setComment} rows={5} />
        {error && <p className="text-code text-danger">{error}</p>}
        <div className="flex justify-end gap-4">
          <Button variant="secondary" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <button
            type="button"
            disabled={busy || !comment.trim()}
            onClick={() => onConfirm(comment.trim())}
            className="inline-flex h-11 items-center rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-40"
          >
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
