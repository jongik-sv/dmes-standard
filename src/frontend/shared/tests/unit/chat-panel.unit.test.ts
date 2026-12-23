/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPanel, clampChatPanelWidth, parseChatText, type ChatPanelProps } from "../../src/components/chat-panel";
import { renderWithMantine, rerender, type Rendered } from "./mantine-test-utils";

let r: Rendered | null = null;
afterEach(() => {
  r?.unmount();
  r = null;
});

function props(over: Partial<ChatPanelProps> = {}): ChatPanelProps {
  return { title: "AI 도우미", items: [], width: 380, onWidthChange: vi.fn(), onSend: vi.fn(), onStop: vi.fn(), onNew: vi.fn(), onClose: vi.fn(), onUndo: vi.fn(), ...over };
}
const show = (p: ChatPanelProps) => {
  const el = createElement(ChatPanel, p);
  if (r) rerender(r, el);
  else r = renderWithMantine(el);
};
const tid = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const input = () => (tid("chat-input")?.matches("textarea") ? tid("chat-input") : document.querySelector("textarea")) as HTMLTextAreaElement;
const click = (el: Element | null) => act(() => void el?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
function type(text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function key(init: KeyboardEventInit) {
  const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", ...init });
  act(() => void input().dispatchEvent(e));
  return e;
}

describe("ChatPanel 보내기", () => {
  it("Enter 로 보내고 칸을 비운다. Shift+Enter·조합 중·빈 글은 보내지 않는다", () => {
    const p = props();
    show(p);
    type("  ");
    key({});
    type("안녕");
    expect(key({ shiftKey: true }).defaultPrevented).toBe(false);
    key({ isComposing: true });
    key({ keyCode: 229 } as KeyboardEventInit);
    expect(p.onSend).not.toHaveBeenCalled();
    expect(key({}).defaultPrevented).toBe(true);
    expect(p.onSend).toHaveBeenCalledWith("안녕");
    expect(input().value).toBe("");
    expect(input().maxLength).toBe(2000);
  });

  it("진행 중에는 보내지 않고 쓴 글이 남는다. [멈춤]", () => {
    const p = props({ busyText: "코드 실행 중" });
    show(p);
    type("다음");
    key({});
    expect(p.onSend).not.toHaveBeenCalled();
    expect(input().value).toBe("다음");
    expect((tid("chat-send") as HTMLButtonElement).disabled).toBe(true);
    click(tid("chat-stop"));
    expect(p.onStop).toHaveBeenCalledTimes(1);
  });
});

describe("ChatPanel 진행 표시", () => {
  afterEach(() => vi.useRealTimers());

  it("답을 만드는 동안 대화 끝에 움직이는 줄과 지난 시간을 보이고, 끝나면 없앤다", () => {
    vi.useFakeTimers();
    show(props({ items: [{ id: "u", kind: "user", text: "조회해줘" }], busyText: "코드 실행 중" }));
    expect(tid("chat-pending")?.textContent).toBe("코드 실행 중");
    expect(document.querySelectorAll(".cm-chat__dots i")).toHaveLength(3);
    expect(document.querySelector(".cm-chat__busy .cm-chat__spinner")).not.toBeNull();
    act(() => void vi.advanceTimersByTime(5000));
    expect(tid("chat-pending")?.textContent).toBe("코드 실행 중5초");
    act(() => void vi.advanceTimersByTime(60000));
    expect(document.querySelector(".cm-chat__busy .cm-chat__elapsed")?.textContent).toBe("1분 5초");
    show(props({ items: [{ id: "u", kind: "user", text: "조회해줘" }], busyText: null }));
    expect(tid("chat-pending")).toBeNull();
  });

  it("확인 카드가 떠 있으면 움직이는 줄을 보이지 않는다", () => {
    show(props({ busyText: "확인을 기다리는 중", confirm: { text: "계속할까요?", onYes: vi.fn(), onNo: vi.fn() } }));
    expect(tid("chat-pending")).toBeNull();
  });
});

describe("ChatPanel 항목", () => {
  it("바꾼 값 카드는 5줄만 보이고 펼치고 되돌린다", () => {
    const changes = Array.from({ length: 7 }, (_, i) => ({ label: `행${i}`, before: "", after: "검토중" }));
    const p = props({ items: [{ id: "c", kind: "changes", changes }] });
    show(p);
    const card = tid("chat-changes")!;
    expect(card.textContent).toContain("칸 7개를 바꿨습니다");
    expect(card.querySelectorAll("li")).toHaveLength(5);
    expect(card.textContent).toContain("행0 (빈값) → 검토중");
    click([...card.querySelectorAll("button")].find((b) => b.textContent?.includes("2개 더")) ?? null);
    expect(card.querySelectorAll("li")).toHaveLength(7);
    click(tid("chat-undo"));
    expect(p.onUndo).toHaveBeenCalledWith("c");
    show({ ...p, items: [{ id: "c", kind: "changes", changes, undone: true, note: "6칸을 되돌렸습니다" }] });
    expect(tid("chat-undo")).toBeNull();
    expect(tid("chat-changes")!.textContent).toContain("6칸을 되돌렸습니다");
  });

  it("pressed_change_fixed: 되돌릴 수 없는 줄(누른 단추)은 「되돌릴 수 없음」 을 붙이고 칸 수·되돌리기에 들지 않는다", () => {
    const pressed = { label: "AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01", before: "", after: "", fixed: true };
    const p = props({ items: [{ id: "p", kind: "changes", changes: [pressed] }] });
    show(p);
    const card = tid("chat-changes")!;
    expect(card.textContent).toContain("AI가 [저장]을 눌렀습니다 — 사용자 확인 12:01 · 되돌릴 수 없음");
    expect(card.textContent).not.toContain("칸 1개");
    expect(card.textContent).not.toContain("(빈값)");
    expect(tid("chat-undo")).toBeNull();
    show({ ...p, items: [{ id: "c", kind: "changes", changes: [{ label: "1 메모", before: "", after: "가" }, pressed] }] });
    expect(tid("chat-changes")!.textContent).toContain("칸 1개를 바꿨습니다");
    expect(tid("chat-undo")).not.toBeNull();
  });

  it("확인 카드", () => {
    const onYes = vi.fn();
    const onNo = vi.fn();
    show(props({ busyText: "확인 기다리는 중", confirm: { text: "계속할까요?", onYes, onNo } }));
    const [no, yes] = [...tid("chat-confirm")!.querySelectorAll("button")];
    click(no);
    click(yes);
    expect([onNo.mock.calls.length, onYes.mock.calls.length]).toEqual([1, 1]);
  });

  it("확인 카드 안내 줄(note) — 있으면 글 아래 보이고, 없으면 그리지 않는다", () => {
    show(props({ busyText: "확인 기다리는 중", confirm: { text: "계속할까요?", note: "같은 작업은 다시 묻지 않습니다.", onYes: vi.fn(), onNo: vi.fn() } }));
    expect(tid("chat-confirm-note")!.textContent).toBe("같은 작업은 다시 묻지 않습니다.");
    show(props({ busyText: "확인 기다리는 중", confirm: { text: "계속할까요?", onYes: vi.fn(), onNo: vi.fn() } }));
    expect(tid("chat-confirm-note")).toBeNull();
  });

  it("확인 카드는 작은 화면(A2UI) 모양 — 「확인 필요」 표시, 첫 줄 제목, 「AI 설명」 흐린 줄, [아니요]·[계속]", () => {
    const onYes = vi.fn();
    show(props({ busyText: "확인 기다리는 중", confirm: { text: "로그 뷰어 › [다운로드]\nAI 설명: 서비스 목록을 엑셀로", note: "다시 묻지 않습니다.", onYes, onNo: vi.fn() } }));
    const card = tid("chat-confirm")!;
    expect(card.querySelector(".cm-a2ui--ask")).not.toBeNull();
    expect(card.querySelector(".cm-a2ui__tag")?.textContent).toBe("확인 필요");
    expect(card.querySelector(".cm-a2ui__title")?.textContent).toBe("로그 뷰어 › [다운로드]");
    expect([...card.querySelectorAll(".cm-a2ui__caption")].map((e) => e.textContent)).toEqual(["AI 설명: 서비스 목록을 엑셀로", "다시 묻지 않습니다."]);
    const buttons = [...card.querySelectorAll(".cm-a2ui__actions button")].map((b) => b.textContent);
    expect(buttons).toEqual(["아니요", "계속"]);
    click([...card.querySelectorAll("button")].at(-1)!);
    expect(onYes).toHaveBeenCalledTimes(1);
  });

  it("확인 카드에 작은 화면을 주면 그 내용을 카드 안에 그대로 싣는다(바뀐 값 표 등)", () => {
    const surface = {
      surfaceId: "press_card",
      dataModel: {},
      components: {
        root: { id: "root", component: "Column", children: ["head", "why"] },
        head: { id: "head", component: "Text", text: "용어 › [저장]" },
        why: { id: "why", component: "Text", text: "AI 설명: 저장", variant: "caption" },
      },
    } as const;
    const onNo = vi.fn();
    show(props({ busyText: "확인 기다리는 중", confirm: { text: "글은 안 보임", surface: surface as never, onYes: vi.fn(), onNo } }));
    const card = tid("chat-confirm")!;
    expect(card.querySelector(".cm-a2ui__title")?.textContent).toBe("용어 › [저장]");
    expect(card.textContent).not.toContain("글은 안 보임");
    click(card.querySelectorAll("button")[0]!);
    expect(onNo).toHaveBeenCalledTimes(1);
  });

  it("[다시] 는 마지막 오류에만", () => {
    const onRetry = vi.fn();
    show(props({ onRetry, items: [{ id: "1", kind: "error", text: "a" }, { id: "2", kind: "error", text: "b" }] }));
    expect(document.querySelectorAll('[data-testid="chat-retry"]')).toHaveLength(1);
    click(tid("chat-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("답의 HTML·링크·그림은 글자로 보인다", () => {
    const evil = '<img src=x onerror=alert(1)> [눌러](javascript:alert(1)) ![p](http://a/b.png) <a href="http://a">a</a> **굵게**';
    show(props({ items: [{ id: "a", kind: "assistant", text: evil }, { id: "u", kind: "user", text: "<b>x</b>" }] }));
    const list = document.querySelector(".cm-chat__list")!;
    expect(list.querySelectorAll("img, a, b, script, iframe")).toHaveLength(0);
    expect(list.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(list.querySelector("strong")?.textContent).toBe("굵게");
  });

  it("대화가 없으면 안내를 보이고 [새 대화] 를 막는다. 닫기", () => {
    const p = props({ emptyText: "무엇을 도와드릴까요?" });
    show(p);
    expect(document.querySelector(".cm-chat__empty")?.textContent).toBe("무엇을 도와드릴까요?");
    expect((tid("chat-new") as HTMLButtonElement).disabled).toBe(true);
    click(document.querySelector('[aria-label="닫기"]'));
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it("[내려받기] 는 onDownload 가 있을 때만 있고 대화가 없으면 막는다", () => {
    show(props({}));
    expect(tid("chat-download")).toBeNull();
    const onDownload = vi.fn();
    show(props({ onDownload }));
    expect((tid("chat-download") as HTMLButtonElement).disabled).toBe(true);
    show(props({ onDownload, items: [{ id: "a", kind: "user", text: "x" }] }));
    click(tid("chat-download"));
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it("손잡이를 방향 키로 옮기면 폭이 범위 안에서 바뀐다", () => {
    const p = props({ width: 630 });
    show(p);
    const grip = document.querySelector('[role="separator"]')!;
    act(() => void grip.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowLeft" })));
    expect(p.onWidthChange).toHaveBeenCalledWith(640);
    expect([clampChatPanelWidth(1), clampChatPanelWidth(NaN), clampChatPanelWidth("a"), clampChatPanelWidth(400.4)]).toEqual([320, 380, 380, 400]);
  });
});

/** happy-dom 에 없는 DataTransfer 대신 필요한 칸만 흉내 낸다. */
function fire(type: "paste" | "dragover" | "drop", data: { files?: File[]; text?: string; types?: string[] }) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const transfer = {
    files: data.files ?? [],
    types: data.types ?? [...(data.text ? ["text/plain"] : []), ...(data.files ? ["Files"] : [])],
    getData: (t: string) => (t === "text/plain" ? (data.text ?? "") : ""),
    dropEffect: "none",
  };
  Object.defineProperty(e, type === "paste" ? "clipboardData" : "dataTransfer", { value: transfer });
  act(() => void input().dispatchEvent(e));
  return e;
}
const png = (name = "image.png") => new File([new Uint8Array([1])], name, { type: "image/png" });
const DATA_URL = "data:image/png;base64,AA==";

describe("ChatPanel 그림", () => {
  const images = (over = {}) => ({ max: 3, items: [], onAdd: vi.fn(), onRemove: vi.fn(), ...over });

  it("images 가 없으면 붙여넣기·끌어 놓기를 건드리지 않는다", () => {
    show(props());
    expect(fire("paste", { files: [png()] }).defaultPrevented).toBe(false);
    expect(fire("drop", { files: [png()] }).defaultPrevented).toBe(false);
    expect(input().placeholder).not.toContain("그림");
    expect(tid("chat-images")).toBeNull();
    expect(tid("chat-thinking")).toBeNull();
  });

  it("그림만 있으면 onAdd, 글이 함께 있거나 글만 있으면 기본 붙여넣기", () => {
    const im = images();
    show(props({ images: im }));
    const a = png();
    expect(fire("paste", { files: [a] }).defaultPrevented).toBe(true);
    expect(im.onAdd).toHaveBeenCalledWith([a]);
    expect(fire("paste", { files: [png()], text: "엑셀 글" }).defaultPrevented).toBe(false);
    expect(fire("paste", { text: "글" }).defaultPrevented).toBe(false);
    expect(fire("paste", { files: [new File(["x"], "a.txt", { type: "text/plain" })] }).defaultPrevented).toBe(false);
    expect(im.onAdd).toHaveBeenCalledTimes(1);
  });

  it("파일을 끌어 놓으면 모두 넘긴다. 글 끌기는 그대로", () => {
    const im = images();
    show(props({ images: im }));
    const files = [png(), new File(["x"], "a.pdf", { type: "application/pdf" })];
    expect(fire("dragover", { files }).defaultPrevented).toBe(true);
    expect(document.querySelector(".cm-chat__composer")!.getAttribute("data-dropping")).toBe("true");
    expect(fire("drop", { files }).defaultPrevented).toBe(true);
    expect(document.querySelector(".cm-chat__composer")!.hasAttribute("data-dropping")).toBe(false);
    expect(im.onAdd).toHaveBeenCalledWith(files);
    expect(fire("drop", { text: "글" }).defaultPrevented).toBe(false);
    expect(im.onAdd).toHaveBeenCalledTimes(1);
  });

  it("진행 중에는 받지 않는다 — 끌어 놓은 파일은 브라우저가 열지 못하게만 한다", () => {
    const im = images({ items: [{ id: "1", url: DATA_URL, name: "가.png" }] });
    const onChange = vi.fn();
    show(props({ images: im, thinking: { value: false, onChange }, busyText: "답을 기다리는 중" }));
    expect(fire("paste", { files: [png()] }).defaultPrevented).toBe(false);
    expect(fire("drop", { files: [png()] }).defaultPrevented).toBe(true);
    expect(im.onAdd).not.toHaveBeenCalled();
    expect((document.querySelector('[aria-label="가.png 빼기"]') as HTMLButtonElement).disabled).toBe(true);
    expect((tid("chat-thinking") as HTMLButtonElement).disabled).toBe(true);
  });

  it("작은 그림·빼기·오류를 보이고, 글이 없으면 보내지 않는다", () => {
    const im = images({ items: [{ id: "1", url: DATA_URL, name: "가.png" }], error: "그림은 3장까지 붙일 수 있습니다" });
    const p = props({ images: im });
    show(p);
    expect(tid("chat-images")!.querySelector("img")!.getAttribute("src")).toBe(DATA_URL);
    expect(tid("chat-image-error")!.textContent).toBe("그림은 3장까지 붙일 수 있습니다");
    click(document.querySelector('[aria-label="가.png 빼기"]'));
    expect(im.onRemove).toHaveBeenCalledWith("1");
    expect((tid("chat-send") as HTMLButtonElement).disabled).toBe(true);
    key({});
    expect(p.onSend).not.toHaveBeenCalled();
    type("이 오류는?");
    key({});
    expect(p.onSend).toHaveBeenCalledWith("이 오류는?");
  });

  it("질문 안 그림은 data·blob 만 그린다", () => {
    const list = [
      { id: "1", url: DATA_URL, name: "a" },
      { id: "2", url: "blob:http://x/1", name: "b" },
      { id: "3", url: "http://a/b.png", name: "c" },
    ];
    show(props({ items: [{ id: "u", kind: "user", text: "질문", images: list }] }));
    const imgs = [...document.querySelectorAll(".cm-chat__user img")].map((i) => i.getAttribute("alt"));
    expect(imgs).toEqual(["a", "b"]);
    expect(document.querySelector(".cm-chat__user button")).toBeNull();
  });
});

describe("ChatPanel 생각·추천 질문·근거", () => {
  it("생각 단추", () => {
    const onChange = vi.fn();
    show(props({ thinking: { value: false, onChange } }));
    const b = tid("chat-thinking")!;
    expect([b.textContent, b.getAttribute("aria-pressed"), b.title]).toEqual(["생각", "false", "답하기 전에 더 생각합니다. 답이 늦어집니다"]);
    click(b);
    expect(onChange).toHaveBeenCalledWith(true);
    show(props({ thinking: { value: true, onChange } }));
    expect(tid("chat-thinking")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("화면 할 일 단추 — 없으면 그리지 않고, 누르면 onClick, 진행 중이거나 disabled 면 막힌다", () => {
    show(props());
    expect(tid("chat-screen-tasks")).toBeNull();
    const onClick = vi.fn();
    show(props({ screenTasks: { label: "이 화면 할 일", title: "지금 화면에서 할 수 있는 일을 고릅니다", onClick } }));
    const b = tid("chat-screen-tasks") as HTMLButtonElement;
    expect([b.textContent, b.title, b.disabled]).toEqual(["이 화면 할 일", "지금 화면에서 할 수 있는 일을 고릅니다", false]);
    click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    show(props({ screenTasks: { label: "이 화면 할 일", onClick }, busyText: "답을 기다리는 중" }));
    expect((tid("chat-screen-tasks") as HTMLButtonElement).disabled).toBe(true);
    show(props({ screenTasks: { label: "이 화면 할 일", disabled: true, onClick } }));
    expect((tid("chat-screen-tasks") as HTMLButtonElement).disabled).toBe(true);
    click(tid("chat-screen-tasks"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("자동 처리 단추 — 없으면 그리지 않고, 켜면 눌림 표시·경고 모양, 진행 중에도 바꿀 수 있다", () => {
    show(props());
    expect(tid("chat-auto-run")).toBeNull();
    const onChange = vi.fn();
    show(props({ autoRun: { value: false, onChange }, busyText: "확인을 기다리는 중" }));
    const b = tid("chat-auto-run") as HTMLButtonElement;
    expect([b.textContent, b.getAttribute("aria-pressed"), b.disabled]).toEqual(["자동", "false", false]);
    expect(b.title).toContain("확인 카드 없이");
    click(b);
    expect(onChange).toHaveBeenCalledWith(true);
    show(props({ autoRun: { value: true, onChange } }));
    const on = tid("chat-auto-run")!;
    expect([on.getAttribute("aria-pressed"), on.classList.contains("cm-chat__toggle--warn")]).toEqual(["true", true]);
  });

  it("추천 질문은 마지막 답에만 3개까지, 누르면 바로 넘긴다", () => {
    const onSuggest = vi.fn();
    const items = [
      { id: "1", kind: "assistant" as const, text: "가", suggestions: ["옛 질문"] },
      { id: "2", kind: "user" as const, text: "나" },
      { id: "3", kind: "assistant" as const, text: "다", suggestions: ["하나", "둘", "셋", "넷"] },
      { id: "4", kind: "code" as const, text: "x" },
    ];
    const p = props({ items, onSuggest });
    show(p);
    const chips = [...document.querySelectorAll(".cm-chat__chip")];
    expect(chips.map((c) => c.textContent)).toEqual(["하나", "둘", "셋"]);
    click(chips[1]);
    expect(onSuggest).toHaveBeenCalledWith("둘");
    expect(p.onSend).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input());
    show({ ...p, busyText: "답을 기다리는 중" });
    expect(tid("chat-suggestions")).toBeNull();
    show({ ...p, items: [...items, { id: "5", kind: "user", text: "새 질문" }, { id: "6", kind: "error", text: "오류" }] });
    expect(tid("chat-suggestions")).toBeNull();
    show({ ...p, onSuggest: undefined });
    expect(tid("chat-suggestions")).toBeNull();
  });

  it("근거 단추는 onLink 가 있을 때 답마다 보인다", () => {
    const onLink = vi.fn();
    const links = [{ id: "ruleEdit#a", label: "룰 화면 · 저장" }];
    const items = [
      { id: "1", kind: "assistant" as const, text: "가", links },
      { id: "2", kind: "assistant" as const, text: "나", links: [] },
    ];
    const p = props({ items, onLink });
    show(p);
    expect(document.querySelectorAll('[data-testid="chat-links"]')).toHaveLength(1);
    click(document.querySelector(".cm-chat__link"));
    expect(onLink).toHaveBeenCalledWith("1", "ruleEdit#a");
    show({ ...p, onLink: undefined });
    expect(tid("chat-links")).toBeNull();
  });
});

describe("ChatPanel 음성 입력", () => {
  /** 가짜 음성 인식 — 마지막에 만든 것으로 결과·끝을 낸다. */
  class FakeRecognition {
    static last: FakeRecognition | null = null;
    lang = "";
    interimResults = false;
    continuous = true;
    maxAlternatives = 0;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    onstart: (() => void) | null = null;
    start = vi.fn();
    stop = vi.fn();
    abort = vi.fn();
    constructor() {
      FakeRecognition.last = this;
    }
    say(text: string, isFinal: boolean) {
      act(() => this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal })] }));
    }
  }
  const rec = () => FakeRecognition.last!;
  const mic = () => tid("chat-voice");
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    FakeRecognition.last = null;
  });
  const support = () => Object.assign(window, { webkitSpeechRecognition: FakeRecognition });

  it("voiceAutoSendMs — 쉬는 동안 이어 듣고, 말이 멈춘 뒤 3초 조용하면 끝내고 보낸다", () => {
    vi.useFakeTimers();
    try {
      support();
      const p = props({ voiceAutoSendMs: 3000 });
      show(p);
      click(mic());
      expect(rec().continuous).toBe(true);
      expect(tid("chat-composer-note")?.textContent).toBe("듣는 중 · 3초 쉬면 보냅니다");
      rec().say("정보기술팀", false);
      act(() => void vi.advanceTimersByTime(2000));
      rec().say("정보기술팀 사용자 조회해줘", false);
      act(() => void vi.advanceTimersByTime(2999));
      expect(rec().stop).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(1));
      expect(rec().stop).toHaveBeenCalledTimes(1);
      act(() => rec().onend?.());
      expect(p.onSend).toHaveBeenCalledWith("정보기술팀 사용자 조회해줘");
      expect(input().value).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("voiceAutoSendMs — 조용한 시간 전에 브라우저가 스스로 끝내면 다시 켜서 이어 듣고, 시간이 차면 앞뒤 말을 함께 보낸다", () => {
    vi.useFakeTimers();
    try {
      support();
      const p = props({ voiceAutoSendMs: 5000 });
      show(p);
      click(mic());
      const first = rec();
      first.say("정보기술팀", true);
      act(() => void vi.advanceTimersByTime(2000));
      act(() => first.onerror?.({ error: "no-speech" }));
      act(() => first.onend?.());
      expect(rec()).not.toBe(first);
      expect(rec().start).toHaveBeenCalledTimes(1);
      expect(tid("chat-voice-error")).toBeNull();
      expect(tid("chat-composer-note")?.textContent).toBe("듣는 중 · 5초 쉬면 보냅니다");
      rec().say("사용자 조회해줘", true);
      expect(input().value).toBe("정보기술팀 사용자 조회해줘");
      act(() => void vi.advanceTimersByTime(3000));
      act(() => rec().onend?.()); // 말 없이 또 끝나도 남은 2초만 더 센다
      act(() => void vi.advanceTimersByTime(1999));
      expect(rec().stop).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(1));
      expect(rec().stop).toHaveBeenCalledTimes(1);
      act(() => rec().onend?.());
      expect(p.onSend).toHaveBeenCalledTimes(1);
      expect(p.onSend).toHaveBeenCalledWith("정보기술팀 사용자 조회해줘");
    } finally {
      vi.useRealTimers();
    }
  });

  it("voiceAutoSendMs — 켜자마자 계속 끝나면 다시 켜기를 그만두고 들은 글을 보낸다", () => {
    support();
    const p = props({ voiceAutoSendMs: 5000 });
    show(p);
    click(mic());
    rec().say("조회해줘", true);
    for (let i = 0; i < 6; i++) act(() => rec().onend?.());
    expect(p.onSend).toHaveBeenCalledTimes(1);
    expect(p.onSend).toHaveBeenCalledWith("조회해줘");
    expect(mic()?.getAttribute("aria-pressed")).toBe("false");
  });

  it("voiceAutoSendMs — 사람이 마이크로 멈추거나 입력 칸에 쓰면 보내지 않는다", () => {
    vi.useFakeTimers();
    try {
      support();
      const p = props({ voiceAutoSendMs: 3000 });
      show(p);
      click(mic());
      rec().say("조회해줘", false);
      click(mic());
      act(() => rec().onend?.());
      expect(p.onSend).not.toHaveBeenCalled();
      expect(input().value).toBe("조회해줘");
      click(mic());
      rec().say("다음", false);
      type("내가 쓴 글");
      act(() => void vi.advanceTimersByTime(5000));
      act(() => rec().onend?.());
      expect(p.onSend).not.toHaveBeenCalled();
      expect(input().value).toBe("내가 쓴 글");
    } finally {
      vi.useRealTimers();
    }
  });

  it("voiceToggleSignal — 값이 바뀌면 마이크를 켜고, 다시 바뀌면 끈다. 0 이면 아무 일도 없다", () => {
    support();
    const p = props({ voiceToggleSignal: 0, voiceShortcutLabel: "Ctrl+Shift+Space" });
    show(p);
    expect(FakeRecognition.last).toBeNull();
    expect(mic()?.getAttribute("title")).toBe("음성으로 입력 (Ctrl+Shift+Space)");
    show({ ...p, voiceToggleSignal: 1 });
    expect(rec().start).toHaveBeenCalledTimes(1);
    show({ ...p, voiceToggleSignal: 2 });
    expect(rec().stop).toHaveBeenCalledTimes(1);
  });

  it("음성 인식이 없거나 voiceInput={false} 면 단추가 없다", () => {
    show(props());
    expect(mic()).toBeNull();
    r?.unmount();
    r = null;
    support();
    show(props({ voiceInput: false }));
    expect(mic()).toBeNull();
  });

  it("말하는 중 글은 쓴 글 뒤에 붙고, 확정 글은 남고, 보내지 않는다", () => {
    support();
    const p = props();
    show(p);
    type("안녕");
    click(mic());
    expect(rec().start).toHaveBeenCalledTimes(1);
    expect(rec().lang).toBe("ko-KR");
    rec().say("재고", false);
    expect(input().value).toBe("안녕 재고");
    rec().say("재고 조회", false);
    expect(input().value).toBe("안녕 재고 조회");
    rec().say("재고 조회해 줘", true);
    act(() => rec().onend?.());
    expect(input().value).toBe("안녕 재고 조회해 줘");
    expect(p.onSend).not.toHaveBeenCalled();
    // 확정 뒤 사람이 Enter 로 보낸다.
    key({});
    expect(p.onSend).toHaveBeenCalledWith("안녕 재고 조회해 줘");
  });

  it("말하는 중 보내면 늦게 온 글로 입력 칸을 다시 채우지 않는다", () => {
    support();
    const p = props();
    show(p);
    click(mic());
    rec().say("조회", false);
    key({});
    expect(p.onSend).toHaveBeenCalledWith("조회");
    expect(rec().stop).toHaveBeenCalledTimes(1);
    rec().say("조회해 줘", true);
    expect(input().value).toBe("");
  });

  it("듣는 중에 사람이 글을 치면 듣기를 멈추고 친 글을 남긴다", () => {
    support();
    show(props());
    type("안녕");
    click(mic());
    rec().say("재고", false);
    expect(input().value).toBe("안녕 재고");
    type("안녕 재고 목록");
    expect(rec().stop).toHaveBeenCalledTimes(1);
    rec().say("재고 조회해 줘", true);
    act(() => rec().onend?.());
    expect(input().value).toBe("안녕 재고 목록");
  });

  it("듣는 중에 한글 조합을 시작하거나 키를 누르면 듣기를 멈춘다", () => {
    support();
    show(props());
    click(mic());
    act(() => void input().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
    expect(rec().stop).toHaveBeenCalledTimes(1);
    act(() => rec().onend?.());
    click(mic());
    const second = rec();
    act(() => void input().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ㄱ", keyCode: 229 })));
    expect(second.stop).toHaveBeenCalledTimes(1);
  });

  it("빈 칸에서 말하면 앞에 빈칸이 붙지 않고, 최대 글자 수에서 자른다", () => {
    support();
    show(props({ maxLength: 5 }));
    click(mic());
    rec().say("가나다라마바사", true);
    expect(input().value).toBe("가나다라마");
  });

  it("오류는 입력 칸 위 한 줄로 보이고 다시 들으면 지운다", () => {
    support();
    show(props());
    click(mic());
    act(() => rec().onerror?.({ error: "not-allowed" }));
    act(() => rec().onend?.());
    expect(tid("chat-voice-error")?.textContent).toBe("마이크 권한이 없습니다. 브라우저 주소창의 마이크 권한을 허용하세요");
    click(mic());
    expect(tid("chat-voice-error")).toBeNull();
  });
});

describe("parseChatText", () => {
  it("문단·목록·표·코드를 나눈다", () => {
    const b = parseChatText("요약 **12건**\n둘째 줄\n\n- 가\n- `나`\n1. 하나\n\n| 이름 | 값 |\n|---|---:|\n| a | 1 |\n\n```js\nx<1\n```\n끝");
    expect(b.map((x) => x.kind)).toEqual(["p", "ul", "ol", "table", "pre", "p"]);
    expect(b[0]).toMatchObject({ lines: [[{ text: "요약 " }, { kind: "bold", text: "12건" }], [{ text: "둘째 줄" }]] });
    expect(b[3]).toMatchObject({ head: [[{ text: "이름" }], [{ text: "값" }]], rows: [[[{ text: "a" }], [{ text: "1" }]]] });
    expect(b[4]).toEqual({ kind: "pre", text: "x<1" });
  });

  it("닫지 않은 코드·표 모양만 있는 줄·빈 글에서 멈추지 않는다", () => {
    expect(parseChatText("```\na")).toEqual([{ kind: "pre", text: "a" }]);
    expect(parseChatText("| a | b |").map((x) => x.kind)).toEqual(["p"]);
    expect(parseChatText("")).toEqual([]);
    expect(parseChatText("-\n*\n|---|\n#").length).toBeGreaterThan(0);
  });
});

describe("만족도(설계 2026-12-08-ai-feedback)", () => {
  const answer = (feedback?: NonNullable<ChatPanelProps["items"][number]["feedback"]>) => ({ id: "a1", kind: "assistant" as const, text: "조회했습니다", ...(feedback ? { feedback } : {}) });
  const scoreBtn = (n: number) => tid("chat-feedback")?.querySelectorAll<HTMLButtonElement>(".cm-chat__score")[n - 1] ?? null;
  const commentInput = () => tid("chat-feedback")?.querySelector("input") as HTMLInputElement | null;
  function typeComment(text: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(commentInput(), text);
      commentInput()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("onFeedback 이나 item.feedback 이 없으면 그리지 않는다", () => {
    show(props({ items: [answer({})] }));
    expect(tid("chat-feedback-open")).toBeNull();
    r?.unmount();
    r = null;
    show(props({ items: [answer()], onFeedback: vi.fn() }));
    expect(tid("chat-feedback-open")).toBeNull();
  });

  it("「의견」 을 누르면 1~5 줄이 펼쳐지고, 4~5 점은 바로 보낸다", () => {
    const p = props({ items: [answer({})], onFeedback: vi.fn() });
    show(p);
    expect(tid("chat-feedback")).toBeNull();
    click(tid("chat-feedback-open"));
    expect(tid("chat-feedback")?.textContent).toContain("이 답 어땠나요?");
    click(scoreBtn(5));
    expect(p.onFeedback).toHaveBeenCalledWith("a1", { score: 5 });
    expect(commentInput()).toBeNull();
  });

  it("asked 면 처음부터 펼쳐져 있고, 1~3 점은 아쉬운 점을 받아(비워도 됨) [보내기] 로 보낸다", () => {
    const p = props({ items: [answer({ asked: true })], onFeedback: vi.fn() });
    show(p);
    click(scoreBtn(2));
    expect(p.onFeedback).not.toHaveBeenCalled();
    expect(commentInput()?.maxLength).toBe(500);
    click(tid("chat-feedback-send"));
    expect(p.onFeedback).toHaveBeenLastCalledWith("a1", { score: 2, comment: "" });
    typeComment("엉뚱한 화면");
    click(tid("chat-feedback-send"));
    expect(p.onFeedback).toHaveBeenLastCalledWith("a1", { score: 2, comment: "엉뚱한 화면" });
  });

  it("닫으면 null 로 알리고 「의견」 으로 접힌다", () => {
    const p = props({ items: [answer({ asked: true })], onFeedback: vi.fn() });
    show(p);
    click(tid("chat-feedback")!.querySelector(".cm-chat__feedback-close"));
    expect(p.onFeedback).toHaveBeenCalledWith("a1", null);
    expect(tid("chat-feedback")).toBeNull();
    expect(tid("chat-feedback-open")).not.toBeNull();
  });

  it("보내는 중엔 막고, 보낸 뒤엔 「의견 보냄 · 고맙습니다」(1~3 점은 대화 저장 안내), 실패면 다시 고를 수 있다", () => {
    const onFeedback = vi.fn();
    show(props({ items: [answer({ asked: true, status: "sending" })], onFeedback }));
    expect(scoreBtn(1)?.disabled).toBe(true);
    show(props({ items: [answer({ asked: true, status: "failed", error: "서버 오류" })], onFeedback }));
    expect(tid("chat-feedback")?.textContent).toContain("서버 오류");
    expect(scoreBtn(4)?.disabled).toBe(false);
    click(scoreBtn(4));
    expect(onFeedback).toHaveBeenCalledWith("a1", { score: 4 });
    show(props({ items: [answer({ status: "sent", conversationSaved: true })], onFeedback }));
    expect(tid("chat-feedback-sent")?.textContent).toBe("의견 보냄 · 고맙습니다. 대화를 저장했습니다.");
    expect(tid("chat-feedback-open")).toBeNull();
    show(props({ items: [answer({ status: "sent" })], onFeedback }));
    expect(tid("chat-feedback-sent")?.textContent).toBe("의견 보냄 · 고맙습니다.");
  });
});

describe("ChatPanel 작은 화면 [취소]", () => {
  const form = {
    surfaceId: "reg",
    dataModel: { id: "" },
    components: {
      root: { id: "root", component: "Column", children: ["title", "field", "go"] },
      title: { id: "title", component: "Text", text: "사용자 등록" },
      field: { id: "field", component: "TextField", label: "사용자 ID", value: { "@path": "/id" } },
      go: { id: "go", component: "Button", child: "goText", variant: "primary", action: { name: "submit" } },
      goText: { id: "goText", component: "Text", text: "등록 진행" },
    },
  } as const;
  const item = (over: Record<string, unknown> = {}) => ({ id: "a1", kind: "assistant", text: "등록할 값을 넣으세요", ui: form, ...over }) as never;

  it("열린 화면의 단추 줄에 [취소] 가 있고, 누르면 AI 에 보내지 않고 onUiCancel 만 부른다", () => {
    const onUiCancel = vi.fn();
    const onSend = vi.fn();
    show(props({ items: [item()], onUiAction: vi.fn(), onUiCancel, onSend }));
    const cancel = tid("chat-ui-cancel");
    expect(cancel?.textContent).toBe("취소");
    expect(cancel?.parentElement?.textContent).toContain("등록 진행");
    click(cancel);
    expect(onUiCancel).toHaveBeenCalledWith("a1");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("입력 칸 「취소」 도 화면을 그만둔다. 다른 글은 AI 로 간다", () => {
    const onUiCancel = vi.fn();
    const onSend = vi.fn();
    show(props({ items: [item()], onUiAction: vi.fn(), onUiCancel, onSend }));
    type("취소");
    key({});
    expect(onUiCancel).toHaveBeenCalledWith("a1");
    expect(onSend).not.toHaveBeenCalled();
    onUiCancel.mockClear();
    type("아니요");
    key({});
    expect(onUiCancel).not.toHaveBeenCalled();
    type("이돈석 사번 알려줘");
    key({});
    expect(onSend).toHaveBeenCalledWith("이돈석 사번 알려줘");
  });

  it("잠긴 화면·onUiCancel 이 없으면 [취소] 를 그리지 않는다", () => {
    show(props({ items: [item({ uiLocked: true, uiNote: "취소함" })], onUiAction: vi.fn(), onUiCancel: vi.fn() }));
    expect(tid("chat-ui-cancel")).toBeNull();
    show(props({ items: [item()], onUiAction: vi.fn() }));
    expect(tid("chat-ui-cancel")).toBeNull();
  });
});
