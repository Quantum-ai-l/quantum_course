"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { formatAngle } from "@/lib/circuit/angle";
import { GATE, type GateId } from "@/lib/circuit/gates";
import { opAt, span, type Circuit, type EditorOp, type Pending } from "@/lib/circuit/model";
import { DRAG_GATE } from "./Palette";

export const DRAG_OP = "application/x-qq-op";
const COL = 60; // колонка = модуль сетки 60 px
const ROW = 60;
const LEFT = 60; // подписи q0…

export type Cursor = { q: number; col: number };

/** Точка управления 12 px — размер значка, а не отступ, поэтому не из шкалы отступов */
const DOT = { width: 12, height: 12 };

/** Кружок крестика удаления — 20 px, размер значка */
const REMOVE_SIZE = { width: 20, height: 20 };

/** Вентили, нарисованные квадратом 48 px (у остальных значок меньше) */
const BOXED = new Set<GateId>(["h", "x", "y", "z", "s", "t", "sdg", "tdg", "sx", "rx", "ry", "rz", "p", "measure"]);

/** Значок вентиля в клетке (только рисунок; нажатия обрабатывает клетка поверх). */
function Glyph({ op, qubit, selected, error }: { op: EditorOp; qubit: number; selected: boolean; error: boolean }) {
  const border = error ? "border-danger" : selected ? "border-primary" : "border-ink";
  const text = error ? "text-danger" : selected ? "text-primary" : "text-ink";
  if (op.controls.includes(qubit)) {
    return <span className={`rounded-full ${selected ? "bg-primary" : "bg-ink"}`} style={DOT} />;
  }
  if (op.gate === "cx" || op.gate === "ccx") {
    return (
      <span className={`relative flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white ${border}`}>
        <span className={`absolute h-full w-0.5 ${selected ? "bg-primary" : "bg-ink"}`} />
        <span className={`absolute h-0.5 w-full ${selected ? "bg-primary" : "bg-ink"}`} />
      </span>
    );
  }
  if (op.gate === "cz") return <span className={`rounded-full ${selected ? "bg-primary" : "bg-ink"}`} style={DOT} />;
  if (op.gate === "swap") return <span className={`font-mono text-h4 leading-none ${text}`}>×</span>;
  if (op.gate === "measure") {
    return (
      <span className={`flex h-12 w-12 items-center justify-center rounded border bg-white ${border}`}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" strokeWidth="1.5" className={error ? "stroke-danger" : selected ? "stroke-primary" : "stroke-ink"}>
          <path d="M4 16 A 8 8 0 0 1 20 16" />
          <line x1="12" y1="16" x2="17" y2="7" />
        </svg>
      </span>
    );
  }
  const info = GATE[op.gate];
  return (
    <span className={`flex h-12 w-12 flex-col items-center justify-center rounded border bg-white font-mono leading-none ${border} ${text}`}>
      <span className={info.label.length > 1 ? "text-label" : "text-code font-medium"}>{info.label}</span>
      {op.params.length > 0 && <span className="mt-1 text-label text-muted">{formatAngle(op.params[0]!)}</span>}
    </span>
  );
}

/**
 * Холст (ТЗ фронтенда, 5.3): линии кубитов и сетка колонок. Каждая клетка — кнопка
 * (роль gridcell): клик, перетаскивание, стрелки и буквы работают через неё.
 */
export function Canvas({
  circuit,
  columns,
  selected,
  pending,
  armed,
  cursor,
  errorOpId,
  onCursor,
  onCell,
  onDropGate,
  onDropOp,
  onKey,
  onRemove,
}: {
  circuit: Circuit;
  columns: number;
  selected: string | null;
  pending: Pending;
  armed: GateId | null;
  cursor: Cursor;
  errorOpId: string | null;
  onCursor: (c: Cursor) => void;
  onCell: (q: number, col: number) => void;
  onDropGate: (g: GateId, q: number, col: number) => void;
  onDropOp: (id: string, q: number, col: number) => void;
  onKey: (e: React.KeyboardEvent, q: number, col: number) => void;
  onRemove: (id: string) => void;
}) {
  const t = useTranslations("composer");
  const grid = useRef<HTMLDivElement>(null);
  const width = LEFT + columns * COL + COL / 2;
  const height = circuit.numQubits * ROW;
  const pendingOp = pending ? circuit.ops.find((o) => o.id === pending.id) : null;

  // Фокус следует за курсором клавиатуры (roving tabindex)
  useEffect(() => {
    if (!grid.current?.contains(document.activeElement)) return;
    grid.current.querySelector<HTMLElement>(`[data-cell="${cursor.q}-${cursor.col}"]`)?.focus();
  }, [cursor]);

  const describe = (q: number, col: number) => {
    const op = opAt(circuit, q, col);
    const where = t("cell", { q, col: col + 1 });
    if (!op) return `${where}: ${t("emptyCell")}`;
    const role = op.controls.includes(q) ? t("roleControl") : op.targets.includes(q) ? "" : t("roleWire");
    return `${where}: ${t(`gate.${op.gate}`)}${role ? ` (${role})` : ""}`;
  };

  return (
    <div className="overflow-x-auto">
      <div
        ref={grid}
        role="grid"
        aria-label={t("canvas")}
        aria-rowcount={circuit.numQubits}
        aria-colcount={columns}
        className="relative select-none"
        style={{ width, height }}
      >
        {/* Линии кубитов и подписи */}
        {Array.from({ length: circuit.numQubits }, (_, q) => (
          <div key={q} aria-hidden="true" className="absolute left-0 flex items-center" style={{ top: q * ROW, height: ROW, width }}>
            <span className="w-15 pl-2 font-mono text-code text-muted">q{q}</span>
            <span className="h-px flex-1 bg-ink" />
          </div>
        ))}

        {/* Вертикальные связи многокубитных вентилей */}
        {circuit.ops
          .filter((op) => op.controls.length || op.targets.length > 1)
          .map((op) => {
            const [a, b] = span(op);
            return (
              <span
                key={`link-${op.id}`}
                aria-hidden="true"
                className={`absolute w-0.5 ${op.id === selected ? "bg-primary" : "bg-ink"}`}
                style={{ left: LEFT + op.col * COL + COL / 2 - 1, top: a * ROW + ROW / 2, height: (b - a) * ROW }}
              />
            );
          })}

        {/* Клетки */}
        {Array.from({ length: circuit.numQubits }, (_, q) => (
          <div key={q} role="row" aria-rowindex={q + 1}>
            {Array.from({ length: columns }, (_, col) => {
              const op = opAt(circuit, q, col);
              const onLine = op && (op.targets.includes(q) || op.controls.includes(q));
              const isCursor = cursor.q === q && cursor.col === col;
              const pickable = pendingOp && pendingOp.col === col && !pendingOp.targets.slice(0, 1).includes(q);
              // Крестик удаления — у основного значка вентиля (целевой кубит), в правом верхнем углу
              const removable = op && op.targets[0] === q;
              const half = op && (BOXED.has(op.gate) ? 24 : 14);
              return (
                <div
                  key={col}
                  role="gridcell"
                  aria-rowindex={q + 1}
                  aria-colindex={col + 1}
                  aria-selected={op?.id === selected}
                  className="group absolute"
                  style={{ left: LEFT + col * COL, top: q * ROW, width: COL, height: ROW }}
                >
                <button
                  type="button"
                  aria-label={describe(q, col)}
                  data-cell={`${q}-${col}`}
                  tabIndex={isCursor ? 0 : -1}
                  draggable={Boolean(op && op.targets[0] === q)}
                  onDragStart={(e) => {
                    if (!op) return;
                    e.dataTransfer.setData(DRAG_OP, op.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes(DRAG_GATE) || e.dataTransfer.types.includes(DRAG_OP)) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const g = e.dataTransfer.getData(DRAG_GATE) as GateId;
                    const id = e.dataTransfer.getData(DRAG_OP);
                    if (g) onDropGate(g, q, col);
                    else if (id) onDropOp(id, q, col);
                    onCursor({ q, col });
                  }}
                  onFocus={() => !isCursor && onCursor({ q, col })}
                  onClick={() => onCell(q, col)}
                  onKeyDown={(e) => onKey(e, q, col)}
                  className={`flex h-full w-full items-center justify-center rounded ${
                    pickable ? "bg-primary/10 outline-dashed outline-1 outline-primary" : armed && !op ? "hover:bg-surface" : ""
                  }`}
                >
                  {op && onLine && <Glyph op={op} qubit={q} selected={op.id === selected} error={op.id === errorOpId} />}
                </button>
                {removable && (
                  // Отдельная кнопка поверх клетки: перетаскивание клетки не меняется.
                  // Не в порядке Tab — с клавиатуры вентиль удаляется клавишей Delete.
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={t("removeGate", { gate: t(`gate.${op.gate}`) })}
                    title={t("removeGate", { gate: t(`gate.${op.gate}`) })}
                    draggable={false}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(op.id);
                    }}
                    className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white text-muted opacity-0 transition-opacity hover:border-danger hover:text-danger focus:opacity-100 group-hover:opacity-100"
                    style={{ left: COL / 2 + half!, top: ROW / 2 - half!, ...REMOVE_SIZE }}
                  >
                    <X aria-hidden="true" size={12} strokeWidth={2} />
                  </button>
                )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
