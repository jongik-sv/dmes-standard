import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runInSandbox } from "../../src/code-sandbox";
import { SANDBOX_ATTRIBUTE, SANDBOX_FRAME_HTML, SANDBOX_WORKER_SOURCE } from "../../src/code-sandbox/frame-source";
import type { SandboxChannel } from "../../src/code-sandbox";

/** 가짜 통로 — 보낸 메시지를 적고, 시험이 안쪽 메시지를 흉내 낸다. */
function fakeChannel() {
  const sent: Record<string, unknown>[] = [];
  let cb: ((m: unknown) => void) | null = null;
  const state = { closed: 0 };
  const channel: SandboxChannel = {
    post: (m) => void sent.push(m as Record<string, unknown>),
    onMessage: (f) => void (cb = f),
    close: () => void (state.closed += 1),
  };
  return { channel, sent, state, emit: (m: unknown) => cb?.(m), open: async () => channel };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("runInSandbox", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function start(extra: Partial<Parameters<typeof runInSandbox>[1]> = {}) {
    const f = fakeChannel();
    const call = vi.fn(async (_n: string, _a: unknown[]): Promise<unknown> => 7);
    const result = runInSandbox("return 1", { functions: ["rows", "search"], call, openChannel: f.open, ...extra });
    await flush();
    return { ...f, call, result };
  }

  it("코드를 보내고 돌려준 값을 준다", async () => {
    const t = await start();
    expect(t.sent[0]).toEqual({ t: "run", code: "return 1", functions: ["rows", "search"] });
    t.emit({ t: "done", json: '{"a":1}' });
    expect(await t.result).toEqual({ ok: true, value: { a: 1 } });
    expect(t.state.closed).toBe(1);
  });

  it("끝나지 않은 호출이 있는데 done 이 오면 실패한다", async () => {
    const t = await start({ call: () => new Promise(() => {}) });
    t.emit({ t: "call", id: 1, name: "rows", args: [] });
    t.emit({ t: "done", json: "1" });
    expect(await t.result).toMatchObject({ ok: false, error: expect.stringContaining("await") });
  });

  it("이름별 상한이 있는 함수는 전체 호출 수에서 빠지고, 쓸모없는 메시지가 쏟아지면 끊는다", async () => {
    const t = await start({ limits: { maxCalls: 1, maxCallsByName: { rows: 3 } } });
    for (let i = 1; i <= 3; i++) t.emit({ t: "call", id: i, name: "rows", args: [] });
    t.emit({ t: "call", id: 4, name: "search", args: [] });
    await flush();
    t.emit({ t: "done", json: "1" });
    expect(await t.result).toEqual({ ok: true, value: 1 });
    const j = await start();
    for (let i = 0; i <= 200; i++) j.emit({ t: "x" });
    expect(await j.result).toMatchObject({ ok: false, kind: "limit" });
  });

  it("값 없이 끝나면 undefined, 던지면 error", async () => {
    const a = await start();
    a.emit({ t: "done", json: undefined });
    expect(await a.result).toEqual({ ok: true, value: undefined });
    const b = await start();
    b.emit({ t: "fail", error: "TypeError: x" });
    expect(await b.result).toEqual({ ok: false, kind: "error", error: "TypeError: x" });
  });

  it("함수 호출을 처리하고 답을 돌려준다", async () => {
    const t = await start();
    t.emit({ t: "call", id: 1, name: "rows", args: ["main"] });
    await flush();
    expect(t.call).toHaveBeenCalledWith("rows", ["main"]);
    expect(t.sent[1]).toEqual({ t: "ret", id: 1, ok: true, value: 7 });
    t.emit({ t: "done", json: "1" });
    await t.result;
  });

  it("함수가 던지면 그 호출만 실패로 돌려준다", async () => {
    const t = await start({ call: () => Promise.reject(new Error("없는 조건")) });
    t.emit({ t: "call", id: 1, name: "rows", args: [] });
    await flush();
    expect(t.sent[1]).toEqual({ t: "ret", id: 1, ok: false, error: "없는 조건" });
    t.emit({ t: "done", json: "1" });
    expect((await t.result).ok).toBe(true);
  });

  it("허용 목록 밖 이름(프로토타입 이름 포함)은 부르지 않는다", async () => {
    const t = await start();
    for (const [i, name] of ["save", "constructor", "__proto__", "toString"].entries()) t.emit({ t: "call", id: i + 1, name, args: [] });
    await flush();
    expect(t.call).not.toHaveBeenCalled();
    expect(t.sent.slice(1).every((m) => m.ok === false)).toBe(true);
    t.emit({ t: "done", json: "1" });
    expect((await t.result).ok).toBe(true);
  });

  it("모양이 틀린 메시지와 같은 id 를 다시 쓴 호출은 무시한다", async () => {
    const t = await start();
    for (const m of [null, 3, "x", [], { t: "call" }, { t: "call", id: "1", name: "rows", args: [] }, { t: "call", id: 1, name: "rows", args: {} }, { t: "done", json: 3 }, { t: "zzz" }]) t.emit(m);
    t.emit({ t: "call", id: 5, name: "rows", args: [] });
    t.emit({ t: "call", id: 5, name: "rows", args: [] });
    await flush();
    expect(t.call).toHaveBeenCalledTimes(1);
    t.emit({ t: "done", json: "2" });
    expect(await t.result).toEqual({ ok: true, value: 2 });
  });

  it("계산이 5초를 넘으면 끊는다", async () => {
    const t = await start();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(t.state.closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(await t.result).toMatchObject({ ok: false, kind: "timeout" });
    expect(t.state.closed).toBe(1);
  });

  it("함수를 기다리는 시간은 계산 시간에 넣지 않지만 전체 60초는 넘지 못한다", async () => {
    let release: (v: unknown) => void = () => {};
    const t = await start({ call: () => new Promise((r) => (release = r)) });
    await vi.advanceTimersByTimeAsync(3_000);
    t.emit({ t: "call", id: 1, name: "search", args: [] });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(t.state.closed).toBe(0);
    release(1);
    await flush();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(t.state.closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(await t.result).toMatchObject({ ok: false, kind: "timeout" });

    const u = await start({ call: () => new Promise(() => {}) });
    u.emit({ t: "call", id: 1, name: "search", args: [] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await u.result).toMatchObject({ ok: false, kind: "timeout" });
  });

  it("호출 수 한도를 넘으면 끊는다", async () => {
    const t = await start();
    for (let i = 1; i <= 6; i++) t.emit({ t: "call", id: i, name: "search", args: [] });
    expect(await t.result).toMatchObject({ ok: false, kind: "limit" });
    const u = await start({ limits: { maxCalls: 2 } });
    for (let i = 1; i <= 3; i++) u.emit({ t: "call", id: i, name: "rows", args: [] });
    expect(await u.result).toMatchObject({ ok: false, kind: "limit" });
  });

  it("멈추면 자리를 없애고 늦게 온 답은 버린다", async () => {
    const ac = new AbortController();
    let release: (v: unknown) => void = () => {};
    const t = await start({ signal: ac.signal, call: () => new Promise((r) => (release = r)) });
    t.emit({ t: "call", id: 1, name: "rows", args: [] });
    ac.abort();
    expect(await t.result).toMatchObject({ ok: false, kind: "aborted" });
    expect(t.state.closed).toBe(1);
    release(1);
    await flush();
    expect(t.sent).toHaveLength(1);
    t.emit({ t: "done", json: "1" });
  });

  it("자리를 못 열면 unavailable", async () => {
    const r = await runInSandbox("", { functions: [], call: async () => 1, openChannel: () => Promise.reject(new Error("막힘")) });
    expect(r).toEqual({ ok: false, kind: "unavailable", error: "막힘" });
  });
});

describe("격리 자리 글", () => {
  it("통신을 막는 CSP 가 있고 같은 출처를 허용하지 않는다", () => {
    expect(SANDBOX_FRAME_HTML).toContain("default-src 'none'");
    expect(SANDBOX_FRAME_HTML).not.toContain("connect-src");
    expect(SANDBOX_ATTRIBUTE).toBe("allow-scripts");
  });

  it("바깥 script 를 일찍 닫지 않고 Worker 글은 문법이 맞다", () => {
    expect(SANDBOX_FRAME_HTML.match(/<\/script>/g)).toHaveLength(1);
    expect(() => new Function(SANDBOX_WORKER_SOURCE)).not.toThrow();
  });

  it("Worker 글이 코드를 실행하고 함수를 부른다", async () => {
    const out: Record<string, unknown>[] = [];
    const self: { postMessage: (m: Record<string, unknown>) => void; onmessage?: (e: { data: unknown }) => Promise<void> } = {
      postMessage: (m) => {
        out.push(m);
        if (m.t === "call") queueMicrotask(() => void self.onmessage?.({ data: { t: "ret", id: m.id, ok: true, value: [1, 2] } }));
      },
    };
    new Function("self", SANDBOX_WORKER_SOURCE)(self);
    await self.onmessage?.({ data: { t: "run", functions: ["rows"], code: "const r = await screen.rows('g'); return r.length;" } });
    expect(out.at(-1)).toEqual({ t: "done", json: "2" });
    const sent = out.length;
    await self.onmessage?.({ data: { t: "run", functions: ["rows"], code: "screen.rows('a'); screen.rows('b'); return 1;" } });
    expect(out.slice(sent).map((m) => m.t)).toEqual(["call", "call", "done"]);
    await self.onmessage?.({ data: { t: "run", functions: [], code: "return screen.save();" } });
    expect(out.at(-1)).toMatchObject({ t: "fail" });
    await self.onmessage?.({ data: { t: "run", functions: [], code: "return (" } });
    expect(String(out.at(-1)?.error)).toContain("SyntaxError");
  });
});
