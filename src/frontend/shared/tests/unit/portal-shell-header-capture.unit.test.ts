/** @vitest-environment happy-dom */
/**
 * 포털 머리 「캡처」 단추 — 「도구」·옆 칸 단추 왼쪽에 늘 있고, 지금 보고 있는 탭을 PNG 로 내려받고 클립보드에도 넣는다.
 * 활성 탭이 없으면 막고, 찍는 중에 다시 누르면 무시한다. 마우스를 올리면 미리 찍어 둔다.
 */
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortalShell, type PortalShellProps, type PortalShellSidePanel } from "../../src/portal-shell/portal-shell";
import { CAPTURE_HIDDEN_TAB_SELECTOR } from "../../src/portal-shell/capture";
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

// 셸은 snapdom 을 동적 import 로 부른다 — vi.mock 이 동적 import 도 가로챈다.
type CaptureOptions = { exclude?: string[]; excludeMode?: string; backgroundColor?: string };
const PNG = new Blob(["png"], { type: "image/png" });
const toBlob = vi.hoisted(() => vi.fn<(options?: unknown) => Promise<Blob>>());
const snapdom = vi.hoisted(() => vi.fn<(node: HTMLElement, options?: CaptureOptions) => Promise<{ toBlob: typeof toBlob }>>());
vi.mock("@zumer/snapdom", () => ({ snapdom }));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@mantine/notifications", async (orig) => {
  const actual = await orig<typeof import("@mantine/notifications")>();
  return { ...actual, notifications: { ...actual.notifications, show: notify } };
});

/** 클립보드 가짜 — write 가 받은 PNG Promise 를 모은다. */
class FakeClipboardItem {
  constructor(public readonly items: Record<string, Promise<Blob>>) {}
}
let clipboardWrites: Array<Promise<Blob>> = [];
let clipboardWrite: ReturnType<typeof vi.fn>;
function installClipboard(available: boolean) {
  clipboardWrites = [];
  clipboardWrite = vi.fn(async (items: FakeClipboardItem[]) => {
    const png = items[0].items["image/png"];
    clipboardWrites.push(png);
    await png;
  });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: available ? { write: clipboardWrite } : undefined,
  });
  if (available) vi.stubGlobal("ClipboardItem", FakeClipboardItem);
}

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
  const contentArea = () => document.querySelector(".portal-shell__content-area");

  beforeEach(() => {
    localStorage.clear();
    toBlob.mockReset();
    toBlob.mockResolvedValue(PNG);
    snapdom.mockReset();
    snapdom.mockImplementation(async () => ({ toBlob }));
    notify.mockReset();
    downloads = [];
    // happy-dom 이 blob 주소로 이동하지 않게 내려받기 클릭은 이름만 모은다.
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:capture");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 })));
    installClipboard(true);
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
    expect(capture()!.getAttribute("title")).toBe("지금 화면을 PNG 로 내려받고 클립보드에 넣습니다");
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
    expect(snapdom).not.toHaveBeenCalled();
    await openTab("t:g/a");
    expect(document.querySelector(".portal-shell__tab-page")).not.toBeNull();
    expect(capture()!.disabled).toBe(false);
  });

  it("누르면 지금 탭 화면 영역을 PNG 로 찍어 「탭 제목-시각.png」 로 내려받고 클립보드에도 넣는다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    expect(snapdom).toHaveBeenCalledTimes(1);
    expect(snapdom.mock.calls[0][0]).toBe(contentArea());
    expect(toBlob).toHaveBeenCalledWith({ type: "png" });
    expect(downloads[0]).toMatch(/^A-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.png$/);
    expect(clipboardWrites).toHaveLength(1);
    await expect(clipboardWrites[0]).resolves.toBe(PNG);
    await waitUntil(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "화면을 내려받고 클립보드에 넣었습니다." })));
  });

  it("클립보드 쓰기는 그림이 나오기 전, 누른 그 순간에 시작한다", async () => {
    let finish: () => void = () => {};
    snapdom.mockImplementation(() => new Promise((resolve) => (finish = () => resolve({ toBlob }))));
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    act(() => capture()!.click());
    // 아직 그림을 만드는 중인데 클립보드 쓰기는 이미 불렸다(브라우저가 누른 순간의 쓰기만 허용한다).
    expect(clipboardWrite).toHaveBeenCalledTimes(1);
    expect(downloads).toHaveLength(0);
    await waitUntil(() => expect(snapdom).toHaveBeenCalledTimes(1));
    await act(async () => finish());
    await waitUntil(() => expect(downloads).toHaveLength(1));
  });

  it("클립보드를 쓸 수 없는 브라우저면 내려받기만 한다", async () => {
    installClipboard(false);
    vi.stubGlobal("ClipboardItem", undefined);
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    await waitUntil(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "화면을 내려받았습니다." })));
  });

  it("찍다가 실패하면 내려받지 않고 알리며, 다시 누를 수 있다", async () => {
    snapdom.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    act(() => capture()!.click());
    await waitUntil(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "화면을 캡처하지 못했습니다." })));
    expect(downloads).toHaveLength(0);
    await expect(clipboardWrites[0]).rejects.toThrow("boom");
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
  });

  it("찍는 동안 다시 눌러도 한 번만 찍고, 단추 모양(disabled)은 바꾸지 않는다", async () => {
    let finish: () => void = () => {};
    snapdom.mockImplementation(() => new Promise((resolve) => (finish = () => resolve({ toBlob }))));
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    const button = capture()!;
    act(() => {
      button.click();
      button.click();
    });
    await waitUntil(() => expect(snapdom).toHaveBeenCalledTimes(1));
    // 찍는 동안 DOM 을 바꾸면 snapdom 이 미리 찍어 둔 결과를 버린다.
    expect(button.disabled).toBe(false);
    act(() => button.click());
    await flush();
    expect(snapdom).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    snapdom.mockImplementation(async () => ({ toBlob }));
    act(() => button.click());
    await waitUntil(() => expect(downloads).toHaveLength(2));
  });

  it("안 보이는 탭은 data-active=false 로 표시되고 선택자로 복사에서 뺀다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    await openTab("t:g/b");
    const pages = Array.from(document.querySelectorAll<HTMLElement>(".portal-shell__tab-page"));
    expect(pages).toHaveLength(2);
    const hidden = pages.find((p) => p.style.display === "none")!;
    const shown = pages.find((p) => p.style.display !== "none")!;
    expect(hidden.dataset.active).toBe("false");
    expect(shown.dataset.active).toBe("true");
    expect(Array.from(document.querySelectorAll(CAPTURE_HIDDEN_TAB_SELECTOR))).toEqual([hidden]);
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    const options = snapdom.mock.calls[0][1]!;
    // 함수가 아닌 선택자 글자여야 snapdom 이 바뀌지 않은 화면의 결과를 기억해 다시 쓴다.
    expect(options.exclude).toEqual([CAPTURE_HIDDEN_TAB_SELECTOR]);
    expect(options.excludeMode).toBe("remove");
    expect(options.backgroundColor).toBe("#ffffff");
    // 두 번째 캡처도 같은 설정 객체를 넘긴다.
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(snapdom.mock.calls[1][1]).toBe(options);
  });

  it("마우스를 올리면 같은 설정 객체로 미리 찍어 두고 내려받지는 않는다", async () => {
    rendered = renderWithMantine(shell());
    await flush();
    await openTab("t:g/a");
    act(() => {
      capture()!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      capture()!.dispatchEvent(new PointerEvent("pointerenter", { bubbles: false }));
    });
    await waitUntil(() => expect(snapdom).toHaveBeenCalledTimes(1));
    expect(snapdom.mock.calls[0][0]).toBe(contentArea());
    expect(toBlob).not.toHaveBeenCalled();
    act(() => capture()!.click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    expect(snapdom.mock.calls[1][1]).toBe(snapdom.mock.calls[0][1]);
  });
});
