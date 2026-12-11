/** @vitest-environment happy-dom */
/**
 * WidgetWorkspace — AI 도우미 단추·칸 등록(2026-12-11).
 * 위젯 화면의 단추가 맨 <button> 이라 도우미가 [배치 편집]·(+) 를 못 눌렀다. 탭 추가 → 이름 → 위젯 추가 → [완료] 가 도우미 손으로 되는지 본다.
 */
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";
import { WidgetWorkspace } from "../../src/widget";
import type { WidgetItem, WidgetRegistry, WidgetStore, WidgetTab } from "../../src/widget";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mcm:csa/commWidgetMng", serviceId: "", tabId: "t1" };
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const load = async () => ({ default: () => h("p", null, "위젯") });
const REG: WidgetRegistry = {
  "t.a": { meta: { id: "t.a", title: "생산 실적", defaultSize: { w: 6, h: 6 }, multiple: false }, load },
  "t.b": { meta: { id: "t.b", title: "품질 현황", defaultSize: { w: 6, h: 6 } }, load },
};
const item = (instId: string): WidgetItem => ({ instId, widgetId: "t.a", x: 0, y: 0, w: 6, h: 6, locked: false, config: null });

function makeStore(): WidgetStore & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    load: vi.fn(async (): Promise<WidgetTab[]> => [{ tabId: "home", name: "홈", seq: 0, locked: false, items: [item("h1")] }]),
    saveTab: vi.fn(async (t: WidgetTab) => {
      calls.push(`saveTab:${t.name}:${t.items.map((i) => i.widgetId).join(",")}`);
    }),
    deleteTab: vi.fn(async () => {}),
    reorderTabs: vi.fn(async () => {}),
    resetHome: vi.fn(async () => {}),
  };
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(node: ReactNode) {
  act(() => root.render(h(TabPageContext.Provider, { value: TAB }, node)));
  await flush();
}

const session = () => createScreenSession(() => screenOpsStore.get("t1"));
const buttons = () => (session().describe()?.buttons ?? []).map((b) => `${b.place}/${b.label}:${b.kind}${b.disabled ? "(off)" : ""}`);
const press = async (name: string, place?: string) => {
  await act(async () => {
    await session().findButton(name, place ? { place } : undefined).run();
  });
  await flush();
};

describe("WidgetWorkspace — AI 도우미", () => {
  it("보기 모드에서 [배치 편집]·[새 탭]·탭이 단추로 오른다", async () => {
    await mount(h(WidgetWorkspace, { registry: REG, homeDefault: [], store: makeStore(), confirm: async () => true, notify: () => {}, boardWidth: 1440 }));
    const list = buttons();
    expect(list).toContain("/배치 편집:direct");
    expect(list).toContain("위젯 탭/새 탭:direct");
    expect(list).toContain("위젯 탭/홈:direct");
    // 편집 중에만 보이는 단추와 서랍은 없다.
    expect(list.some((b) => b.endsWith("/완료:confirm"))).toBe(false);
    expect(list.some((b) => b.startsWith("위젯 추가/"))).toBe(false);
  });

  it("새 탭 → 이름 → 위젯 추가 → [완료] 를 도우미가 끝낸다", async () => {
    const store = makeStore();
    await mount(h(WidgetWorkspace, { registry: REG, homeDefault: [], store, confirm: async () => true, notify: () => {}, boardWidth: 1440 }));
    await press("새 탭");

    // 편집 중 — 서랍 위젯·[완료](확인 뒤)·[취소] 가 오른다.
    const list = buttons();
    expect(list).toContain("위젯 추가/생산 실적:direct");
    expect(list).toContain("위젯 추가/품질 현황:direct");
    expect(list).toContain("/완료:confirm");
    expect(list).toContain("/취소:direct");
    expect(list.some((b) => b.endsWith("/배치 편집:direct"))).toBe(false);

    // 새 탭 이름 칸이 입력 폼으로 오른다.
    const forms = session().describe()?.forms ?? [];
    const form = forms.find((f) => f.fields.some((x) => x.key === "탭 이름"));
    expect(form).toBeDefined();
    const s = session();
    s.fillCell(form!.gridId, form!.key, "탭 이름", "생산 요약");
    await act(async () => void s.commit());
    await flush();
    expect([...document.querySelectorAll('[role="tab"] > span:first-child')].map((e) => e.textContent?.trim())).toContain("생산 요약");

    await press("생산 실적", "위젯 추가");
    await press("품질 현황", "위젯 추가");
    // 놓인 위젯은 읽기 전용 목록 「배치한 위젯」 으로 읽는다.
    const board = (await session().rows("widgetBoard")).rows.map((r) => [r.위젯, r.ID, r.가로, r.세로]);
    expect(board).toEqual([
      ["생산 실적", "t.a", 6, 6],
      ["품질 현황", "t.b", 6, 6],
    ]);
    expect(session().describe()?.grids.find((g) => g.gridId === "widgetBoard")?.title).toBe("배치한 위젯 · 생산 요약");
    // 하나만 놓는 위젯(multiple false)은 놓인 뒤 서랍에서 막힌다.
    expect(buttons()).toContain("위젯 추가/생산 실적:direct(off)");

    await act(async () => {
      await session().pressButton(session().findButton("완료"), { confirmed: true, stillValid: () => true });
    });
    await flush();
    expect(store.calls).toEqual(["saveTab:생산 요약:t.a,t.b"]);
    expect(buttons()).toContain("/배치 편집:direct");
  });

  it("좁은 화면(AI 창을 연 때)에서 서랍이 숨어도 도우미는 위젯을 첫 빈 자리에 넣는다", async () => {
    const store = makeStore();
    await mount(h(WidgetWorkspace, { registry: REG, homeDefault: [], store, confirm: async () => true, notify: () => {}, boardWidth: 800 }));
    await press("새 탭");
    expect(document.querySelector(".cm-widget-picker")).toBeNull();
    expect(buttons()).toContain("위젯 추가/품질 현황:direct");
    await press("품질 현황", "위젯 추가");
    expect(document.querySelectorAll(".cm-widget").length).toBe(1);
  });
});
