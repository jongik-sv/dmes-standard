/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screenOpsStore, type ScreenGridHandle } from "@dk-oasis/shared/screen-ops";

const h = vi.hoisted(() => ({ step: vi.fn(), opened: [] as string[], onOpen: (_p: string) => {}, sandbox: vi.fn() }));
vi.mock("./api", () => ({ requestStep: h.step }));
vi.mock("@/lib/portal-menu-store", () => ({
  usePortalMenuItems: () => [],
  usePortalMenuPageIds: () => new Set(["m:a/a", "m:b/b", "m:c/c", "m:d/d"]),
  menuItemPageId: () => "",
}));
vi.mock("@dk-oasis/shared/widget", () => ({
  openPortalPage: (p: string) => {
    h.opened.push(p);
    h.onOpen(p);
  },
}));
vi.mock("@dk-oasis/shared/code-sandbox", () => ({ runInSandbox: h.sandbox }));
import { AiPanelHost } from "./AiPanelHost";

type Tab = { id: string; pageId: string; title: string; loading: boolean; failed?: boolean };
const text = (t: string) => ({ text: t, toolCalls: [], finish: "stop", thinking: false, remainingToday: 1 });
let n = 0;
const tool = (name: string, input: Record<string, string>) => ({ text: "", toolCalls: [{ id: `c${(n += 1)}`, name, input, invalid: false }], finish: "tool", thinking: false, remainingToday: 1 });

let root: Root;
let el: HTMLElement;
let tabs: Tab[];
let active: string | null;
let undo: (() => void)[] = [];

const draw = () =>
  root.render(
    createElement(
      MantineProvider,
      null,
      createElement(AiPanelHost, { activeTabId: active, tabs: [...tabs], modelLabel: "m", width: 380, onWidthChange: () => {}, onClose: () => {} }),
    ),
  );
const render = () => act(async () => draw());
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function until(f: () => unknown) {
  for (let i = 0; i < 200 && !f(); i++) await wait(20);
  expect(f()).toBeTruthy();
}
async function ask(q: string) {
  const ta = el.querySelector("textarea") as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(ta, q);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => void ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
}
const click = (id: string) => act(async () => (el.querySelector(`[data-testid="${id}"]`) as HTMLElement).click());
const idle = () => until(() => !el.querySelector('[data-testid="chat-stop"]') && !(el.querySelector("textarea") as HTMLTextAreaElement).disabled);
const lastTool = () => {
  const m = h.step.mock.calls.at(-1)?.[0].messages.at(-1);
  return m.toolResults[0] as { content: string; error: boolean };
};

/** 메모 한 칸짜리 그리드. */
function grid(tabId: string, rows: Record<string, string>) {
  const g: ScreenGridHandle = {
    gridId: "main",
    title: () => "목록",
    rowKey: "id",
    columns: () => [{ key: "memo", label: "메모", editable: true }],
    rows: () => ({ rows: Object.entries(rows).map(([id, memo]) => ({ id, memo })), hidden: 0 }),
    rowCount: () => Object.keys(rows).length,
    loading: () => false,
    version: () => 1,
    editedCount: () => 0,
    acceptsValues: () => true,
    checkCell: (k, _c, v) => (k in rows ? { ok: true, before: rows[k], after: v, columnLabel: "메모" } : { ok: false, reason: "없는 행" }),
    setCell: (k, _c, v) => ((rows[k] = String(v)), true),
    getCell: (k) => rows[k],
  };
  undo.push(screenOpsStore.registerGrid(tabId, `o${tabId}`, g));
  return rows;
}

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.step.mockReset();
  h.sandbox.mockReset();
  h.opened.length = 0;
  h.onOpen = (p) => {
    const id = `t-${p}`;
    if (!tabs.some((t) => t.id === id)) tabs = [...tabs, { id, pageId: p, title: p, loading: false }];
    active = id;
    draw();
  };
  tabs = [{ id: "t1", pageId: "m:a/a", title: "가 화면", loading: false }];
  active = "t1";
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  undo.forEach((f) => f());
  undo = [];
});

describe("AiPanelHost", () => {
  it("메뉴에 없는 화면은 열지 않는다", async () => {
    h.step.mockResolvedValueOnce(tool("menu_cli", { command: "menu open m:b/b" })).mockResolvedValueOnce(text("끝"));
    await ask("열어");
    await idle();
    expect(h.opened).toEqual([]);
    expect(lastTool().error).toBe(true);
  });

  it("코드로 여는 화면은 2개까지, 같은 화면은 다시 열지 않는다", async () => {
    const results: unknown[] = [];
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => {
      for (const p of ["m:b/b", "m:b/b", "m:c/c", "m:d/d", "m:zz/zz"]) results.push(await o.call("open", [p]).then(() => "ok", (e: Error) => e.message));
      return { ok: true, value: 1 };
    });
    grid("t-m:b/b", { "1": "x" });
    grid("t-m:c/c", { "1": "x" });
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("끝"));
    await ask("열어");
    await idle();
    expect(h.opened).toEqual(["m:b/b", "m:c/c"]);
    expect(results.slice(0, 3)).toEqual(["ok", "ok", "ok"]);
    expect(results[3]).toContain("2개까지");
    expect(results[4]).toContain("볼 수 없는");
    expect(h.step.mock.calls[1][0].pageId).toBe("m:c/c");
  });

  it("불러오지 못한 화면은 열었다고 하지 않는다", async () => {
    h.onOpen = (p) => {
      tabs = [...tabs, { id: "bad", pageId: p, title: p, loading: false, failed: true }];
      active = "bad";
      draw();
    };
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => o.call("open", ["m:b/b"]).then(() => ({ ok: true, value: 1 }), (e: Error) => ({ ok: false, kind: "error", error: e.message })));
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("끝"));
    await ask("열어");
    await idle();
    expect(lastTool().content).toContain("불러오지 못했습니다");
  });

  it("값을 넣고 되돌린다 — 사람이 다시 고친 칸은 남기고 단추도 남는다", async () => {
    const rows = grid("t1", { "1": "a", "2": "b" });
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => {
      await o.call("fillCell", ["main", "1", "memo", "AI"]);
      await o.call("fillCell", ["main", "2", "memo", "AI"]);
      return { ok: true, value: "ok" };
    });
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("넣었습니다"));
    await ask("넣어");
    await idle();
    expect(rows).toEqual({ "1": "AI", "2": "AI" });
    rows["2"] = "사람";
    await click("chat-undo");
    expect(rows).toEqual({ "1": "a", "2": "사람" });
    expect(el.textContent).toContain("1칸은 그 뒤 바뀌었거나");
    rows["2"] = "AI";
    await click("chat-undo");
    expect(rows).toEqual({ "1": "a", "2": "b" });
    expect(el.querySelector('[data-testid="chat-undo"]')).toBeNull();
  });

  it("모달이 떠 있으면 값을 넣지 않고, 20칸 넘는 확인을 눌러도 채팅창의 확인 막대에는 걸리지 않는다", async () => {
    const ids = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(i), ""]));
    const rows = grid("t1", ids);
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => {
      for (let i = 0; i < 21; i++) await o.call("fillCell", ["main", String(i), "memo", "AI"]);
      return { ok: true, value: "ok" };
    });
    const rects = vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("끝"));
    await ask("넣어");
    await until(() => el.querySelector('[data-testid="chat-confirm"]'));
    const yes = [...el.querySelectorAll('[data-testid="chat-confirm"] button')].at(-1) as HTMLElement;
    await act(async () => yes.click());
    await idle();
    expect(Object.values(rows).every((v) => v === "AI")).toBe(true);

    Object.keys(rows).forEach((k) => (rows[k] = ""));
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.append(modal);
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => {
      await o.call("fillCell", ["main", "1", "memo", "AI"]);
      return { ok: true, value: "ok" };
    });
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("끝"));
    await ask("또");
    await idle();
    expect(rows["1"]).toBe("");
    expect(lastTool().content).toContain("대화 상자");
    modal.remove();
    rects.mockRestore();
  });

  it("대상 탭이 닫히면 멈춘다", async () => {
    let signal: AbortSignal | undefined;
    h.step.mockImplementation((_r: unknown, s: AbortSignal) => {
      signal = s;
      return new Promise((_, no) => s.addEventListener("abort", () => no(new Error("abort"))));
    });
    await ask("질문");
    await until(() => signal);
    tabs = [];
    active = null;
    await render();
    await idle();
    expect(signal?.aborted).toBe(true);
    expect(el.textContent).toContain("멈췄습니다");
  });

  it("[다시] 는 처음 물은 화면에서 하고, 그 화면이 닫혔으면 하지 않는다", async () => {
    h.step.mockRejectedValueOnce(new Error("AI 서버에 연결할 수 없습니다."));
    tabs = [...tabs, { id: "t2", pageId: "m:b/b", title: "나", loading: false }];
    await render();
    await ask("질문");
    await idle();
    active = "t2";
    await render();
    h.step.mockRejectedValueOnce(new Error("또"));
    await click("chat-retry");
    await idle();
    expect(h.step.mock.calls.map((c) => c[0].pageId)).toEqual(["m:a/a", "m:a/a"]);
    tabs = tabs.filter((t) => t.id === "t2");
    await render();
    await click("chat-retry");
    await wait(50);
    expect(h.step).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain("질문했던 화면이 닫혔습니다");
  });

  it("화면 설명이 실패해도 잠기지 않는다", async () => {
    grid("t1", { "1": "a" });
    const e = screenOpsStore.get("t1");
    const g = e?.grids.get("main") as ScreenGridHandle;
    g.columns = () => {
      throw new Error("columns");
    };
    h.step.mockResolvedValueOnce(text("답"));
    await ask("질문");
    await idle();
    expect(el.textContent).toContain("답");
  });
});
