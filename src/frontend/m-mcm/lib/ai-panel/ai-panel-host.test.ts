/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screenMessages, screenOpsStore, type ScreenAction, type ScreenGridHandle } from "@dk-oasis/shared/screen-ops";

const h = vi.hoisted(() => ({ step: vi.fn(), opened: [] as string[], onOpen: (_p: string) => {}, sandbox: vi.fn(), access: { ready: true, read: true, readIt: false, userId: "u" }, index: vi.fn(), find: vi.fn(), card: vi.fn(), section: vi.fn(), loadDoc: vi.fn(), prepare: vi.fn(), setThinking: vi.fn(), jobs: { listReports: vi.fn(), previewJob: vi.fn(), saveJob: vi.fn() } }));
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
vi.mock("@/lib/help/help-doc", () => ({
  HELP_NOT_FOUND: "없음 문구",
  useHelpAccess: () => h.access,
  fetchHelpIndex: h.index,
  findHelp: h.find,
  fetchHelpCard: h.card,
  fetchHelpSection: h.section,
  loadHelpDoc: h.loadDoc,
}));
vi.mock("@/page-components/cmq/aiAgentJob/api", () => h.jobs);
vi.mock("./image-input", () => ({ IMAGES_MAX: 3, prepareImages: h.prepare }));
vi.mock("@/lib/help/HelpRefModal", () => ({
  HelpRefModal: (p: { refId: string; audience: string; onClose: () => void }) => createElement("button", { "data-testid": "ref-modal", onClick: p.onClose }, `${p.audience} ${p.refId}`),
}));
import { attachedFiles } from "@dk-oasis/shared/screen-ops";
import { setHelpGuideAvailable } from "@/lib/help-guide/guide-bus";
import { AiPanelHost } from "./AiPanelHost";
import { SCREEN_TASKS_FROM_HELP, SCREEN_TASKS_WITH_GUIDE } from "./screen-tasks";

type Tab = { id: string; pageId: string; title: string; loading: boolean; failed?: boolean };
const text = (t: string) => ({ text: t, toolCalls: [], finish: "stop", thinking: false, remainingToday: 1 });
let n = 0;
const tool = (name: string, input: Record<string, string>) => ({ text: "", toolCalls: [{ id: `c${(n += 1)}`, name, input, invalid: false }], finish: "tool", thinking: false, remainingToday: 1 });

let root: Root;
let el: HTMLElement;
let tabs: Tab[];
let active: string | null;
let extra: { imageInput?: boolean; thinking?: { value: boolean; onChange: (v: boolean) => void }; autoRun?: { value: boolean; onChange: (v: boolean) => void } };
let undo: (() => void)[] = [];

const draw = () =>
  root.render(
    createElement(
      MantineProvider,
      null,
      createElement(AiPanelHost, { activeTabId: active, tabs: [...tabs], modelLabel: "m", width: 380, onWidthChange: () => {}, onClose: () => {}, ...extra }),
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
function grid(tabId: string, rows: Record<string, string>, options?: { value: string; label: string }[]) {
  const g: ScreenGridHandle = {
    gridId: "main",
    title: () => "목록",
    rowKey: "id",
    columns: () => [{ key: "memo", label: "메모", editable: true, options }],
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
  h.access = { ready: true, read: true, readIt: false, userId: "u" };
  for (const f of [h.index, h.find, h.card, h.section, h.loadDoc]) f.mockReset();
  h.index.mockResolvedValue([]);
  h.prepare.mockReset();
  h.setThinking.mockReset();
  extra = {};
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

  it("고르는 칸이면 바뀐 값을 코드 대신 이름으로 보인다", async () => {
    grid("t1", { "1": "" }, [{ value: "CR1", label: "1냉연 라인" }]);
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => {
      await o.call("fillCell", ["main", "1", "memo", "CR1"]);
      return { ok: true, value: "ok" };
    });
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("끝"));
    await ask("넣어");
    await idle();
    expect(el.textContent).toContain("1 메모 (빈값) → 1냉연 라인");
  });

  it("pressed_in_changes: 확인받고 누른 단추는 「바꾼 내용」 에 「되돌릴 수 없음」 으로 남고 되돌리기 단추가 없다", async () => {
    const run = vi.fn(() => void screenMessages.note({ type: "success", text: "저장했습니다" }));
    const save: ScreenAction = { id: "save", label: "저장", place: "", kind: "confirm", startsNew: false, disabled: false, el: () => null, run };
    undo.push(screenOpsStore.registerAction("t1", "page", { list: () => [save] }));
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => ({ ok: true, value: await o.call("press", ["저장"]) }));
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("저장했습니다"));
    await ask("저장해");
    await until(() => el.querySelector('[data-testid="chat-confirm"]'));
    const yes = [...el.querySelectorAll('[data-testid="chat-confirm"] button')].at(-1) as HTMLElement;
    await act(async () => yes.click());
    await idle();
    expect(run).toHaveBeenCalledTimes(1);
    const card = el.querySelector('[data-testid="chat-changes"]');
    expect(card?.textContent).toMatch(/AI가 \[저장\]을 눌렀습니다 — 사용자 확인 \d\d:\d\d · 되돌릴 수 없음/);
    expect(el.querySelector('[data-testid="chat-undo"]')).toBeNull();
  });

  describe("같은 작업 한 번만 확인·자동 처리", () => {
    const setupSave = () => {
      const run = vi.fn(() => void screenMessages.note({ type: "success", text: "저장했습니다" }));
      const save: ScreenAction = { id: "save", label: "저장", place: "", kind: "confirm", startsNew: false, disabled: false, el: () => null, run };
      undo.push(screenOpsStore.registerAction("t1", "page", { list: () => [save] }));
      h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => ({ ok: true, value: await o.call("press", ["저장"]) }));
      return run;
    };
    const saveTurn = () => h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("저장했습니다"));
    const statuses = () => [...el.querySelectorAll(".cm-chat__status")].map((x) => x.textContent ?? "");

    it("confirm_once_in_chat: 카드에 안내 줄이 있고, [계속] 한 같은 단추는 다음 질문에서 묻지 않고 누르며 채팅에 적는다. 새 대화면 다시 묻는다", async () => {
      const run = setupSave();
      saveTurn();
      await ask("저장해");
      await until(() => el.querySelector('[data-testid="chat-confirm"]'));
      expect(el.querySelector('[data-testid="chat-confirm-note"]')?.textContent).toBe("[계속] 하면 이 대화에서 같은 작업은 다시 묻지 않습니다.");
      await act(async () => ([...el.querySelectorAll('[data-testid="chat-confirm"] button')].at(-1) as HTMLElement).click());
      await idle();
      saveTurn();
      await ask("또 저장해");
      await idle();
      expect(run).toHaveBeenCalledTimes(2);
      expect(statuses().some((s) => s.includes("확인한 작업이라 묻지 않고 진행: 가 화면 › [저장]"))).toBe(true);
      await click("chat-new");
      saveTurn();
      await ask("저장해");
      await until(() => el.querySelector('[data-testid="chat-confirm"]'));
    });

    it("auto_run_toggle: 자동을 켜면 카드 없이 누르고 채팅에 「자동 처리」 로 적는다", async () => {
      const setAuto = vi.fn();
      extra = { autoRun: { value: true, onChange: setAuto } };
      await render();
      const run = setupSave();
      saveTurn();
      await ask("저장해");
      await idle();
      expect(run).toHaveBeenCalledTimes(1);
      expect(el.querySelector('[data-testid="chat-confirm"]')).toBeNull();
      expect(statuses().some((s) => s.includes("자동 처리: 가 화면 › [저장]"))).toBe(true);
      await click("chat-auto-run");
      expect(setAuto).toHaveBeenCalledWith(false);
    });

    it("schedule_confirm: 예약 등록은 자동이 켜져 있어도 카드를 띄우고 [계속] 뒤에만 저장한다", async () => {
      extra = { autoRun: { value: true, onChange: vi.fn() } };
      h.jobs.listReports.mockResolvedValue([{ rptId: "r1", rptNm: "생산일보 보고서", denyReason: "", ownerOnly: false, users: [] }]);
      h.jobs.previewJob.mockResolvedValue({ scheduleDesc: "매일 07:00", nextRuns: ["2026-12-24T07:00:00"], enabled: true });
      h.jobs.saveJob.mockResolvedValue(undefined);
      await render();
      for (const press of [0, -1]) {
        h.step.mockResolvedValueOnce(tool("make_schedule", { report: "생산일보", repeat: "매일", time: "07:00" })).mockResolvedValueOnce(text("끝"));
        await ask("매일 7시에 생산일보 보고서 만들어줘");
        await until(() => el.querySelector('[data-testid="chat-confirm"]'));
        expect(el.querySelector('[data-testid="chat-confirm"]')?.textContent).toContain("주기: 매일 07:00");
        expect(h.jobs.saveJob).not.toHaveBeenCalled();
        const buttons = [...el.querySelectorAll('[data-testid="chat-confirm"] button')] as HTMLElement[];
        await act(async () => buttons.at(press)?.click());
        await idle();
      }
      expect(h.jobs.saveJob).toHaveBeenCalledTimes(1);
      expect(h.jobs.saveJob).toHaveBeenCalledWith(expect.objectContaining({ rptId: "r1", time: "07:00" }), "매일 7시에 생산일보 보고서 만들어줘");
      expect(lastTool().content).toContain("등록했습니다");
    });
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

  it("질문 첫머리 화면 설명 — 모달이 떠 있으면 뒤 화면 목록 칸을 editable 로 싣지 않는다(13f-C)", async () => {
    grid("t1", { "1": "a" });
    const rects = vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    const columnsOf = () => {
      const asked = h.step.mock.calls.at(-1)?.[0].messages.at(-1) as { text: string };
      return asked.text;
    };
    h.step.mockResolvedValueOnce(text("답"));
    await ask("질문");
    await idle();
    expect(columnsOf()).toContain('"editable":true');
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.append(modal);
    h.step.mockResolvedValueOnce(text("답"));
    await ask("또");
    await idle();
    expect(columnsOf()).not.toContain('"editable":true');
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

  it("fresh_screen_after_new_form: 코드로 새 폼을 열면 다음 걸음이 그 폼의 필수 칸을 본다(13f A2, #1·#10·#39)", async () => {
    // 잠긴 폼 — 새로 쓰기 전에는 칸이 잠겨 필수로 나오지 않는다(Z4).
    let open = false;
    let version = 1;
    const form: ScreenGridHandle = {
      gridId: "detail",
      title: () => "상세",
      rowKey: "id",
      columns: () => [
        { key: "이름", label: "이름", editable: open, required: true },
        { key: "비고", label: "비고", editable: open },
      ],
      rows: () => ({ rows: [], hidden: 0 }),
      rowCount: () => 0,
      loading: () => false,
      version: () => version,
      editedCount: () => 0,
      acceptsValues: () => open,
      checkCell: () => ({ ok: false, reason: "잠김" }),
      setCell: () => false,
      getCell: () => "",
      form: {
        recordKey: () => (open ? "신규" : null),
        canNew: () => true,
        startNew: () => {
          open = true;
          version += 1;
        },
        dialog: () => false,
        fieldType: () => "text",
      },
    };
    undo.push(screenOpsStore.registerGrid("t1", "form", form));
    h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => ({ ok: true, value: await o.call("newForm", ["detail"]) }));
    h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("열었습니다"));
    await ask("새로 써 줘");
    await idle();
    // 질문 첫머리의 화면 설명에는 필수가 없다(폼이 잠김).
    const first = h.step.mock.calls[0][0].messages.at(-1) as { text: string };
    expect(first.text).not.toContain('"required":true');
    // 새 폼을 연 코드의 결과 끝에 새 화면 설명이 붙는다 — 필수 칸이 보인다.
    const result = lastTool().content;
    expect(result).toContain("\n\n[화면 설명]\n");
    const screen = JSON.parse(result.split("\n\n[화면 설명]\n")[1]) as { forms: { gridId: string; key: string; fields: { key: string; required?: boolean }[] }[] };
    expect(screen.forms[0]).toMatchObject({ gridId: "detail", key: "신규" });
    expect(screen.forms[0].fields.filter((f) => f.required).map((f) => f.key)).toEqual(["이름"]);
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

  it("읽은 절을 근거로 들면 단추가 생기고 누르면 그 절을 연다. 새 대화에서 없어진다", async () => {
    h.section.mockImplementation(async (ref: string) => ({ ref, name: "가 화면", title: "하는 법", text: "본문", next: null }));
    h.step.mockResolvedValueOnce(tool("menu_cli", { command: "help read a#하는 법" })).mockResolvedValueOnce(text("이렇게 합니다. [도움말: 가 화면 > 하는 법] [도움말: 지어낸 화면 > 절]"));
    await ask("어떻게 해?");
    await idle();
    expect(h.section).toHaveBeenCalledWith("a#하는-법", "user", expect.any(AbortSignal));
    expect(lastTool().content).toContain("본문");
    const links = () => [...el.querySelectorAll('[data-testid="chat-links"] button')] as HTMLElement[];
    expect(links().map((x) => x.textContent)).toEqual(["가 화면 > 하는 법"]);
    await act(async () => links()[0].click());
    expect(el.querySelector('[data-testid="ref-modal"]')?.textContent).toBe("user a#하는-법");
    await click("ref-modal");
    expect(el.querySelector('[data-testid="ref-modal"]')).toBeNull();

    // 이어 물은 답이 앞에서 읽은 절을 들어도 열린다.
    h.step.mockResolvedValueOnce(text("앞과 같습니다. [도움말: 가 화면 > 하는 법]"));
    await ask("다시");
    await idle();
    // 앞 답의 근거도 남아 있다.
    expect(links()).toHaveLength(2);
    await act(async () => links()[1].click());
    expect(el.querySelector('[data-testid="ref-modal"]')?.textContent).toBe("user a#하는-법");
    await click("ref-modal");
    await click("chat-new");
    expect(links()).toHaveLength(0);
    h.step.mockResolvedValueOnce(text("[도움말: 가 화면 > 하는 법]"));
    await ask("새 대화");
    await idle();
    expect(links()).toHaveLength(0);
  });

  it("도움말 권한이 없으면 서버를 부르지 않는다", async () => {
    h.access = { ready: true, read: false, readIt: false, userId: "u" };
    await render();
    h.step
      .mockResolvedValueOnce(tool("menu_cli", { command: "menu list" }))
      .mockResolvedValueOnce(tool("menu_cli", { command: "help find 말" }))
      .mockResolvedValueOnce(text("끝"));
    await ask("찾아");
    await idle();
    expect(lastTool()).toMatchObject({ content: "없음 문구", error: false });
    for (const f of [h.index, h.find, h.card, h.section]) expect(f).not.toHaveBeenCalled();
  });

  const chips = () => [...el.querySelectorAll('[data-testid="chat-suggestions"] button')] as HTMLElement[];
  const lastUser = () => h.step.mock.calls.at(-1)?.[0].messages.filter((m: { role: string }) => m.role === "user").at(-1) as { text: string; images?: string[] };
  async function paste(...names: string[]) {
    const files = names.map((x) => new File(["x"], x, { type: "image/png" }));
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { getData: () => "", files } });
    await act(async () => void (el.querySelector("textarea") as HTMLElement).dispatchEvent(e));
  }
  const prepared = (id: string) => ({ id, name: `${id}.png`, dataUrl: `data:image/png;base64,${id}`, file: new File([id], "image.png", { type: "image/png" }), bytes: 1 });

  it("추천 질문을 누르면 바로 묻는다. 표식 줄은 보이지 않고, 진행 중이거나 새 질문 뒤에는 추천이 없다", async () => {
    h.step.mockResolvedValueOnce(text('답\n<<<FOLLOWUPS>>>["다음 질문","둘째"]'));
    await ask("질문");
    await idle();
    expect(el.textContent).not.toContain("FOLLOWUPS");
    expect(chips().map((x) => x.textContent)).toEqual(["다음 질문", "둘째"]);
    let done: (v: unknown) => void = () => {};
    h.step.mockImplementationOnce(() => new Promise((r) => (done = r)));
    await act(async () => chips()[0].click());
    await until(() => h.step.mock.calls.length === 2);
    expect(lastUser().text).toBe("다음 질문");
    expect(chips()).toHaveLength(0);
    await act(async () => done(text("둘째 답")));
    await idle();
    expect(chips()).toHaveLength(0);
    expect(JSON.stringify(h.step.mock.calls[1][0].messages)).not.toContain("FOLLOWUPS");
  });

  it("「생각」 은 고를 수 있을 때만 보이고 켰으면 모든 걸음에 보낸다", async () => {
    expect(el.querySelector('[data-testid="chat-thinking"]')).toBeNull();
    h.step.mockResolvedValueOnce(text("답"));
    await ask("질문");
    await idle();
    expect(h.step.mock.calls[0][0].thinking).toBe(false);
    extra = { thinking: { value: true, onChange: h.setThinking } };
    await render();
    await click("chat-thinking");
    expect(h.setThinking).toHaveBeenCalledWith(false);
    h.step.mockResolvedValueOnce(tool("menu_cli", { command: "menu list" })).mockResolvedValueOnce(text("답"));
    await ask("질문");
    await idle();
    expect(h.step.mock.calls.slice(1).map((c) => c[0].thinking)).toEqual([true, true]);
  });

  it("그림은 켰을 때만 붙고, 보낸 뒤 비우며 질문에 보인다. 다음 질문에는 보내지 않는다", async () => {
    await paste("a.png");
    expect(h.prepare).not.toHaveBeenCalled();
    extra = { imageInput: true };
    await render();
    h.prepare.mockResolvedValueOnce({ images: [prepared("A")], errors: ["큰 그림"] });
    await paste("a.png");
    expect(el.querySelector('[data-testid="chat-images"] img')?.getAttribute("src")).toBe("data:image/png;base64,A");
    expect(el.querySelector('[data-testid="chat-image-error"]')?.textContent).toBe("큰 그림");
    h.prepare.mockResolvedValueOnce({ images: [prepared("B")], errors: [] });
    await paste("b.png");
    expect(h.prepare.mock.calls[1][1]).toEqual({ existing: 1 });
    h.step.mockResolvedValueOnce(text('답\n<<<FOLLOWUPS>>>["다음"]'));
    await ask("이거 뭐야?");
    await idle();
    expect(lastUser().images).toEqual(["data:image/png;base64,A", "data:image/png;base64,B"]);
    expect(el.querySelector('[data-testid="chat-images"]')).toBeNull();
    expect(el.querySelectorAll(".cm-chat__user img")).toHaveLength(2);

    h.prepare.mockResolvedValueOnce({ images: [prepared("C")], errors: [] });
    await paste("c.png");
    h.step.mockResolvedValueOnce(text("답"));
    await act(async () => chips()[0].click());
    await idle();
    const sent = h.step.mock.calls.at(-1)?.[0].messages;
    expect(sent[0].text).toContain("이거 뭐야?\n(그림 2장을 붙였음: image.png, image (2).png.");
    // 원본은 대화 동안 남아 다음 질문에서도 화면에 넣을 수 있다.
    expect(attachedFiles.list().map((f) => f.name)).toEqual(["image.png", "image (2).png"]);
    expect(JSON.stringify(sent)).not.toContain("base64");
    // 추천 질문은 붙여 둔 그림을 건드리지 않는다.
    expect(el.querySelectorAll('[data-testid="chat-images"] img')).toHaveLength(1);
    await click("chat-new");
    expect(el.querySelector('[data-testid="chat-images"]')).toBeNull();
    expect(attachedFiles.list()).toEqual([]);
  });

  it("그림을 줄이는 중에 보내면 기다렸다가 함께 보낸다", async () => {
    extra = { imageInput: true };
    await render();
    let done: (v: unknown) => void = () => {};
    h.prepare.mockImplementationOnce(() => new Promise((r) => (done = r)));
    await paste("a.png");
    h.step.mockResolvedValueOnce(text("답"));
    await ask("질문");
    expect(h.step).not.toHaveBeenCalled();
    await act(async () => done({ images: [prepared("A")], errors: [] }));
    await until(() => h.step.mock.calls.length === 1);
    await idle();
    expect(lastUser().images).toEqual(["data:image/png;base64,A"]);
  });

  it("줄이는 중에 보내고 [멈춤] 을 누르면 보내지 않고 그림은 남는다. 읽기가 실패해도 다음 붙여넣기가 된다", async () => {
    extra = { imageInput: true };
    await render();
    let done: (v: unknown) => void = () => {};
    h.prepare.mockImplementationOnce(() => new Promise((r) => (done = r)));
    await paste("a.png");
    await ask("질문");
    await click("chat-stop");
    await act(async () => done({ images: [prepared("A")], errors: [] }));
    await idle();
    expect(h.step).not.toHaveBeenCalled();
    expect(el.textContent).toContain("멈췄습니다");
    expect(el.querySelectorAll('[data-testid="chat-images"] img')).toHaveLength(1);
    await click("chat-new");
    expect(el.querySelector('[data-testid="chat-images"]')).toBeNull();
    h.prepare.mockRejectedValueOnce(new Error("x"));
    await paste("b.png");
    expect(el.querySelector('[data-testid="chat-image-error"]')?.textContent).toContain("읽지 못했습니다");
    h.prepare.mockResolvedValueOnce({ images: [prepared("C")], errors: [] });
    await paste("c.png");
    expect(el.querySelectorAll('[data-testid="chat-images"] img')).toHaveLength(1);
  });

  it("[다시] 는 그 질문의 그림을 다시 보낸다", async () => {
    extra = { imageInput: true };
    await render();
    h.prepare.mockResolvedValueOnce({ images: [prepared("A")], errors: [] });
    await paste("a.png");
    h.step.mockRejectedValueOnce(new Error("연결 실패"));
    await ask("질문");
    await idle();
    h.step.mockResolvedValueOnce(text("답"));
    await click("chat-retry");
    await idle();
    expect(lastUser().images).toEqual(["data:image/png;base64,A"]);
  });
  it("작은 화면 — 답 아래 그리고, 단추를 누르면 값을 다음 질문으로 보낸다. 보낸 화면과 지난 화면은 잠근다", async () => {
    const ui = (id: string) => [
      {
        version: "1.0",
        createSurface: {
          surfaceId: id,
          dataModel: { sel: ["HONG01"] },
          components: [
            { id: "root", component: "Column", children: ["p", "b"] },
            { id: "p", component: "ChoicePicker", label: "사용자", options: [{ label: "HONG01", value: "HONG01" }, { label: "HONG77", value: "HONG77" }], value: { "@path": "/sel" } },
            { id: "b", component: "Button", child: "bt", action: { event: { name: "pick_user", context: { userId: { "@path": "/sel" } } } } },
            { id: "bt", component: "Text", text: "이 사람으로" },
          ],
        },
      },
    ];
    const show = (id: string) => ({ text: "누구인가요?", toolCalls: [{ id: `u${id}`, name: "show_ui", input: { ui: ui(id) }, invalid: false }], finish: "tool", thinking: false, remainingToday: 1 });
    h.step.mockResolvedValueOnce(show("a")).mockResolvedValueOnce(show("b")).mockResolvedValueOnce(text("HONG01 로 진행합니다"));
    await ask("홍길동 퇴직");
    await idle();
    await ask("다시 골라");
    await idle();
    const boxes = () => [...el.querySelectorAll('[data-testid="chat-ui"]')];
    const pick = (box: Element) => [...box.querySelectorAll("button")].find((b) => b.textContent === "이 사람으로") as HTMLButtonElement;
    expect(boxes()).toHaveLength(2);
    // 앞의 화면은 다음 질문이 시작될 때 잠겼다.
    expect(pick(boxes()[0]).disabled).toBe(true);
    await act(async () => pick(boxes()[1]).click());
    await idle();
    expect(h.step).toHaveBeenCalledTimes(3);
    const sentQ = h.step.mock.calls[2][0].messages.at(-1).text as string;
    expect(sentQ).toContain('[작은 화면 답] 사용자가 작은 화면 b 에서 「이 사람으로」(pick_user) 단추를 눌렀다');
    expect(sentQ).toContain('값: {"userId":["HONG01"]}');
    // 채팅에는 짧은 한 줄만 보인다.
    expect([...el.querySelectorAll(".cm-chat__user")].at(-1)?.textContent).toBe("이 사람으로 · HONG01");
    expect(pick(boxes()[1]).disabled).toBe(true);
    expect(boxes()[1].textContent).toContain("보냄: 이 사람으로 · HONG01");
    // 지난 질문의 화면 JSON 은 다시 보내지 않는다.
    expect(JSON.stringify(h.step.mock.calls[2][0].messages)).not.toContain("ChoicePicker");
  });

  describe("이 화면 할 일", () => {
    const tasksUi = (surfaceId: string) => [
      {
        version: "1.0",
        createSurface: {
          surfaceId,
          catalogId: "dmes-chat/v1",
          components: [
            { id: "root", component: "PickList", label: "할 일", options: [{ value: "가", title: "메모에 가 넣고 저장", sub: "저장 전 확인" }], actionLabel: "이 일 하기", action: { event: { name: "do_task" } } },
          ],
        },
      },
    ];
    const showTasks = (surfaceId: string) => ({ text: "할 수 있는 일입니다", toolCalls: [{ id: `s${surfaceId}`, name: "show_ui", input: { ui: tasksUi(surfaceId) }, invalid: false }], finish: "tool", thinking: false, remainingToday: 1 });
    const button = () => el.querySelector('[data-testid="chat-screen-tasks"]') as HTMLButtonElement;

    it("누르면 [할 일 목록] 질문을 보내고, 채팅에는 짧은 한 줄만 보인다", async () => {
      grid("t1", { "1": "a" });
      h.step.mockResolvedValueOnce(text("끝"));
      expect([button().textContent, button().disabled]).toEqual(["이 화면 할 일", false]);
      await click("chat-screen-tasks");
      await idle();
      expect(h.step).toHaveBeenCalledTimes(1);
      const sent = h.step.mock.calls[0][0].messages.at(-1).text as string;
      expect(sent).toContain("[할 일 목록]");
      expect(sent).toContain("screen_tasks");
      expect([...el.querySelectorAll(".cm-chat__user")].at(-1)?.textContent).toBe("가 화면에서 할 수 있는 일");
    });

    it("도움말에 「작업 순서」 가 있으면 AI 를 부르지 않고 바로 목록을 보인다 — 권한으로 막힌 단추가 드는 일은 뺀다", async () => {
      grid("t1", { "1": "a" });
      const del: ScreenAction = { id: "del", label: "삭제", place: "", kind: "confirm", startsNew: false, disabled: true, disabledBy: "권한", el: () => null, run: vi.fn() };
      const save: ScreenAction = { id: "save", label: "저장", place: "", kind: "confirm", startsNew: false, disabled: false, el: () => null, run: vi.fn() };
      undo.push(screenOpsStore.registerAction("t1", "page", { list: () => [save, del] }));
      h.index.mockResolvedValue([{ ref: "a", objectId: "a", pageId: "m:a/a", name: "가 화면", desc: "", group: "", type: "screen", keywords: [] }]);
      h.loadDoc.mockResolvedValue({
        ref: "a",
        name: "가 화면",
        pageId: "m:a/a",
        docs: [],
        sections: [],
        text: "# 가\n\n## 작업 순서\n\n### 메모 저장\n\n1. 「메모」를 입력하세요.\n2. [저장]을 누르세요.\n\n### 행 지우기\n\n1. [삭제]를 누르세요.\n",
      });
      await click("chat-screen-tasks");
      await until(() => el.querySelector('[data-testid="chat-ui"]'));
      expect(h.step).not.toHaveBeenCalled();
      const box = el.querySelector('[data-testid="chat-ui"]') as HTMLElement;
      expect(box.textContent).toContain("메모 저장");
      expect(box.textContent).toContain("2단계 · 저장 전 확인");
      expect(box.textContent).not.toContain("행 지우기");
      expect(el.textContent).toContain(SCREEN_TASKS_FROM_HELP);
      // 고르면 AI 가 그 일을 한다(요청 문장).
      h.step.mockResolvedValueOnce(text("메모 값을 알려 주세요"));
      await act(async () => (box.querySelector('[role="radio"]') as HTMLElement).click());
      await act(async () => ([...box.querySelectorAll("button")].find((b) => b.textContent === "이 일 하기") as HTMLElement).click());
      await idle();
      expect(h.step.mock.calls[0][0].messages.at(-1).text).toContain('값: {"value":"도움말 「메모 저장」 순서대로 진행해줘"}');
    });

    it("AI 가 단추를 누를 수 없는 화면(권한 작업대)은 도움말 일을 「직접 따라 하기」 로 보이고, 고르면 AI 없이 따라 하기를 시작한다", async () => {
      grid("t1", { "1": "a" });
      setHelpGuideAvailable(true);
      try {
        h.index.mockResolvedValue([{ ref: "bench", objectId: "a", pageId: "m:a/a", name: "가 화면", desc: "", group: "", type: "screen", keywords: [] }]);
        h.loadDoc.mockResolvedValue({
          ref: "bench",
          name: "가 화면",
          pageId: "m:a/a",
          docs: [],
          sections: [],
          text: "# 가\n\n## 작업 순서\n\n### 초안 적용하기\n\n1. [확인하고 적용]을 누르세요.\n2. [적용]을 누르세요.\n",
        });
        await click("chat-screen-tasks");
        await until(() => el.querySelector('[data-testid="chat-ui"]'));
        const box = el.querySelector('[data-testid="chat-ui"]') as HTMLElement;
        expect(box.textContent).toContain("2단계 · 직접 따라 하기");
        expect(el.textContent).toContain(SCREEN_TASKS_WITH_GUIDE);
        await act(async () => (box.querySelector('[role="radio"]') as HTMLElement).click());
        await act(async () => ([...box.querySelectorAll("button")].find((b) => b.textContent === "이 일 하기") as HTMLElement).click());
        await until(() => [...el.querySelectorAll('[data-testid="chat-ui"]')].length >= 2);
        expect(h.step).not.toHaveBeenCalled();
        expect(el.textContent).toContain("[확인하고 적용]을 누르세요.");
        await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      } finally {
        setHelpGuideAvailable(false);
      }
    });

    it("열린 화면이 없으면 막힌다", async () => {
      active = null;
      await render();
      expect(button().disabled).toBe(true);
    });

    it("화면 정보가 없으면 AI 를 부르지 않고 안내한다", async () => {
      await click("chat-screen-tasks");
      expect(h.step).not.toHaveBeenCalled();
      expect(el.textContent).toContain("AI 가 읽을 수 있는 목록·입력·단추가 없습니다");
    });

    it("할 일을 고르면 작은 화면 답으로 이어 하고, 저장은 확인 카드를 거친다", async () => {
      const rows = grid("t1", { "1": "" });
      const rects = vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
      const run = vi.fn();
      const save: ScreenAction = { id: "save", label: "저장", place: "", kind: "confirm", startsNew: false, disabled: false, el: () => null, run };
      undo.push(screenOpsStore.registerAction("t1", "page", { list: () => [save] }));
      h.step.mockResolvedValueOnce(showTasks("screen_tasks"));
      await click("chat-screen-tasks");
      await idle();
      const box = el.querySelector('[data-testid="chat-ui"]') as HTMLElement;
      expect(box.textContent).toContain("메모에 가 넣고 저장");
      await act(async () => (box.querySelector('[role="radio"]') as HTMLElement).click());
      h.sandbox.mockImplementation(async (_c: string, o: { call: (n: string, a: unknown[]) => Promise<unknown> }) => {
        await o.call("fillCell", ["main", "1", "memo", "가"]);
        return { ok: true, value: await o.call("press", ["저장"]) };
      });
      h.step.mockResolvedValueOnce(tool("run_code", { code: "x" })).mockResolvedValueOnce(text("저장했습니다"));
      await act(async () => ([...box.querySelectorAll("button")].find((b) => b.textContent === "이 일 하기") as HTMLElement).click());
      await until(() => el.querySelector('[data-testid="chat-confirm"]'));
      expect(run).not.toHaveBeenCalled();
      const sentQ = h.step.mock.calls[1][0].messages.at(-1).text as string;
      expect(sentQ).toContain("작은 화면 screen_tasks 에서 「이 일 하기」(do_task)");
      expect(sentQ).toContain('값: {"value":"가"}');
      expect([...el.querySelectorAll(".cm-chat__user")].at(-1)?.textContent).toBe("이 일 하기 · 메모에 가 넣고 저장");
      await act(async () => ([...el.querySelectorAll('[data-testid="chat-confirm"] button')].at(-1) as HTMLElement).click());
      await idle();
      expect(rows["1"]).toBe("가");
      expect(run).toHaveBeenCalledTimes(1);
      rects.mockRestore();
    });
  });
});
