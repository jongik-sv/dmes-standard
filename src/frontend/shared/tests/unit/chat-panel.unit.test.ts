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

  it("확인 카드", () => {
    const onYes = vi.fn();
    const onNo = vi.fn();
    show(props({ busyText: "확인 기다리는 중", confirm: { text: "계속할까요?", onYes, onNo } }));
    const [no, yes] = [...tid("chat-confirm")!.querySelectorAll("button")];
    click(no);
    click(yes);
    expect([onNo.mock.calls.length, onYes.mock.calls.length]).toEqual([1, 1]);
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

  it("손잡이를 방향 키로 옮기면 폭이 범위 안에서 바뀐다", () => {
    const p = props({ width: 630 });
    show(p);
    const grip = document.querySelector('[role="separator"]')!;
    act(() => void grip.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowLeft" })));
    expect(p.onWidthChange).toHaveBeenCalledWith(640);
    expect([clampChatPanelWidth(1), clampChatPanelWidth(NaN), clampChatPanelWidth("a"), clampChatPanelWidth(400.4)]).toEqual([320, 380, 380, 400]);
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
