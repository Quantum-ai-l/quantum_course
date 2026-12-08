/**
 * Расчёт схемы на сервере (ТЗ фронтенда, 5.3, «Расчёт на сервере»): POST /simulations,
 * для больших схем — задание и опрос. Если сервер недоступен, вызывающий считает в браузере.
 */
import { api, ApiError } from "../api";
import type { CircuitDef } from "../demo";
import type { SimResult } from "./simulate";

/** До скольких кубитов сервер считает синхронно (SIM_SYNC_MAX_QUBITS на бэкенде). */
export const SYNC_MAX_QUBITS = 5;
export const REQUEST_TIMEOUT_MS = 15_000;
export const POLL_INTERVAL_MS = 500;
/** Сколько ждём задание из очереди, прежде чем уйти в браузер */
export const POLL_LIMIT_MS = 120_000;

export type Mode = "sync" | "async" | "login";

/** Как отправлять схему: до 5 кубитов — синхронно, больше — очередь (только вошедшему). */
export function pickMode(numQubits: number, loggedIn: boolean): Mode {
  if (numQubits <= SYNC_MAX_QUBITS) return "sync";
  return loggedIn ? "async" : "login";
}

export type Handling =
  | { action: "fallback" }
  | { action: "login" }
  | { action: "rate" }
  | { action: "cancelled" }
  | { action: "show"; code: string; opIndex: number | null };

/** Номер операции из ошибки сервера (`ops.3`) */
function opIndexOf(e: ApiError): number | null {
  for (const f of e.errors) {
    const m = /^ops\.(\d+)$/.exec(f.field);
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * Что делать с ошибкой запроса: сеть, 5xx и таймаут — считаем в браузере;
 * 4xx показываем пользователю, в браузер не уходим.
 */
export function classifyError(e: unknown): Handling {
  if (!(e instanceof ApiError)) return { action: "fallback" };
  if (e.code === "ABORTED") return { action: "cancelled" };
  if (e.status === 0 || e.status >= 500 || e.code === "TIMEOUT") return { action: "fallback" };
  if (e.status === 429) return { action: "rate" };
  if (e.status === 401 && e.code === "LOGIN_REQUIRED") return { action: "login" };
  return { action: "show", code: e.code, opIndex: opIndexOf(e) };
}

type SimResponse = { id: string | null; status: "queued" | "running" | "done" | "failed"; result: SimResult | null; error: string | null };

/** Запрос с таймаутом; отмена снаружи (signal) прерывает его с кодом ABORTED. */
async function call<T>(path: string, opts: { method?: string; body?: unknown }, signal: AbortSignal, timeoutMs: number): Promise<T> {
  const ctl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctl.abort();
  if (signal.aborted) throw new ApiError(0, "ABORTED");
  signal.addEventListener("abort", onAbort);
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  try {
    return await api<T>(path, { ...opts, signal: ctl.signal });
  } catch (e) {
    if (timedOut && e instanceof ApiError && e.code === "ABORTED") throw new ApiError(0, "TIMEOUT");
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new ApiError(0, "ABORTED"));
    const id = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(id);
      reject(new ApiError(0, "ABORTED"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

function resultOf(r: SimResponse): SimResult {
  if (r.status === "failed") {
    // отказ воркера: таймаут и внутренние сбои — серверная сторона (в браузер), остальное — ошибка схемы
    const code = r.error ?? "SIM_INTERNAL_ERROR";
    throw new ApiError(code.startsWith("SIM_") ? 500 : 422, code);
  }
  if (!r.result) throw new ApiError(500, "SERVER_ERROR");
  return r.result;
}

/**
 * Считает схему на сервере. Бросает ApiError — разбирать через classifyError.
 * Шум не передаём: конструктор всегда считает идеальным симулятором.
 */
export async function runOnServer(
  def: CircuitDef,
  shots: number,
  mode: "sync" | "async",
  signal: AbortSignal,
  { timeoutMs = REQUEST_TIMEOUT_MS, pollMs = POLL_INTERVAL_MS, pollLimitMs = POLL_LIMIT_MS } = {},
): Promise<SimResult> {
  const body = { definition: def, shots };
  if (mode === "sync") {
    return resultOf(await call<SimResponse>("/simulations?sync=true", { method: "POST", body }, signal, timeoutMs));
  }
  const { job_id } = await call<{ job_id: string }>("/simulations", { method: "POST", body }, signal, timeoutMs);
  const deadline = Date.now() + pollLimitMs;
  for (;;) {
    await sleep(pollMs, signal);
    const r = await call<SimResponse>(`/simulations/${job_id}`, {}, signal, timeoutMs);
    if (r.status === "done" || r.status === "failed") return resultOf(r);
    if (Date.now() > deadline) throw new ApiError(0, "TIMEOUT");
  }
}
