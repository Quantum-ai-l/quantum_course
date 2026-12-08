"use client";

import { Download, Eraser, Minus, Play, Plus, Redo2, Save, Trash2, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { CircuitView } from "@/components/quantum/CircuitView";
import { Link } from "@/i18n/routing";
import { api, ApiError } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { parseAngle, formatAngle } from "@/lib/circuit/angle";
import { GATE, GATES, MAX_QUBITS, type GateId } from "@/lib/circuit/gates";
import {
  columnsCount,
  initialState,
  opAt,
  reducer,
  span,
  TEMPLATES,
  toDefinition,
  type Circuit,
} from "@/lib/circuit/model";
import { classifyError, pickMode, runOnServer, SYNC_MAX_QUBITS } from "@/lib/circuit/remote";
import { saveStatus, snapshotOf } from "@/lib/circuit/saving";
import { SimError, simulate } from "@/lib/circuit/simulate";
import { Canvas, type Cursor } from "./Canvas";
import { ExportDialog } from "./ExportDialog";
import { Palette } from "./Palette";
import { QubitLimitDialog } from "./QubitLimitDialog";
import { ResultsPanel, type RunState } from "./ResultsPanel";

const DRAFT_KEY = "qq.composer.draft";
const TEMPLATE_KEYS = Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[];
const KEY_TO_GATE = Object.fromEntries(GATES.filter((g) => g.key).map((g) => [g.key!, g.id])) as Record<string, GateId>;

/**
 * Конструктор схем (ТЗ фронтенда, 5.3): палитра 240 / холст 720 / результаты 480.
 * `initial` — схема из ссылки (/composer/[id] или ?circuit=…); без неё открывается черновик
 * из localStorage, а если его нет — шаблон «Белл».
 *
 * `id` и `editable` — сохранённая схема с сервера: своя (`editable`) сохраняется через PUT,
 * схема из занятия (`editable = false`) — как новая своя копия (POST).
 *
 * `lab` — режим шага «Схема» лабораторной: без шаблонов, запуска и панели результатов
 * (запуск — отдельный шаг), черновик хранит сама лабораторная через onChange.
 */
export function Composer({
  initial,
  initialTitle,
  id = null,
  editable = false,
  lab,
}: {
  initial: Circuit | null;
  initialTitle: string | null;
  id?: string | null;
  editable?: boolean;
  lab?: { onChange: (c: Circuit) => void };
}) {
  const t = useTranslations("composer");
  const locale = useLocale();
  const { data: session } = authClient.useSession();
  const [state, dispatch] = useReducer(reducer, null, () =>
    initialState(initial ?? TEMPLATES.bell!(), initialTitle ?? (initial ? t("untitled") : t("templates.bell"))),
  );
  // Своя сохранённая схема: id, под которым её обновляем (PUT); null — следующее сохранение создаст новую
  const [ownId, setOwnId] = useState<string | null>(editable ? id : null);
  // Снимок последнего сохранённого (или открытого) состояния — от него считаем «есть изменения»
  const [savedSnap, setSavedSnap] = useState<string | null>(() => snapshotOf(state.title, toDefinition(state.circuit)));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { circuit, selected, pending } = state;
  const [armed, setArmed] = useState<GateId | null>(null);
  const [cursor, setCursor] = useState<Cursor>({ q: 0, col: 0 });
  const [shots, setShots] = useState(1024);
  const [run, setRun] = useState<RunState>({ status: "idle" });
  const [errorOpId, setErrorOpId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const closeLimit = useCallback(() => setLimitOpen(false), []);
  const [angleText, setAngleText] = useState("");
  const restored = useRef(false);
  // Текущий запуск: новый запуск, правка схемы и уход со страницы отменяют его (запрос и опрос)
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  // В лабораторной главная область страницы — у самой лабораторной
  const Main = lab ? "div" : "main";

  const def = useMemo(() => toDefinition(circuit), [circuit]);
  const columns = Math.max(columnsCount(circuit) + 3, 10);
  const selectedOp = circuit.ops.find((o) => o.id === selected) ?? null;
  const pendingOp = pending ? circuit.ops.find((o) => o.id === pending.id) ?? null : null;

  // Черновик: восстановить при открытии без ссылки на схему, сохранять каждые 5 секунд
  useEffect(() => {
    if (initial || lab || ownId || restored.current) return;
    restored.current = true;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as { title: string; circuit: Circuit };
      if (draft?.circuit?.numQubits) dispatch({ type: "load", circuit: draft.circuit, title: draft.title });
    } catch {
      // повреждённый черновик или нет доступа — начинаем с шаблона
    }
  }, [initial, lab, ownId]);

  // В лабораторной схема уходит наверх при каждом изменении
  const onLabChange = lab?.onChange;
  useEffect(() => {
    onLabChange?.(circuit);
  }, [circuit, onLabChange]);

  useEffect(() => {
    if (initial || lab || ownId) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: state.title, circuit }));
      } catch {
        // приватный режим или переполнено хранилище — черновик просто не сохранится
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [circuit, state.title, initial, lab, ownId]);

  // Изменилась схема — результат устарел
  useEffect(() => {
    // идущий расчёт относится к старой схеме — отменяем
    abortRef.current?.abort();
    setRun((r) => (r.status === "done" ? { ...r, stale: true } : r.status === "running" ? { status: "idle" } : r));
    setErrorOpId(null);
  }, [circuit]);

  useEffect(() => {
    setAngleText(selectedOp?.params.length ? formatAngle(selectedOp.params[0]!, "pi") : "");
  }, [selectedOp?.id, selectedOp?.params]);

  // Номер операции в формате сервера → вентиль на холсте (порядок как в toDefinition)
  const opIdByIndex = useCallback(
    (k: number | undefined | null) => {
      if (k === undefined || k === null) return null;
      const sorted = [...circuit.ops].sort((a, b) => a.col - b.col || span(a)[0] - span(b)[0]);
      return sorted[k]?.id ?? null;
    },
    [circuit],
  );

  // Запасной путь: расчёт в браузере (сервер недоступен)
  const runInBrowser = useCallback(() => {
    // для больших схем даём отрисоваться индикатору
    setTimeout(() => {
      try {
        setRun({ status: "done", result: simulate(def, shots), stale: false, source: "browser" });
      } catch (e) {
        if (e instanceof SimError) {
          setErrorOpId(opIdByIndex(e.detail));
          setRun({ status: "error", message: t(`errors.${e.code}`) });
        } else {
          setRun({ status: "error", message: t("errors.unknown") });
        }
      }
    }, circuit.numQubits > 5 ? 150 : 0);
  }, [def, shots, circuit.numQubits, opIdByIndex, t]);

  const runCircuit = useCallback(async () => {
    abortRef.current?.abort();
    setErrorOpId(null);
    if (def.ops.length === 0) {
      setRun({ status: "error", message: t("errors.empty") });
      return;
    }
    const mode = pickMode(circuit.numQubits, Boolean(session));
    if (mode === "login") {
      setRun({ status: "login" });
      return;
    }
    const ctl = new AbortController();
    abortRef.current = ctl;
    setRun({ status: "running" });
    try {
      const result = await runOnServer(def, shots, mode, ctl.signal);
      if (!ctl.signal.aborted) setRun({ status: "done", result, stale: false, source: "server" });
    } catch (e) {
      if (ctl.signal.aborted) return;
      const h = classifyError(e);
      if (h.action === "fallback") runInBrowser();
      else if (h.action === "login") setRun({ status: "login" });
      else if (h.action === "rate") setRun({ status: "error", message: t("errors.RATE_LIMITED") });
      else if (h.action === "show") {
        setErrorOpId(opIdByIndex(h.opIndex));
        setRun({ status: "error", message: t.has(`errors.${h.code}`) ? t(`errors.${h.code}`) : t("errors.unknown") });
      }
    }
  }, [def, shots, circuit.numQubits, session, runInBrowser, opIdByIndex, t]);

  const current = useMemo(() => snapshotOf(state.title, def), [state.title, def]);
  const status = saveStatus(current, savedSnap, ownId !== null, saving);
  const canSave = Boolean(session) && !lab;
  const guestAtLimit = !session && !lab && circuit.numQubits >= SYNC_MAX_QUBITS;

  // Сохранение: новая схема или копия схемы из занятия — POST, своя — PUT (ТЗ фронтенда, 5.3)
  const save = useCallback(async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setSaveError(null);
    setErrorOpId(null);
    const snap = current;
    const body = { title: state.title.trim() || t("untitled"), definition: def };
    try {
      const out = ownId
        ? await api<{ id: string }>(`/circuits/${ownId}`, { method: "PUT", body })
        : await api<{ id: string }>("/circuits", { method: "POST", body });
      setSavedSnap(snap);
      if (!ownId) {
        setOwnId(out.id);
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          // нет доступа к хранилищу — черновик останется, но схема уже на сервере
        }
        // Адрес меняется без перезагрузки: страница сервера заново не строится
        window.history.replaceState(null, "", `/${locale}/composer/${out.id}`);
      }
    } catch (e) {
      const h = classifyError(e);
      if (e instanceof ApiError && e.status === 404 && ownId) {
        setOwnId(null); // схему удалили в другой вкладке — следующее сохранение создаст новую
        setSaveError(t("saveErrors.NOT_FOUND"));
      } else if (h.action === "show") {
        setErrorOpId(opIdByIndex(h.opIndex));
        const key = `saveErrors.${h.code}`;
        setSaveError(t.has(key) ? t(key) : t.has(`errors.${h.code}`) ? t(`errors.${h.code}`) : t("saveErrors.unknown"));
      } else if (h.action === "login") setSaveError(t("saveErrors.login"));
      else if (h.action === "rate") setSaveError(t("saveErrors.rate"));
      else setSaveError(t("saveErrors.network"));
    } finally {
      setSaving(false);
    }
  }, [canSave, saving, current, state.title, def, ownId, locale, opIdByIndex, t]);

  // Уход со страницы с несохранёнными изменениями — стандартное предупреждение браузера
  useEffect(() => {
    if (!canSave || status !== "dirty") return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [canSave, status]);

  const onCell = (q: number, col: number) => {
    setCursor({ q, col });
    if (pendingOp) {
      if (col === pendingOp.col && q !== pendingOp.targets[0]) return dispatch({ type: "pick", qubit: q });
      dispatch({ type: "finishPending" });
    }
    if (armed) return dispatch({ type: "place", gate: armed, qubit: q, col });
    const op = opAt(circuit, q, col);
    dispatch({ type: "select", id: op?.id ?? null });
  };

  const onKey = (e: React.KeyboardEvent, q: number, col: number) => {
    const move: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (move[e.key]) {
      e.preventDefault();
      const [dq, dc] = move[e.key]!;
      setCursor({ q: Math.max(0, Math.min(circuit.numQubits - 1, q + dq)), col: Math.max(0, Math.min(columns - 1, col + dc)) });
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const op = opAt(circuit, q, col);
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      if (op) dispatch({ type: "remove", id: op.id });
      return;
    }
    if (e.key === "Escape") {
      if (pending) dispatch({ type: "cancelPending" });
      else if (armed) setArmed(null);
      else dispatch({ type: "select", id: null });
      return;
    }
    if (e.key === "Enter" && pending) {
      e.preventDefault();
      dispatch({ type: "finishPending" });
      return;
    }
    const gate = KEY_TO_GATE[e.key.toLowerCase()];
    if (gate) {
      e.preventDefault();
      dispatch({ type: "place", gate, qubit: q, col });
    }
  };

  // Отмена, повтор и запуск — по всему конструктору, кроме полей ввода
  const onRootKey = (e: React.KeyboardEvent) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault(); // вместо «Сохранить страницу» браузера
      void save();
    } else if (mod && e.key === "Enter" && !lab) {
      e.preventDefault();
      void runCircuit();
    } else if (!typing && mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      dispatch({ type: e.shiftKey ? "redo" : "undo" });
    } else if (!typing && mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      dispatch({ type: "redo" });
    }
  };

  const angleValue = parseAngle(angleText);
  const pendingHint = pendingOp
    ? t(pending!.role === "targets" ? "pickTarget" : "pickControl", { gate: GATE[pendingOp.gate].label, n: pending!.index + 1 })
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onRootKey}>
      {/* На телефоне — только просмотр схемы (ТЗ фронтенда, 3) */}
      <div className="flex flex-col gap-4 p-4 md:hidden">
        <p className="border-l-2 border-ink bg-surface px-4 py-2">{t("mobileNote")}</p>
        <h1 className="text-h4">{state.title}</h1>
        <div className="overflow-x-auto rounded border border-line p-4">
          <CircuitView circuit={def} title={state.title} />
        </div>
      </div>

      <div className="hidden min-h-0 flex-1 md:flex">
        {/* Палитра */}
        <aside className="w-60 shrink-0 overflow-y-auto border-r border-line bg-surface">
          <Palette armed={armed} onArm={setArmed} />
        </aside>

        {/* Холст */}
        <Main {...(lab ? {} : { id: "content" })} className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-4 border-b border-line px-6 py-4">
            <label className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("name")}</span>
              <input
                value={state.title}
                onChange={(e) => dispatch({ type: "rename", title: e.target.value })}
                maxLength={120}
                className="h-11 min-w-0 rounded border border-line px-4 font-serif text-h4 font-semibold text-ink focus:border-primary"
              />
            </label>
            {!lab && (
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("template")}</span>
              <select
                value=""
                onChange={(e) => {
                  const key = e.target.value as keyof typeof TEMPLATES;
                  if (key) dispatch({ type: "load", circuit: TEMPLATES[key]!(), title: t(`templates.${key}`) });
                }}
                className="h-11 rounded border border-line bg-white px-4"
              >
                <option value="">{t("templatePick")}</option>
                {TEMPLATE_KEYS.map((k) => (
                  <option key={k} value={k}>{t(`templates.${k}`)}</option>
                ))}
              </select>
            </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-2">
            <IconBtn label={t("undo")} onClick={() => dispatch({ type: "undo" })} disabled={!state.past.length}><Undo2 size={16} strokeWidth={1.5} /></IconBtn>
            <IconBtn label={t("redo")} onClick={() => dispatch({ type: "redo" })} disabled={!state.future.length}><Redo2 size={16} strokeWidth={1.5} /></IconBtn>
            <IconBtn label={t("clear")} onClick={() => dispatch({ type: "clear" })} disabled={!circuit.ops.length}><Eraser size={16} strokeWidth={1.5} /></IconBtn>
            <span aria-hidden="true" className="mx-2 h-6 w-px bg-line" />
            <span id="qubits-label" className="text-label uppercase text-muted">{t("qubits")}</span>
            <div role="group" aria-labelledby="qubits-label" className="inline-flex h-11 items-center rounded border border-line">
              <button type="button" aria-label={t("qubitsLess")} disabled={circuit.numQubits <= 1} onClick={() => dispatch({ type: "setQubits", n: circuit.numQubits - 1 })} className="flex h-full w-11 items-center justify-center hover:bg-surface disabled:opacity-40">
                <Minus aria-hidden="true" size={16} />
              </button>
              <span aria-live="polite" className="w-6 text-center font-mono text-code">{circuit.numQubits}</span>
              {/* гостю больше 5 кубитов нельзя (сервер считает их только после входа): кнопка выглядит неактивной, клик — окно «войдите» */}
              <button
                type="button"
                aria-label={t("qubitsMore")}
                aria-disabled={guestAtLimit || undefined}
                aria-haspopup={guestAtLimit ? "dialog" : undefined}
                disabled={circuit.numQubits >= MAX_QUBITS}
                onClick={() => (guestAtLimit ? setLimitOpen(true) : dispatch({ type: "setQubits", n: circuit.numQubits + 1 }))}
                className={`flex h-full w-11 items-center justify-center hover:bg-surface disabled:opacity-40 ${guestAtLimit ? "opacity-40" : ""}`}
              >
                <Plus aria-hidden="true" size={16} />
              </button>
            </div>
            <span className="flex-1" />
            {lab ? null : session ? (
              <>
                <span aria-live="polite" className={`text-code ${saveError ? "text-danger" : "text-muted"}`}>
                  {saveError ?? (status === "clean" ? "" : t(`saveStatus.${status}`))}
                </span>
                <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex h-11 items-center gap-2 rounded border border-ink px-4 font-medium text-ink hover:bg-surface disabled:opacity-60">
                  <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
                </button>
              </>
            ) : (
              <Link href={{ pathname: "/login", query: { next: id ? `/composer/${id}` : "/composer" } }} className="text-code text-primary hover:underline">
                {t("loginToSave")}
              </Link>
            )}
            <button type="button" onClick={() => setExporting(true)} className="inline-flex h-11 items-center gap-2 rounded border border-ink px-4 font-medium text-ink hover:bg-surface">
              <Download aria-hidden="true" size={16} strokeWidth={1.5} /> {t("exportBtn")}
            </button>
            {!lab && (
            <button type="button" onClick={() => void runCircuit()} disabled={run.status === "running"} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-60">
              <Play aria-hidden="true" size={16} strokeWidth={1.5} /> {t("run")}
            </button>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto p-6">
            {/* Подсказка о текущем режиме: выбор управляющего кубита или выбранный вентиль из палитры */}
            <p aria-live="polite" className="min-h-6 text-code text-muted">
              {pendingHint ?? (armed ? t("armedHint", { gate: GATE[armed].label }) : t("canvasHint"))}
            </p>

            <Canvas
              circuit={circuit}
              columns={columns}
              selected={selected}
              pending={pending}
              armed={armed}
              cursor={cursor}
              errorOpId={errorOpId}
              onCursor={setCursor}
              onCell={onCell}
              onDropGate={(g, q, col) => dispatch({ type: "place", gate: g, qubit: q, col })}
              onDropOp={(id, q, col) => dispatch({ type: "move", id, qubit: q, col })}
              onKey={onKey}
              onRemove={(id) => dispatch({ type: "remove", id })}
            />

            {/* Выбранный вентиль: параметр угла и удаление */}
            {selectedOp && !pendingOp && (
              <section aria-label={t("selectedLabel")} className="flex flex-wrap items-end gap-4 rounded border border-line p-4">
                <p className="flex flex-col gap-1">
                  <span className="text-label uppercase text-muted">{t("selectedLabel")}</span>
                  <span className="font-mono text-code text-ink">
                    {GATE[selectedOp.gate].label} · {selectedOp.controls.length ? `q${selectedOp.controls.join(", q")} → ` : ""}q{selectedOp.targets.join(", q")}
                  </span>
                </p>
                {selectedOp.params.length > 0 && (
                  <label className="flex flex-col gap-1">
                    <span className="text-label uppercase text-muted">{t("angle")}</span>
                    <input
                      value={angleText}
                      onChange={(e) => {
                        setAngleText(e.target.value);
                        const v = parseAngle(e.target.value);
                        if (v !== null) dispatch({ type: "setParam", id: selectedOp.id, index: 0, value: v });
                      }}
                      aria-invalid={angleValue === null}
                      aria-describedby="angle-hint"
                      className={`h-11 w-30 rounded border px-4 font-mono text-code ${angleValue === null ? "border-danger" : "border-line focus:border-primary"}`}
                    />
                  </label>
                )}
                {selectedOp.params.length > 0 && (
                  <p id="angle-hint" className={`pb-2 text-code ${angleValue === null ? "text-danger" : "text-muted"}`}>
                    {angleValue === null ? t("angleError") : t("angleHint", { value: angleValue.toFixed(4) })}
                  </p>
                )}
                <button type="button" onClick={() => dispatch({ type: "remove", id: selectedOp.id })} className="ml-auto inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger">
                  <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
                </button>
              </section>
            )}

            <p className="font-mono text-label text-muted">
              {t("stats", { gates: def.ops.length, depth: def.layout.columns.length })}
            </p>
          </div>
        </Main>

        {/* Результаты (в лабораторной — отдельный шаг «Симулятор») */}
        {!lab && (
        <aside className="w-120 shrink-0 overflow-y-auto border-l border-line">
          <ResultsPanel run={run} shots={shots} onShots={setShots} numQubits={circuit.numQubits} loginNeeded={!session && circuit.numQubits > SYNC_MAX_QUBITS} />
        </aside>
        )}
      </div>

      {limitOpen && <QubitLimitDialog limit={SYNC_MAX_QUBITS} max={MAX_QUBITS} next="/composer" onClose={closeLimit} />}
      {exporting && <ExportDialog def={def} shots={shots} title={state.title} onClose={() => setExporting(false)} />}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-11 w-11 items-center justify-center rounded text-ink hover:bg-surface disabled:opacity-40"
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}
