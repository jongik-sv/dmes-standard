/** @vitest-environment happy-dom */
/** 업무 화면 오른쪽 옆 칸(PortalShell sidePanel) — 지정할 때만 머리 단추와 칸이 생기고, 닫으면 숨기기만 한다. */
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortalShell, type PortalShellProps, type PortalShellSidePanel, type PortalShellSidePanelTab } from "../../src/portal-shell/portal-shell";
import type { PortalShellMenuItem, PortalShellPageComponent } from "../../src/portal-shell/types";
import { renderWithMantine, rerender, type Rendered } from "./mantine-test-utils";

for (const name of ["localStorage", "sessionStorage"] as const) {
  if (typeof globalThis[name] !== "undefined") continue;
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => [...store.keys()][index] ?? null,
      get length() {
        return store.size;
      },
    },
  });
}

vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => undefined) }));

const Page: PortalShellPageComponent = () => createElement("div", null, "page");

function pageNode(id: string, text: string): PortalShellMenuItem {
  return {
    id,
    name: id,
    displayText: text,
    type: "page",
    items: [],
    parentId: "g",
    expended: null,
    path: "/",
    moduleId: "t",
    pageName: id,
    componentPath: `g/${id}`,
  };
}

// t:g/a·t:g/b 만 메뉴에 있다. t:g/zzz 는 메뉴에 없는 화면이다.
const MENU = {
  items: [
    {
      id: "g",
      name: "g",
      displayText: "그룹",
      type: "dir" as const,
      items: [pageNode("a", "A"), pageNode("b", "B")],
      parentId: null,
      expended: null,
      path: "/",
      moduleId: "t",
      pageName: null,
    },
  ],
};

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function openTab(pageId: string) {
  await act(async () => {
    window.dispatchEvent(new CustomEvent("portal-open-tab", { detail: { pageId } }));
  });
  await flush();
}


describe("PortalShell sidePanel", () => {
  let rendered: Rendered | null = null;
  let storageKey = "";
  const shell = (props: Partial<PortalShellProps> = {}) =>
    createElement(PortalShell, { appName: "TEST", menu: MENU, resolvePage: async () => Page, homePageId: "t:home", storageKey, ...props });
  const toggle = () => document.querySelector('[data-testid="portal-side-panel-toggle"]') as HTMLButtonElement | null;
  const panel = () => document.querySelector('[data-testid="portal-side-panel"]') as HTMLElement | null;

  beforeEach(() => {
    storageKey = `portal-shell-side-${Math.random()}`;
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 })));
  });
  afterEach(() => {
    rendered?.unmount();
    rendered = null;
    vi.unstubAllGlobals();
  });

  it("지정하지 않으면 단추도 칸도 없다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    expect(toggle()).toBeNull();
    expect(panel()).toBeNull();
    expect(document.querySelector(".portal-shell__body")?.children).toHaveLength(2);
  });

  it("본문 세 번째 칸에 그리고, 닫으면 내용은 남고 숨긴다", async () => {
    const onToggle = vi.fn();
    const side = (open: boolean): PortalShellSidePanel => ({ label: "AI", open, onToggle, render: () => createElement("input", { id: "keep" }) });
    rendered = renderWithMantine(shell({ sidePanel: side(true) }));
    await flush();
    expect(document.querySelector(".portal-shell__body")?.lastElementChild).toBe(panel());
    expect(toggle()?.textContent).toBe("AI");
    expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
    const kept = document.getElementById("keep");
    act(() => toggle()?.click());
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(rendered, shell({ sidePanel: side(false) }));
    expect(panel()?.style.display).toBe("none");
    expect(document.getElementById("keep")).toBe(kept);
  });

  it("활성 탭과 탭 목록을 넘긴다. 불러오는 중인 탭은 loading", async () => {
    const seen: { activeTabId: string | null; tabs: PortalShellSidePanelTab[] }[] = [];
    let resolve: (p: PortalShellPageComponent) => void = () => {};
    const side: PortalShellSidePanel = { label: "AI", open: true, onToggle: () => {}, render: (ctx) => (seen.push(ctx), null) };
    rendered = renderWithMantine(shell({ sidePanel: side, resolvePage: (id: string) => (id === "t:g/a" ? new Promise<PortalShellPageComponent>((r) => (resolve = r)) : Promise.resolve(Page)) } as Partial<PortalShellProps>));
    await flush();
    await openTab("t:g/a");
    const find = () => seen[seen.length - 1].tabs.find((t) => t.pageId === "t:g/a");
    expect(find()).toMatchObject({ title: "A", loading: true });
    expect(seen[seen.length - 1].activeTabId).toBe(find()?.id);
    await act(async () => resolve(Page));
    await flush();
    expect(find()?.loading).toBe(false);
  });

  it("보이는 옆 칸 폭을 --portal-side-panel-width 로 알린다 — 대화 상자는 그만큼 비켜 놓인다. 숨기거나 내리면 지운다", async () => {
    const seen: { cb: (entries: { contentRect: { width: number } }[]) => void; el: Element }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private cb: (entries: { contentRect: { width: number } }[]) => void) {}
        observe(el: Element) {
          seen.push({ cb: this.cb, el });
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const side = (open: boolean): PortalShellSidePanel => ({ label: "AI", open, onToggle: () => {}, render: () => null });
    const root = document.documentElement;
    rendered = renderWithMantine(shell({ sidePanel: side(true) }));
    await flush();
    const ob = seen.find((s) => s.el === panel());
    expect(ob).toBeDefined();
    act(() => ob!.cb([{ contentRect: { width: 380.4 } }]));
    expect(root.style.getPropertyValue("--portal-side-panel-width")).toBe("381px");
    // 닫으면(display:none) 폭 0 이 온다.
    act(() => ob!.cb([{ contentRect: { width: 0 } }]));
    expect(root.style.getPropertyValue("--portal-side-panel-width")).toBe("");
    act(() => ob!.cb([{ contentRect: { width: 400 } }]));
    rendered.unmount();
    rendered = null;
    expect(root.style.getPropertyValue("--portal-side-panel-width")).toBe("");
  });
});
