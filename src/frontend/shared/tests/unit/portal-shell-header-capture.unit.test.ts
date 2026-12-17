/** @vitest-environment happy-dom */
/**
 * 포털 머리 「캡처」 단추 — 「도구」·옆 칸 단추 왼쪽에 늘 있고, 지금 보고 있는 탭을 PNG 로 내려받는다.
 * 활성 탭이 없거나 찍는 중이면 막는다.
 */
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortalShell, type PortalShellProps, type PortalShellSidePanel } from "../../src/portal-shell/portal-shell";
import type { PortalShellMenuItem, PortalShellPageComponent } from "../../src/portal-shell/types";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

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

// 셸은 html-to-image 를 동적 import 로 부른다 — vi.mock 이 동적 import 도 가로챈다.
type CaptureOptions = { filter?: (node: HTMLElement) => boolean; fontEmbedCSS?: string; cacheBust?: boolean };
const toPng = vi.hoisted(() => vi.fn<(node: HTMLElement, options?: CaptureOptions) => Promise<string>>());
// 글꼴 CSS 는 모듈 안에 한 번만 만들어 두므로 이 파일의 시험 전체에서 처음 찍을 때 한 번만 불린다.
const getFontEmbedCSS = vi.hoisted(() => vi.fn(async (_node: HTMLElement) => "@font-face{font-family:T}"));
vi.mock("html-to-image", () => ({ toPng, getFontEmbedCSS }));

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

/** 동적 import·toPng 처럼 마이크로태스크 몇 번으로 끝나지 않는 비동기를 기다린다. */
async function waitUntil(check: () => void) {
  await act(async () => {
    await vi.waitFor(check, { timeout: 2000, interval: 10 });
  });
}

describe("PortalShell 머리 「캡처」 단추", () => {
  let rendered: Rendered | null = null;
  let downloads: string[] = [];
  const shell = (props: Partial<PortalShellProps> = {}) =>
    createElement(PortalShell, {
      appName: "TEST",
      menu: MENU,
      resolvePage: async () => Page,
      homePageId: null,
      storageKey: `portal-shell-capture-${Math.random()}`,
      ...props,
    });
  const capture = () => document.querySelector('[data-testid="portal-capture"]') as HTMLButtonElement | null;
  const right = () => document.querySelector(".portal-header__right") as HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    toPng.mockReset();
    toPng.mockResolvedValue("data:image/png;base64,AAAA");
    downloads = [];
    // happy-dom 이 data URL 로 이동하지 않게 내려받기 클릭은 이름만 모은다.
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 })));
  });
  afterEach(() => {
    rendered?.unmount();
    rendered = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("도크·옆 칸이 없어도 머리 오른쪽 맨 앞에 그린다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    expect(capture()).not.toBeNull();
    expect(right().firstElementChild).toBe(capture());
    expect(document.querySelector('[data-testid="widget-dock-tools"]')).toBeNull();
    expect(capture()!.textContent).toBe("캡처");
    expect(capture()!.getAttribute("aria-label")).toBe("화면 캡처");
    expect(capture()!.getAttribute("title")).toBe("지금 화면을 PNG 로 내려받습니다");
  });

  it("도크가 없고 옆 칸만 있으면 옆 칸 단추 바로 왼쪽이다", async () => {
    const side: PortalShellSidePanel = { label: "AI", open: false, onToggle: () => {}, render: () => null };
    rendered = renderWithMantine(shell({ sidePanel: side }));
    await flush();
    expect(right().firstElementChild).toBe(capture());
    expect(capture()!.nextElementSibling).toBe(document.querySelector('[data-testid="portal-side-panel-toggle"]'));
  });

  it("열린 탭이 없으면 막혀 있고, 탭을 열면 풀린다", async () => {
    // 홈 화면이 없고 메뉴도 비어 있으면 셸이 첫 메뉴 화면을 자동으로 열지 않아 탭이 하나도 없다.
    rendered = renderWithMantine(shell({ menu: { items: [] } }));
    await flush();
    expect(document.querySelector(".portal-shell__tab-page")).toBeNull();
    expect(capture()!.disabled).toBe(true);
    act(() => capture()!.click());
    await flush();
    expect(toPng).not.toHaveBeenCalled();
    await openTab("t:g/a");
    expect(document.querySelector(".portal-shell__tab-page")).not.toBeNull();
    expect(capture()!.disabled).toBe(false);
  });

  it("누르면 지금 탭 화면 영역을 PNG 로 찍어 「탭 제목-시각.png」 로 내려받는다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    expect(toPng).toHaveBeenCalledTimes(1);
    expect(toPng.mock.calls[0][0]).toBe(document.querySelector(".portal-shell__content-area"));
    expect(downloads[0]).toMatch(/^A-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.png$/);
  });

  it("찍는 동안은 막혀 두 번 눌러도 한 번만 찍고, 끝나면 다시 풀린다", async () => {
    let finish: (url: string) => void = () => {};
    toPng.mockImplementation(() => new Promise<string>((resolve) => (finish = resolve)));
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    const button = capture()!;
    act(() => {
      button.click();
      button.click();
    });
    await waitUntil(() => expect(toPng).toHaveBeenCalledTimes(1));
    expect(button.disabled).toBe(true);
    act(() => button.click());
    await flush();
    expect(toPng).toHaveBeenCalledTimes(1);
    await act(async () => finish("data:image/png;base64,AAAA"));
    await waitUntil(() => expect(button.disabled).toBe(false));
    expect(downloads).toHaveLength(1);
  });

  it("안 보이는 탭은 복사하지 않고, 글꼴 CSS 는 한 번만 만들어 다시 쓴다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    await openTab("t:g/b");
    const pages = Array.from(document.querySelectorAll<HTMLElement>(".portal-shell__tab-page"));
    expect(pages).toHaveLength(2);
    const hidden = pages.find((p) => p.style.display === "none")!;
    const shown = pages.find((p) => p.style.display !== "none")!;
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    const fontCallsAfterFirst = getFontEmbedCSS.mock.calls.length;
    expect(fontCallsAfterFirst).toBeLessThanOrEqual(1);
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(getFontEmbedCSS.mock.calls.length).toBe(fontCallsAfterFirst);
    const options = toPng.mock.calls[1][1]!;
    expect(options.filter!(hidden)).toBe(false);
    expect(options.filter!(shown)).toBe(true);
    expect(options.cacheBust).toBeUndefined();
    expect(options.fontEmbedCSS).toBe("@font-face{font-family:T}");
  });
});
