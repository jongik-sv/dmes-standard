/** @vitest-environment happy-dom */
/**
 * 포털 머리 「녹화」 단추(시험판) — 「캡처」 오른쪽에 있고, 누르면 화면 공유 창을 거쳐 녹화한다.
 * 녹화 중에는 빨간 점과 「중지 0:12 / 0:30」 을 보이고(30초가 되면 스스로 멈춘다), 누르거나 브라우저 「공유 중지」 로 멈추면 영상을 내려받는다.
 * 녹화 중 「캡처」 는 snapdom 대신 녹화 장면 한 장을 쓴다.
 * 녹화 중에는 표시 층이 동작·오류를 그리고, 멈추면 영상과 같은 이름의 동작 기록(-events.txt)도 내려받는다.
 */
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortalShell, type PortalShellProps } from "../../src/portal-shell/portal-shell";
import type { PortalShellMenuItem, PortalShellPageComponent } from "../../src/portal-shell/types";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";
import {
  installFakeScreenRecording,
  installFakeVideoFrames,
  type FakeScreenRecording,
  type FakeVideoFrames,
} from "./fake-screen-recording";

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

const SNAP_PNG = new Blob(["snapdom-png"], { type: "image/png" });
const FRAME_PNG = new Blob(["frame-png"], { type: "image/png" });
const toBlob = vi.hoisted(() => vi.fn<(options?: unknown) => Promise<Blob>>());
const snapdom = vi.hoisted(() => vi.fn<(node: HTMLElement, options?: unknown) => Promise<{ toBlob: typeof toBlob }>>());
vi.mock("@zumer/snapdom", () => ({ snapdom }));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@mantine/notifications", async (orig) => {
  const actual = await orig<typeof import("@mantine/notifications")>();
  return { ...actual, notifications: { ...actual.notifications, show: notify } };
});

class FakeClipboardItem {
  constructor(public readonly items: Record<string, Promise<Blob>>) {}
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

/**
 * 비동기(공유 창·녹화기 이벤트)가 끝나 화면이 바뀔 때까지 기다린다. act 안에서 기다리면 React 가
 * act 가 끝날 때까지 다시 그리지 않으므로, 확인할 때마다 act 로 밀린 일을 흘려보낸다.
 */
async function waitUntil(check: () => void) {
  await vi.waitFor(
    async () => {
      await flush();
      check();
    },
    { timeout: 2000, interval: 10 }
  );
}

describe("PortalShell 머리 「녹화」 단추", () => {
  let rendered: Rendered | null = null;
  let downloads: string[] = [];
  let blobs: Blob[] = [];
  let clipboardWrites: Array<Promise<Blob>> = [];
  let fake: FakeScreenRecording;
  let frames: FakeVideoFrames | null = null;
  const shell = (props: Partial<PortalShellProps> = {}) =>
    createElement(PortalShell, {
      appName: "TEST",
      menu: MENU,
      resolvePage: async () => Page,
      homePageId: null,
      storageKey: `portal-shell-record-${Math.random()}`,
      ...props,
    });
  const record = () => document.querySelector('[data-testid="portal-record"]') as HTMLButtonElement;
  const capture = () => document.querySelector('[data-testid="portal-capture"]') as HTMLButtonElement;
  const contentArea = () => document.querySelector(".portal-shell__content-area");
  const isRecording = () => record().dataset.recording === "true";

  async function renderWithTab(props: Partial<PortalShellProps> = {}) {
    rendered = renderWithMantine(shell(props));
    await flush();
    await openTab("t:g/a");
  }

  async function startRecording() {
    act(() => record().click());
    await waitUntil(() => expect(isRecording()).toBe(true));
  }

  beforeEach(() => {
    localStorage.clear();
    toBlob.mockReset();
    toBlob.mockResolvedValue(SNAP_PNG);
    snapdom.mockReset();
    snapdom.mockImplementation(async () => ({ toBlob }));
    notify.mockReset();
    downloads = [];
    blobs = [];
    clipboardWrites = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return "blob:record";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 })));
    vi.stubGlobal("ClipboardItem", FakeClipboardItem);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: vi.fn(async (items: FakeClipboardItem[]) => {
          clipboardWrites.push(items[0].items["image/png"]);
          await items[0].items["image/png"];
        }),
      },
    });
    fake = installFakeScreenRecording();
  });
  afterEach(async () => {
    vi.useRealTimers();
    rendered?.unmount();
    rendered = null;
    // 셸이 내려가면 녹화를 멈추고 영상을 내려받는다 — 다음 시험으로 새지 않게 여기서 끝낸다.
    await new Promise((resolve) => setTimeout(resolve, 10));
    frames?.restore();
    frames = null;
    fake.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("「캡처」 바로 오른쪽에 「녹화」 를 그린다", async () => {
    await renderWithTab();
    expect(capture().nextElementSibling).toBe(record());
    expect(record().textContent).toBe("녹화");
    expect(record().getAttribute("aria-label")).toBe("화면 녹화");
    expect(record().disabled).toBe(false);
    expect(record().title).toBe("지금 화면을 동영상(초당 10장)으로 최대 30초 녹화합니다. 클릭·드래그·특수 키·오류를 화면에 표시하고, 다시 누르거나 30초가 되면 영상과 동작 기록을 내려받습니다");
  });

  it("https·localhost 가 아니면 막고 title 로 이유를 보인다", async () => {
    fake = installFakeScreenRecording({ secure: false });
    await renderWithTab();
    expect(record().disabled).toBe(true);
    expect(record().title).toBe("녹화할 수 없습니다 — https 주소나 localhost 에서만 녹화할 수 있습니다");
    act(() => record().click());
    await flush();
    expect(fake.getDisplayMedia).not.toHaveBeenCalled();
  });

  it("getDisplayMedia·MediaRecorder 가 없는 브라우저면 막는다", async () => {
    fake = installFakeScreenRecording({ displayMedia: false });
    await renderWithTab();
    expect(record().disabled).toBe(true);
    expect(record().title).toBe("녹화할 수 없습니다 — 이 브라우저는 화면 녹화를 지원하지 않습니다");
    rendered?.unmount();
    fake = installFakeScreenRecording({ recorder: false });
    await renderWithTab();
    expect(record().disabled).toBe(true);
    expect(record().title).toBe("녹화할 수 없습니다 — 이 브라우저는 동영상 저장을 지원하지 않습니다");
  });

  it("열린 탭이 없으면 막는다", async () => {
    rendered = renderWithMantine(shell({ menu: { items: [] } }));
    await flush();
    expect(record().disabled).toBe(true);
  });

  it("누르면 공유 창을 열고 화면 영역만 잘라 녹화한다 — 빨간 점과 「중지 0:00」", async () => {
    await renderWithTab();
    act(() => record().click());
    // 누른 그 순간에 공유 창을 연다.
    expect(fake.getDisplayMedia).toHaveBeenCalledTimes(1);
    // 공유 창이 떠 있는 동안에는 다시 못 누른다.
    expect(record().disabled).toBe(true);
    await waitUntil(() => expect(isRecording()).toBe(true));
    expect(fake.fromElement).toHaveBeenCalledWith(contentArea());
    expect(fake.lastTrack().cropTo).toHaveBeenCalledTimes(1);
    expect(record().disabled).toBe(false);
    expect(record().querySelector(".portal-shell__record-dot")).not.toBeNull();
    expect(record().textContent).toBe("중지 0:00 / 0:30");
    expect(record().getAttribute("aria-label")).toBe("녹화 중지");
    expect(fake.lastRecorder().state).toBe("recording");
  });

  it("녹화 중에는 지난 시간을 「중지 0:12」 처럼 보인다", async () => {
    let clock = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    await renderWithTab();
    await startRecording();
    expect(record().textContent).toBe("중지 0:00 / 0:30");
    clock += 12_345;
    act(() => vi.advanceTimersByTime(1000));
    expect(record().textContent).toBe("중지 0:12 / 0:30");
    // 최대 길이를 넘겨 보이지 않는다(멈추는 사이 1초).
    clock += 60_000;
    act(() => vi.advanceTimersByTime(1000));
    expect(record().textContent).toBe("중지 0:30 / 0:30");
  });

  it("30초가 되면 스스로 멈추고 영상과 동작 기록을 내려받으며 그 사실을 알린다", async () => {
    // 녹화 모듈이 거는 30초 타이머만 잡아 바로 울린다(나머지 타이머는 그대로).
    const realSetTimeout = window.setTimeout;
    let fireLimit: (() => void) | null = null;
    vi.spyOn(window, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms === 30_000) {
        fireLimit = fn;
        return 0;
      }
      return realSetTimeout(fn, ms, ...rest);
    }) as typeof window.setTimeout);
    await renderWithTab();
    await startRecording();
    expect(fireLimit).not.toBeNull();
    act(() => fireLimit!());
    expect(fake.lastRecorder().state).toBe("inactive");
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(downloads[0]).toMatch(/\.mp4$/);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/^30초가 되어 녹화를 마쳤습니다\. 녹화 영상과 동작 기록을 내려받았습니다\./) }));
    await waitUntil(() => expect(record().textContent).toBe("녹화"));
  });

  it("「중지」 를 누르면 멈추고 「탭 제목-시각.mp4」 와 같은 이름의 동작 기록을 내려받은 뒤 원래대로 돌아간다", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await renderWithTab();
    await startRecording();
    const track = fake.lastTrack();
    act(() => record().click());
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(downloads[0]).toMatch(/^A-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.mp4$/);
    expect(downloads[1]).toBe(downloads[0].replace(/\.mp4$/, "-events.txt"));
    const events = await blobs[1].text();
    expect(blobs[1].type).toBe("text/plain;charset=utf-8");
    expect(events).toContain("# 화면: A · 녹화 시작: ");
    expect(events).toMatch(/\t클릭\t녹화 중지\n/);
    expect(events).toMatch(/\t녹화 끝\n$/);
    // 연속 내려받기가 막혀도 기록을 잃지 않게 콘솔에도 남긴다.
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^\[PortalShell\] 녹화 동작 기록\n# 화면 녹화 동작 기록/));
    expect(track.stop).toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/^녹화 영상과 동작 기록을 내려받았습니다\. 동작 기록이 안 보이면 브라우저의 「여러 파일 다운로드」 를 허용하세요\.$/) }));
    await waitUntil(() => expect(isRecording()).toBe(false));
    expect(record().textContent).toBe("녹화");
    expect(record().disabled).toBe(false);
  });

  it("녹화하는 동안만 표시 층을 켠다 — 오류 알림을 빨간 띠로 보이고, 멈추면 걷는다", async () => {
    await renderWithTab();
    expect(document.querySelector("[data-record-overlay]")).toBeNull();
    await startRecording();
    expect(document.querySelector("[data-record-overlay]")).not.toBeNull();
    const { notificationsStore } = await vi.importActual<typeof import("@mantine/notifications")>("@mantine/notifications");
    act(() => {
      notificationsStore.setState((state) => ({
        ...state,
        notifications: [...state.notifications, { id: "e1", message: "저장하지 못했습니다.", color: "red" }],
      }));
    });
    expect(document.querySelector(".record-overlay__error")?.textContent).toContain("오류: 저장하지 못했습니다.");
    act(() => record().click());
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(document.querySelector("[data-record-overlay]")).toBeNull();
    expect(await blobs[1].text()).toMatch(/\t오류\t저장하지 못했습니다\.\t오류 알림/);
  });

  it("MP4 를 지원하지 않으면 webm 으로 내려받는다", async () => {
    fake = installFakeScreenRecording({ mimeTypes: ["video/webm;codecs=vp9", "video/webm"] });
    await renderWithTab();
    await startRecording();
    expect(fake.lastRecorder().mimeType).toBe("video/webm;codecs=vp9");
    act(() => record().click());
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(downloads[0]).toMatch(/^A-.*\.webm$/);
    expect(downloads[1]).toMatch(/^A-.*-events\.txt$/);
  });

  it("브라우저 「공유 중지」 표시줄로 멈춰도 같은 내려받기를 한다", async () => {
    await renderWithTab();
    await startRecording();
    act(() => fake.lastTrack().endByBrowser());
    await waitUntil(() => expect(downloads).toHaveLength(2));
    expect(downloads[0]).toMatch(/\.mp4$/);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/^녹화 영상과 동작 기록을 내려받았습니다\. 동작 기록이 안 보이면 브라우저의 「여러 파일 다운로드」 를 허용하세요\.$/) }));
    await waitUntil(() => expect(record().textContent).toBe("녹화"));
  });

  it("공유 창에서 취소하면 알림 없이 원래대로 — 다시 누를 수 있다", async () => {
    await renderWithTab();
    fake.rejectNext(new DOMException("Permission denied by user", "NotAllowedError"));
    act(() => record().click());
    await waitUntil(() => expect(record().disabled).toBe(false));
    expect(isRecording()).toBe(false);
    expect(notify).not.toHaveBeenCalled();
    expect(downloads).toHaveLength(0);
    await startRecording();
    expect(fake.getDisplayMedia).toHaveBeenCalledTimes(2);
  });

  it("공유 창이 다른 이유로 실패하거나 녹화기 오류면 빨간 알림", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await renderWithTab();
    fake.rejectNext(new DOMException("no source", "NotFoundError"));
    act(() => record().click());
    await waitUntil(() =>
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "녹화를 시작하지 못했습니다.", color: "red" }))
    );
    await startRecording();
    act(() => fake.lastRecorder().fail(new Error("disk full")));
    await waitUntil(() =>
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "녹화하지 못했습니다.", color: "red" }))
    );
    await waitUntil(() => expect(isRecording()).toBe(false));
    expect(downloads).toHaveLength(0);
  });

  it("셸이 내려가면(로그아웃 등) 녹화를 멈추고 영상을 내려받는다", async () => {
    await renderWithTab();
    await startRecording();
    const track = fake.lastTrack();
    rendered!.unmount();
    rendered = null;
    await vi.waitFor(() => expect(downloads).toHaveLength(2));
    expect(downloads[0]).toMatch(/\.mp4$/);
    expect(track.stop).toHaveBeenCalled();
  });

  it("녹화 중 「캡처」 는 snapdom 대신 녹화 장면 한 장을 PNG 로 내려받고 클립보드에 넣는다", async () => {
    frames = installFakeVideoFrames(FRAME_PNG);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await renderWithTab();
    await startRecording();
    act(() => capture().click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    expect(snapdom).not.toHaveBeenCalled();
    expect(downloads[0]).toMatch(/^A-.*\.png$/);
    expect(frames.drawImage).toHaveBeenCalledTimes(1);
    await expect(clipboardWrites[0]).resolves.toBe(FRAME_PNG);
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^\[PortalShell\] 녹화 장면 캡처 \d+ms$/));
    // 녹화는 계속된다.
    expect(isRecording()).toBe(true);
  });

  it("화면 영역을 자르지 못한 녹화(전체 화면)면 「캡처」 는 snapdom 으로 찍는다", async () => {
    fake = installFakeScreenRecording({ crop: false });
    frames = installFakeVideoFrames(FRAME_PNG);
    await renderWithTab();
    await startRecording();
    act(() => capture().click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    expect(snapdom).toHaveBeenCalledTimes(1);
    expect(frames.drawImage).not.toHaveBeenCalled();
    await expect(clipboardWrites[0]).resolves.toBe(SNAP_PNG);
    // 표시 층은 body 에 붙어 있어 화면 영역만 찍는 snapdom 그림에는 들어가지 않는다.
    const overlay = document.querySelector("[data-record-overlay]");
    expect(overlay).not.toBeNull();
    expect(snapdom.mock.calls[0][0].contains(overlay)).toBe(false);
  });

  it("녹화 장면을 못 꺼내면 snapdom 으로 찍는다", async () => {
    frames = installFakeVideoFrames(FRAME_PNG);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    await renderWithTab();
    await startRecording();
    act(() => capture().click());
    await waitUntil(() => expect(downloads).toHaveLength(1));
    expect(snapdom).toHaveBeenCalledTimes(1);
    await expect(clipboardWrites[0]).resolves.toBe(SNAP_PNG);
  });

  it("녹화를 멈춘 뒤 「캡처」 는 다시 snapdom 으로 찍는다", async () => {
    frames = installFakeVideoFrames(FRAME_PNG);
    await renderWithTab();
    await startRecording();
    act(() => record().click());
    await waitUntil(() => expect(isRecording()).toBe(false));
    act(() => capture().click());
    await waitUntil(() => expect(downloads).toHaveLength(3));
    expect(snapdom).toHaveBeenCalledTimes(1);
    expect(frames.drawImage).not.toHaveBeenCalled();
  });
});
