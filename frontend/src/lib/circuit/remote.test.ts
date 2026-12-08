import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api";
import { toDefinition, TEMPLATES } from "./model";
import { classifyError, pickMode, runOnServer } from "./remote";
import { simulate } from "./simulate";

// Без реального Better Auth: гость, токена нет
vi.mock("../auth-client", () => ({ authClient: { token: async () => ({ data: null }) } }));

const def = toDefinition(TEMPLATES.bell!());
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const fast = { pollMs: 1, timeoutMs: 50 };

afterEach(() => vi.unstubAllGlobals());

describe("pickMode", () => {
  it("до 5 кубитов — синхронно, больше — по входу", () => {
    expect(pickMode(5, false)).toBe("sync");
    expect(pickMode(6, true)).toBe("async");
    expect(pickMode(6, false)).toBe("login");
  });
});

describe("classifyError", () => {
  it("сеть, 5xx и таймаут — запасной путь", () => {
    expect(classifyError(new ApiError(0, "NETWORK_ERROR")).action).toBe("fallback");
    expect(classifyError(new ApiError(503, "SERVER_ERROR")).action).toBe("fallback");
    expect(classifyError(new ApiError(0, "TIMEOUT")).action).toBe("fallback");
  });
  it("422 — ошибка по коду и номер вентиля", () => {
    const e = new ApiError(422, "BAD_PARAMS", [{ field: "ops.2", code: "BAD_PARAMS" }]);
    expect(classifyError(e)).toEqual({ action: "show", code: "BAD_PARAMS", opIndex: 2 });
    expect(classifyError(new ApiError(422, "QUBITS_LIMIT"))).toEqual({ action: "show", code: "QUBITS_LIMIT", opIndex: null });
  });
  it("429, вход и отмена", () => {
    expect(classifyError(new ApiError(429, "RATE_LIMITED")).action).toBe("rate");
    expect(classifyError(new ApiError(401, "LOGIN_REQUIRED")).action).toBe("login");
    expect(classifyError(new ApiError(0, "ABORTED")).action).toBe("cancelled");
  });
});

describe("runOnServer", () => {
  const result = simulate(def, 16);

  it("sync: возвращает result и не передаёт noise", async () => {
    const fetchMock = vi.fn(() => json(200, { id: null, status: "done", result, error: null }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await runOnServer(def, 16, "sync", new AbortController().signal, fast);
    expect(r.shots).toBe(16);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/simulations?sync=true");
    expect(JSON.parse(init.body as string)).toEqual({ definition: def, shots: 16 });
  });

  it("async: опрашивает до done", async () => {
    const answers = [
      () => json(202, { job_id: "j1" }),
      () => json(200, { id: "j1", status: "running", result: null, error: null }),
      () => json(200, { id: "j1", status: "done", result, error: null }),
    ];
    vi.stubGlobal("fetch", vi.fn(() => answers.shift()!()));
    const r = await runOnServer(def, 16, "async", new AbortController().signal, fast);
    expect(r.probabilities).toEqual(result.probabilities);
  });

  it("задание с SIM_TIMEOUT — серверный сбой (запасной путь)", async () => {
    const answers = [() => json(202, { job_id: "j1" }), () => json(200, { id: "j1", status: "failed", result: null, error: "SIM_TIMEOUT" })];
    vi.stubGlobal("fetch", vi.fn(() => answers.shift()!()));
    const err = await runOnServer(def, 16, "async", new AbortController().signal, fast).catch((e) => e);
    expect(classifyError(err).action).toBe("fallback");
  });

  it("422 с индексом операции — ошибка, не запасной путь", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json(422, { code: "ANGLE_LIMIT", errors: [{ field: "ops.1", code: "ANGLE_LIMIT" }] })));
    const err = await runOnServer(def, 16, "sync", new AbortController().signal, fast).catch((e) => e);
    expect(classifyError(err)).toEqual({ action: "show", code: "ANGLE_LIMIT", opIndex: 1 });
  });

  it("сеть недоступна — запасной путь", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fail"))));
    const err = await runOnServer(def, 16, "sync", new AbortController().signal, fast).catch((e) => e);
    expect(classifyError(err).action).toBe("fallback");
  });

  it("сервер не отвечает дольше таймаута — запасной путь", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener("abort", () => rej(new DOMException("a", "AbortError"))))),
    );
    const err = await runOnServer(def, 16, "sync", new AbortController().signal, { ...fast, timeoutMs: 10 }).catch((e) => e);
    expect(err).toMatchObject({ code: "TIMEOUT" });
    expect(classifyError(err).action).toBe("fallback");
  });

  it("отмена прерывает опрос", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json(202, { job_id: "j1" })));
    const ctl = new AbortController();
    const p = runOnServer(def, 16, "async", ctl.signal, { ...fast, pollMs: 1000 });
    setTimeout(() => ctl.abort(), 10);
    expect(classifyError(await p.catch((e) => e)).action).toBe("cancelled");
  });
});
