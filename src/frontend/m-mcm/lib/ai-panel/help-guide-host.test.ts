/** @vitest-environment happy-dom */
// 도움말 따라 하기 — 도움말 링크 요청 → AI 창 단계 카드 → 화면 규칙·AI 확인 → 다음 단계(설계 2026-12-18-help-guided-tasks).
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ step: vi.fn() }));
vi.mock("./api", () => ({ requestStep: h.step }));
vi.mock("@/lib/portal-menu-store", () => ({
  usePortalMenuItems: () => [],
  usePortalMenuPageIds: () => new Set(["m:a/a"]),
  menuItemPageId: () => "",
}));
vi.mock("@dk-oasis/shared/widget", () => ({ openPortalPage: () => {} }));
vi.mock("@dk-oasis/shared/code-sandbox", () => ({ runInSandbox: vi.fn() }));
vi.mock("@/lib/help/help-doc", () => ({
  HELP_NOT_FOUND: "없음 문구",
  useHelpAccess: () => ({ ready: true, read: true, readIt: false, userId: "u" }),
  fetchHelpIndex: vi.fn().mockResolvedValue([]),
  findHelp: vi.fn(),
  fetchHelpCard: vi.fn(),
  fetchHelpSection: vi.fn(),
  loadHelpDoc: vi.fn(),
}));
vi.mock("@/lib/help/HelpRefModal", () => ({ HelpRefModal: () => null }));
import { screenOpsStore, type ScreenAction } from "@dk-oasis/shared/screen-ops";
import { requestHelpGuide, setHelpGuideAvailable } from "@/lib/help-guide/guide-bus";
import { addGuideLinks } from "@/lib/help-guide/guide-steps";
import { AiPanelHost } from "./AiPanelHost";

const DOC = `# 가 사용 방법

## 작업 순서

### 새 용어 등록

1. 「검색어」에 표기를 입력하고 [조회]를 누르세요. 같은 용어가 이미 있는지 확인합니다.
2. [등록]을 누르세요.
`;
const answer = (t: string) => ({ text: t, toolCalls: [], finish: "stop", thinking: false, remainingToday: 1 });

let root: Root;
let el: HTMLElement;
let screen: HTMLElement;

const draw = () =>
  root.render(
    createElement(
      MantineProvider,
      null,
      createElement(AiPanelHost, { activeTabId: "t1", tabs: [{ id: "t1", pageId: "m:a/a", title: "가 화면", loading: false }], modelLabel: "m", width: 380, onWidthChange: () => {}, onClose: () => {} }),
    ),
  );
const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function until(f: () => unknown) {
  for (let i = 0; i < 200 && !f(); i++) await wait(20);
  expect(f()).toBeTruthy();
}
/** 마지막 단계 카드. */
const card = () => [...el.querySelectorAll('[data-testid="chat-ui"]')].at(-1) as HTMLElement | undefined;
const cardText = () => card()?.textContent ?? "";
const pressCard = (label: string) =>
  act(async () => [...(card()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === label)!.click());
const typeSearch = (v: string) => act(async () => void ((screen.querySelector("input") as HTMLInputElement).value = v));
const pressSearch = () => act(async () => (screen.querySelector("#search") as HTMLButtonElement).click());
/** 화면이 AI 에 올린 [조회] — 실제 화면은 PageLayout·SearchArea 가 올린다. 없으면 AI 가 대신 할 수 없는 화면(권한 작업대)이다. */
let offSearch = () => {};
const cardButtons = () => [...(card()?.querySelectorAll("button") ?? [])].map((b) => b.textContent);

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.step.mockReset();
  screen = document.createElement("div");
  screen.className = "portal-shell__tab-page";
  screen.dataset.active = "true";
  screen.innerHTML = `<div class="search-field"><span class="search-field__label">검색어</span><input value=""></div><button id="search">조회</button><button id="reg">등록</button>`;
  document.body.append(screen);
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => draw());
  const search: ScreenAction = { id: "search", label: "조회", place: "", kind: "direct", startsNew: false, disabled: false, el: () => screen.querySelector("#search"), run: () => undefined };
  offSearch = screenOpsStore.registerAction("t1", "search", { list: () => [search] });
  addGuideLinks(DOC, { ref: "a", pageId: "m:a/a", name: "가 화면" }, window.location.origin);
  setHelpGuideAvailable(true);
  await act(async () => void requestHelpGuide("a", 0));
  await until(() => cardText().includes("1 / 2단계"));
});

afterEach(() => {
  offSearch();
  act(() => root.unmount());
  setHelpGuideAvailable(false);
  document.body.innerHTML = "";
});

describe("도움말 따라 하기", () => {
  it("요청을 받으면 사용자 줄·안내와 1단계 카드를 보인다", () => {
    expect(el.textContent).toContain("새 용어 등록 — AI와 따라 하기");
    expect(el.textContent).toContain("「새 용어 등록」 — 2단계로 안내합니다.");
    expect(cardText()).toContain("[조회] 단추를 누르면 바로 확인합니다.");
  });

  it("AI 가 단추를 누를 수 없는 화면이면 카드에 [AI가 대신 하기] 가 없다 — 있으면 보인다", async () => {
    expect(cardButtons()).toEqual(["취소", "확인", "AI가 대신 하기", "건너뛰기"]);
    offSearch();
    offSearch = () => {};
    await pressSearch();
    await until(() => cardText().includes("「검색어」 칸이 비어 있습니다."));
    expect(cardButtons()).toEqual(["취소", "확인", "건너뛰기"]);
  });

  it("시나리오 단계는 「확인」 이 있어도 AI 를 부르지 않고 [확인] 으로 넘어간다", async () => {
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await until(() => el.textContent?.includes("따라 하기를 멈췄습니다.") === true);
    addGuideLinks("# 가\n\n## 시나리오 1. 새 팀\n\n할 일\n\n1. 비슷한 팀의 그룹을 열어 역할을 확인합니다.\n2. 사람을 추가합니다.\n", { ref: "s", pageId: "m:a/a", name: "가 화면" }, window.location.origin);
    await act(async () => void requestHelpGuide("s", 0));
    await until(() => cardText().includes("시나리오 1. 새 팀") && cardText().includes("1 / 2단계"));
    await pressCard("확인");
    await until(() => cardText().includes("2 / 2단계"));
    expect(h.step).not.toHaveBeenCalled();
  });

  it("다음 단계에서 누를 단추가 비활성화되어 있으면 카드에 까닭을 알린다", async () => {
    (screen.querySelector("#reg") as HTMLButtonElement).disabled = true;
    await pressCard("건너뛰기");
    await until(() => cardText().includes("2 / 2단계"));
    expect(cardText()).toContain("[등록] 단추가 지금 비활성화되어 있습니다. 권한이 없거나 먼저 선택할 것이 있습니다.");
  });

  it("빈 검색어로 [조회] 를 누르면 AI 를 부르지 않고 같은 단계에서 까닭을 보인다", async () => {
    await pressSearch();
    await until(() => cardText().includes("「검색어」 칸이 비어 있습니다."));
    expect(cardText()).toContain("1 / 2단계");
    expect(h.step).not.toHaveBeenCalled();
  });

  it("검색어를 넣고 [조회] 를 누르면 AI 가 확인하고, 「통과」 면 다음 단계로 간다", async () => {
    h.step.mockResolvedValueOnce(answer("통과. 같은 용어가 없습니다."));
    await typeSearch("출하");
    await pressSearch();
    await until(() => cardText().includes("2 / 2단계"));
    const q = h.step.mock.calls[0][0].messages.at(-1).text as string;
    expect(q).toContain("[따라 하기 확인] 「가 화면」 화면 「새 용어 등록」 1/2단계");
    expect(q).toContain("「검색어」 입력됨(출하), [조회] 누름");
    expect(el.textContent).toContain("1단계 확인해 줘");
  });

  it("AI 가 「다시」 라고 하면 같은 단계 카드를 다시 보인다", async () => {
    h.step.mockResolvedValueOnce(answer("다시: 이미 있는 용어입니다."));
    await typeSearch("작업");
    await pressSearch();
    await until(() => cardText().includes("위 AI 답을 보고 다시 해 주세요."));
    expect(cardText()).toContain("1 / 2단계");
  });

  it("[건너뛰기] 로 넘어가고 마지막 단계를 지나면 마친다", async () => {
    await pressCard("건너뛰기");
    await until(() => cardText().includes("2 / 2단계"));
    await act(async () => (screen.querySelector("#reg") as HTMLButtonElement).click());
    await until(() => el.textContent?.includes("「새 용어 등록」 따라 하기를 마쳤습니다."));
    expect(h.step).not.toHaveBeenCalled();
  });

  it("확인 창을 거치는 단추(kind confirm)는 눌러도 저절로 넘기지 않고, 처리 뒤 [확인] 을 누르게 한다", async () => {
    const reg: ScreenAction = { id: "reg", label: "등록", place: "", kind: "confirm", startsNew: false, disabled: false, el: () => screen.querySelector("#reg"), run: () => undefined };
    const off = screenOpsStore.registerAction("t1", "page", { list: () => [reg] });
    try {
      await pressCard("건너뛰기");
      await until(() => cardText().includes("2 / 2단계"));
      await act(async () => (screen.querySelector("#reg") as HTMLButtonElement).click());
      await until(() => cardText().includes("[등록] 처리를 마친 뒤 카드의 [확인]을 누르세요."));
      await wait(1200);
      expect(el.textContent).not.toContain("따라 하기를 마쳤습니다");
      await pressCard("확인");
      await until(() => el.textContent?.includes("「새 용어 등록」 따라 하기를 마쳤습니다."));
    } finally {
      off();
    }
  });

  it("[AI가 대신 하기] 뒤에도 칸이 비어 있으면 넘기지 않고, 잠긴 카드에는 지난 안내 글을 남기지 않는다", async () => {
    await pressSearch();
    await until(() => cardText().includes("「검색어」 칸이 비어 있습니다."));
    h.step.mockResolvedValueOnce(answer("검색할 표기를 알려 주세요."));
    await pressCard("AI가 대신 하기");
    await until(() => el.textContent?.includes("검색할 표기를 알려 주세요.") && cardText().includes("AI가 이 단계를") === false && cardText().includes("「검색어」 칸이 비어 있습니다.") && !card()?.querySelector("button[disabled]"));
    expect(cardText()).toContain("1 / 2단계");
    expect(h.step.mock.calls[0][0].messages.at(-1).text).toContain("[따라 하기 대신] 「가 화면」 화면 「새 용어 등록」 1/2단계만 한다.");
    // 앞 카드(잠김)는 단계 글과 「AI가 하는 중」 만 — 지난 「다시 확인해 주세요」 는 지웠다.
    const first = el.querySelectorAll('[data-testid="chat-ui"]')[0] as HTMLElement;
    expect(first.textContent).not.toContain("다시 확인해 주세요");
    expect(el.textContent).toContain("AI가 하는 중");
  });

  it("진행 막대 [그만하기] 와 Esc 로 언제든 끝낸다 — AI 가 확인하는 중에도", async () => {
    const bar = () => document.body.querySelector('[data-testid="help-guide-spotlight-bar"]');
    expect(bar()?.textContent).toContain("「새 용어 등록」 따라 하기 · 1 / 2단계");
    // AI 확인 중(답이 오지 않음)에 [그만하기]
    // 답이 오지 않다가 멈춤 신호에 끊기는 요청(실제 fetch 처럼).
    h.step.mockImplementationOnce((_req: unknown, signal: AbortSignal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))));
    await typeSearch("출하");
    await pressSearch();
    await until(() => el.textContent?.includes("AI 확인 중"));
    await act(async () => (document.body.querySelector('[data-testid="help-guide-spotlight-exit"]') as HTMLButtonElement).click());
    await until(() => el.textContent?.includes("따라 하기를 멈췄습니다."));
    expect(bar()).toBeNull();
    // 다시 시작해 Esc
    await act(async () => void requestHelpGuide("a", 0));
    await until(() => bar() !== null && !el.querySelector('[data-testid="chat-stop"]'));
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await until(() => bar() === null);
  });

  it("AI 가 값을 묻는 칸을 [취소] 하면 잠긴 단계 카드를 다시 보인다", async () => {
    const ask = {
      version: "1.0",
      createSurface: {
        surfaceId: "fill",
        dataModel: { q: "" },
        components: [
          { id: "root", component: "Column", children: ["f", "b"] },
          { id: "f", component: "TextField", label: "검색어", value: { "@path": "/q" } },
          { id: "b", component: "Button", child: "bt", action: { event: { name: "fill", context: { q: { "@path": "/q" } } } } },
          { id: "bt", component: "Text", text: "입력하기" },
        ],
      },
    };
    h.step.mockResolvedValueOnce({ text: "검색어를 알려 주세요.", toolCalls: [{ id: "u1", name: "show_ui", input: { ui: [ask] }, invalid: false }], finish: "tool", thinking: false, remainingToday: 1 });
    await pressCard("AI가 대신 하기");
    await until(() => el.textContent?.includes("AI가 값을 물었습니다."));
    const boxes = () => [...el.querySelectorAll('[data-testid="chat-ui"]')];
    const fill = boxes().at(-1) as HTMLElement;
    expect(fill.textContent).toContain("입력하기");
    await act(async () => (fill.querySelector('[data-testid="chat-ui-cancel"]') as HTMLButtonElement).click());
    await until(() => cardText().includes("1 / 2단계") && cardText().includes("건너뛰기") && !card()?.querySelector("button[disabled]"));
  });

  it("카드 [취소] 는 따라 하기를 멈춘다", async () => {
    await act(async () => (card()!.querySelector('[data-testid="chat-ui-cancel"]') as HTMLButtonElement).click());
    await until(() => el.textContent?.includes("따라 하기를 멈췄습니다."));
  });
});
