"use client";

import { ArrowDown, ArrowUp, Bold, Code, Copy, GripVertical, Italic, Link2, Plus, Sigma, Tag, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { BLOCK_TYPES, CALLOUT_KINDS, TABLE_MAX_COLS, TABLE_MIN_COLS, blockId, emptyBlock, fileIdOf, slugify, type Block, type BlockError, type BlockType } from "@/lib/admin/blocks";
import { uploadFile } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";
import { Area, Field } from "./ui";

const DRAG = "application/x-qq-block";

/** Меню типов блока: по «+» между блоками или по «/» в пустом абзаце. */
function TypeMenu({ onPick, onClose }: { onPick: (t: BlockType) => void; onClose: () => void }) {
  const t = useTranslations("admin.blocks");
  return (
    <div
      role="menu"
      aria-label={t("addBlock")}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="z-10 grid grid-cols-2 gap-1 rounded border border-line bg-white p-2 md:grid-cols-4"
    >
      {BLOCK_TYPES.map((type, i) => (
        <button
          key={type}
          role="menuitem"
          type="button"
          autoFocus={i === 0}
          onClick={() => onPick(type)}
          className="h-11 rounded px-2 text-left text-code text-ink hover:bg-surface focus:bg-surface"
        >
          {t(`type.${type}`)}
        </button>
      ))}
    </div>
  );
}

const CODE_LIBS = ["python", "qiskit", "pennylane"] as const;
const CODE_LABEL = { python: "Python", qiskit: "Qiskit", pennylane: "PennyLane" } as const;

/** Блок кода: вкладки Python / Qiskit / PennyLane, одно поле на вкладку; у пустой вкладки отметка. */
function CodeVariants({
  block,
  onChange,
  error,
}: {
  block: Extract<Block, { type: "code" }>;
  onChange: (patch: Partial<Extract<Block, { type: "code" }>>) => void;
  error?: string;
}) {
  const t = useTranslations("admin.blocks");
  // открываем первую заполненную вкладку, иначе Python
  const [lib, setLib] = useState<(typeof CODE_LIBS)[number]>(
    () => CODE_LIBS.find((l) => block[l].trim()) ?? "python",
  );
  return (
    <div className="flex flex-col gap-2">
      <div role="tablist" aria-label={t("codeLangs")} className="flex gap-6 border-b border-line">
        {CODE_LIBS.map((l) => (
          <button
            key={l}
            role="tab"
            type="button"
            aria-selected={l === lib}
            onClick={() => setLib(l)}
            className={`-mb-px flex h-11 items-center gap-2 border-b-2 font-mono text-code ${
              l === lib ? "border-primary font-medium text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {CODE_LABEL[l]}
            {!block[l].trim() && <span className="font-sans text-label normal-case text-muted">{t("codeEmpty")}</span>}
          </button>
        ))}
      </div>
      <Area label={CODE_LABEL[lib]} value={block[lib]} onChange={(v) => onChange({ [lib]: v })} error={error} rows={8} mono />
    </div>
  );
}

/** Панель разметки над текстовым полем: вставляет разметку вокруг выделения (ТЗ, 5.7). */
function MarkupBar({
  target,
  onInsert,
  terms,
}: {
  target: React.RefObject<HTMLTextAreaElement | null>;
  onInsert: (value: string) => void;
  terms: { slug: string; term: string }[];
}) {
  const t = useTranslations("admin.blocks");
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState("");

  const wrap = (before: string, after = before, placeholder = "") => {
    const el = target.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const sel = value.slice(a, b) || placeholder;
    onInsert(value.slice(0, a) + before + sel + after + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + sel.length);
    });
  };

  const btn = (label: string, Icon: typeof Bold, fn: () => void) => (
    <button type="button" aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={fn} className="flex h-11 w-11 items-center justify-center rounded text-ink hover:bg-surface">
      <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
    </button>
  );

  return (
    <div className="relative flex flex-wrap items-center gap-1 border-b border-line">
      {btn(t("bold"), Bold, () => wrap("**"))}
      {btn(t("italic"), Italic, () => wrap("*"))}
      {btn(t("code"), Code, () => wrap("`"))}
      {btn(t("formula"), Sigma, () => wrap("$", "$", "x"))}
      {btn(t("link"), Link2, () => wrap("[", "](https://)", t("linkText")))}
      {btn(t("term"), Tag, () => setPicking((p) => !p))}
      {picking && (
        <div className="absolute left-0 top-full z-20 mt-1 flex w-90 flex-col gap-2 rounded border border-line bg-white p-4">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("termSearch")} aria-label={t("termSearch")} onKeyDown={(e) => e.key === "Escape" && setPicking(false)} className="h-11 rounded border border-line px-4 focus:border-primary" />
          <ul className="max-h-60 overflow-y-auto">
            {terms
              .filter((x) => !q || x.term.toLowerCase().includes(q.toLowerCase()) || x.slug.includes(q.toLowerCase()))
              .map((x) => (
                <li key={x.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      wrap(`[[термин:${x.slug}|`, "]]", x.term.toLowerCase());
                      setPicking(false);
                      setQ("");
                    }}
                    className="flex w-full justify-between gap-2 px-2 py-1 text-left hover:bg-surface"
                  >
                    <span className="text-quantum">{x.term}</span>
                    <span className="font-mono text-label text-muted">{x.slug}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Текстовое поле блока с панелью разметки и командой «/» для смены типа пустого абзаца. */
function MarkupArea({
  label,
  value,
  onChange,
  error,
  rows,
  mono,
  terms,
  onSlash,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  rows?: number;
  mono?: boolean;
  terms: { slug: string; term: string }[];
  onSlash?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="flex flex-col rounded border border-line">
      <MarkupBar target={ref} onInsert={onChange} terms={terms} />
      <div className="p-2">
        <Area
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          rows={rows}
          mono={mono}
          textareaRef={ref}
          onKeyDown={(e) => {
            if (onSlash && e.key === "/" && value === "") {
              e.preventDefault();
              onSlash();
            }
          }}
        />
      </div>
    </div>
  );
}

/**
 * Редактор занятия блоками (ТЗ фронтенда, 5.7). Перетаскивание, вверх/вниз, дублирование,
 * удаление; «+» между блоками и «/» в пустом абзаце открывают список типов.
 * Ошибки проверки показываются у блока, который их вызвал.
 */
export function BlockEditor({
  blocks,
  onChange,
  errors,
  terms,
  circuits,
}: {
  blocks: Block[];
  onChange: (b: Block[]) => void;
  errors: BlockError[];
  terms: { slug: string; term: string }[];
  circuits: { id: string; title: string }[];
}) {
  const t = useTranslations("admin.blocks");
  const [menuAt, setMenuAt] = useState<number | null>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);

  const set = (id: string, patch: Partial<Block>) => onChange(blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)));
  const insert = (at: number, type: BlockType) => {
    const next = [...blocks];
    next.splice(at, 0, emptyBlock(type));
    onChange(next);
    setMenuAt(null);
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length) return;
    const next = [...blocks];
    const [b] = next.splice(from, 1);
    next.splice(to, 0, b!);
    onChange(next);
  };
  const errorText = (id: string) => {
    const e = errors.filter((x) => x.id === id);
    return e.length ? e.map(errorMessage).join(" ") : undefined;
  };

  // Ошибка формы таблицы: сервер присылает "rows: …", "cells: …", "columns: … сейчас N"
  const errorMessage = (x: BlockError) => {
    if (x.code === "tableShape") {
      const kind = /^(rows|cells|columns)/.exec(x.detail ?? "")?.[1] ?? "cells";
      return t(`error.tableShape.${kind}`, { n: /(\d+)\D*$/.exec(x.detail ?? "")?.[1] ?? "", min: TABLE_MIN_COLS, max: TABLE_MAX_COLS });
    }
    return t(`error.${x.code}`, { detail: x.detail ?? "" });
  };

  const inserter = (at: number) => (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-label={t("insertAt", { n: at + 1 })}
        aria-expanded={menuAt === at}
        onClick={() => setMenuAt(menuAt === at ? null : at)}
        className="group flex h-6 items-center gap-2 text-muted hover:text-primary focus:text-primary"
      >
        <span className="h-px flex-1 bg-line group-hover:bg-primary" />
        <Plus aria-hidden="true" size={14} />
        <span className="h-px flex-1 bg-line group-hover:bg-primary" />
      </button>
      {menuAt === at && <TypeMenu onPick={(type) => insert(at, type)} onClose={() => setMenuAt(null)} />}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      {inserter(0)}
      {blocks.map((b, i) => {
        const err = errorText(b.id);
        return (
          <div key={b.id} className="flex flex-col gap-2">
            <section
              aria-label={t(`type.${b.type}`)}
              onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
              onDrop={(e) => {
                const from = Number(e.dataTransfer.getData(DRAG));
                if (!Number.isNaN(from) && from !== i) move(from, i);
              }}
              className={`flex flex-col gap-4 rounded border bg-white p-4 ${err ? "border-danger" : "border-line"}`}
            >
              <header className="flex items-center gap-2">
                <span
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData(DRAG, String(i))}
                  className="cursor-grab text-muted"
                  title={t("drag")}
                  aria-hidden="true"
                >
                  <GripVertical size={16} />
                </span>
                <span className="flex-1 text-label uppercase text-muted">{t(`type.${b.type}`)}</span>
                <IconBtn label={t("up")} onClick={() => move(i, i - 1)} disabled={i === 0}><ArrowUp size={16} /></IconBtn>
                <IconBtn label={t("down")} onClick={() => move(i, i + 1)} disabled={i === blocks.length - 1}><ArrowDown size={16} /></IconBtn>
                <IconBtn label={t("duplicate")} onClick={() => { const next = [...blocks]; next.splice(i + 1, 0, { ...b, id: blockId() }); onChange(next); }}><Copy size={16} strokeWidth={1.5} /></IconBtn>
                <IconBtn label={t("remove")} onClick={() => onChange(blocks.filter((x) => x.id !== b.id))} danger><Trash2 size={16} strokeWidth={1.5} /></IconBtn>
              </header>

              {replaceId === b.id && (
                <TypeMenu
                  onPick={(type) => {
                    onChange(blocks.map((x) => (x.id === b.id ? { ...emptyBlock(type), id: b.id } : x)));
                    setReplaceId(null);
                  }}
                  onClose={() => setReplaceId(null)}
                />
              )}

              {b.type === "heading" && (
                <div className="flex flex-col gap-4 md:flex-row md:items-start">
                  <div className="min-w-0 flex-1">
                    <Field label={t("text")} value={b.text} onChange={(v) => set(b.id, { text: v })} error={err} />
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="text-label uppercase text-muted">{t("level")}</span>
                    <select value={b.level} onChange={(e) => set(b.id, { level: Number(e.target.value) as 2 | 3 })} className="h-11 rounded border border-line bg-white px-4">
                      <option value={2}>H2</option>
                      <option value={3}>H3</option>
                    </select>
                  </label>
                  <Field label={t("anchor")} value={b.anchor} placeholder={slugify(b.text)} onChange={(v) => set(b.id, { anchor: v.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, "") })} mono />
                </div>
              )}
              {b.type === "paragraph" && (
                <MarkupArea label={t("text")} value={b.text} onChange={(v) => set(b.id, { text: v })} error={err} rows={4} terms={terms} onSlash={() => setReplaceId(b.id)} />
              )}
              {b.type === "list" && (
                <>
                  <MarkupArea label={t("listItems")} value={b.text} onChange={(v) => set(b.id, { text: v })} error={err} rows={4} terms={terms} />
                  <label className="inline-flex items-center gap-2">
                    <input type="checkbox" checked={b.ordered} onChange={(e) => set(b.id, { ordered: e.target.checked })} className="h-4 w-4 accent-primary" />
                    {t("ordered")}
                  </label>
                </>
              )}
              {b.type === "callout" && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-label uppercase text-muted">{t("calloutKind")}</span>
                    <select value={b.kind} onChange={(e) => set(b.id, { kind: e.target.value as typeof b.kind })} className="h-11 rounded border border-line bg-white px-4">
                      {CALLOUT_KINDS.map((k) => (
                        <option key={k} value={k}>{t(`callout.${k}`)}</option>
                      ))}
                    </select>
                  </label>
                  <MarkupArea label={t("calloutText")} value={b.text} onChange={(v) => set(b.id, { text: v })} error={err} rows={3} terms={terms} />
                </>
              )}
              {b.type === "formula" && <Area label={t("tex")} value={b.tex} onChange={(v) => set(b.id, { tex: v })} error={err} rows={2} mono />}
              {b.type === "code" && (
                <CodeVariants block={b} onChange={(patch) => set(b.id, patch)} error={err} />
              )}
              {b.type === "figure" && (
                <div className="flex flex-col gap-4">
                  <FigureUpload src={b.src} onUploaded={(src) => set(b.id, { src })} replaceLabel={t("figureReplace")} uploadLabel={t("figureUpload")} />
                  <Field label={t("alt")} value={b.alt} onChange={(v) => set(b.id, { alt: v })} error={err} hint={t("altHint")} />
                  <Field label={t("caption")} value={b.caption} onChange={(v) => set(b.id, { caption: v })} />
                </div>
              )}
              {b.type === "table" && (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <MarkupArea label={t("tableRows")} value={b.text} onChange={(v) => set(b.id, { text: v })} error={err} rows={6} mono terms={terms} />
                    <p className="text-code text-muted">{t("tableHint", { min: TABLE_MIN_COLS, max: TABLE_MAX_COLS })}</p>
                  </div>
                  <Field label={t("tableCaption")} value={b.caption} onChange={(v) => set(b.id, { caption: v })} />
                </div>
              )}
              {b.type === "circuit" && (
                <label className="flex flex-col gap-1">
                  <span className="text-label uppercase text-muted">{t("circuit")}</span>
                  <select value={b.circuitId} onChange={(e) => set(b.id, { circuitId: e.target.value })} className={`h-11 rounded border bg-white px-4 ${err ? "border-danger" : "border-line"}`}>
                    <option value="">{t("circuitPick")}</option>
                    {circuits.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                  <span className="text-code text-muted">{t("circuitHint")}</span>
                  {err && <span className="text-code text-danger">{err}</span>}
                </label>
              )}
            </section>
            {inserter(i + 1)}
          </div>
        );
      })}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30 ${danger ? "text-danger" : "text-ink"}`}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}

/**
 * Рисунок блока: файл сразу уходит в хранилище (POST /files), в блоке остаётся ссылка
 * /api/v1/files/{id}. Тип проверяет сервер по содержимому: PNG, JPEG, WebP.
 */
function FigureUpload({ src, onUploaded, replaceLabel, uploadLabel }: { src: string; onUploaded: (src: string) => void; replaceLabel: string; uploadLabel: string }) {
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <div className="flex flex-col gap-2">
      {src && fileIdOf(src) && (
        // eslint-disable-next-line @next/next/no-img-element -- файл из нашего API, размеры неизвестны
        <img src={src} alt="" className="max-h-60 self-start rounded border border-line" />
      )}
      <label aria-busy={busy || undefined} className="flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded border border-dashed border-line text-code text-muted hover:border-primary">
        {busy ? "…" : src ? replaceLabel : uploadLabel}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            setError(null);
            try {
              onUploaded((await uploadFile(file)).url);
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {error !== null && <p className="text-code text-danger">{errorText(error)}</p>}
    </div>
  );
}
