/** @vitest-environment happy-dom */
/**
 * 대화 상자(공통 Modal)가 열린 채로도 채팅창을 쓴다 — AI 가 창을 연 채 사람에게 물으면 사람이 채팅창에서 답한다.
 * 덮개가 채팅창을 덮지 않는 것(쌓임 순서)은 브라우저에서만 보인다. 여기서는 키·휠·클릭이 대화 상자에 뺏기지 않는지 본다.
 */
import { act, createElement, Fragment } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPanel, type ChatPanelProps } from "../../src/components/chat-panel";
import { Modal } from "../../src/components/modal";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

let r: Rendered | null = null;
afterEach(() => {
  r?.unmount();
  r = null;
});

const tid = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
const input = () => document.querySelector(".cm-chat textarea") as HTMLTextAreaElement;
const click = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

async function showWithModal(over: Partial<ChatPanelProps> = {}) {
  const p: ChatPanelProps = { title: "AI 도우미", items: [], width: 380, onWidthChange: vi.fn(), onSend: vi.fn(), onStop: vi.fn(), onNew: vi.fn(), onClose: vi.fn(), onUndo: vi.fn(), ...over };
  const onModalClose = vi.fn();
  r = renderWithMantine(
    createElement(
      Fragment,
      null,
      createElement(ChatPanel, p),
      createElement(Modal, { open: true, onClose: onModalClose, title: "퇴직 처리" }, createElement("input", { "data-testid": "modal-input" })),
    ),
  );
  // Mantine 초점 가둠·스크롤 잠금은 한 박자 늦게 켜진다.
  await act(async () => {
    await new Promise((res) => setTimeout(res, 50));
  });
  return { p, onModalClose };
}

describe("ChatPanel — 대화 상자가 열려 있을 때", () => {
  it("입력 칸에서 Tab 을 눌러도 초점을 대화 상자로 끌어가지 않는다", async () => {
    await showWithModal();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    act(() => input().focus());
    expect(document.activeElement).toBe(input());
    const e = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    act(() => void input().dispatchEvent(e));
    expect(e.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(input());
  });

  it("채팅 입력 칸의 Esc 는 대화 상자를 닫지 않는다 — 창 안의 Esc 는 그대로 닫는다(fix1 Z7)", async () => {
    const { onModalClose } = await showWithModal();
    const esc = (el: Element) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    esc(input());
    expect(onModalClose).not.toHaveBeenCalled();
    esc(tid("modal-input"));
    expect(onModalClose).toHaveBeenCalledTimes(1);
  });

  it("대화 목록을 휠로 굴릴 수 있다(스크롤 잠금이 막지 않는다)", async () => {
    await showWithModal({ items: [{ id: "i1", kind: "assistant", text: "사유를 알려 주세요" }] });
    const list = document.querySelector(".cm-chat__list") as HTMLElement;
    const e = new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true });
    act(() => void list.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(false);
  });

  it("글을 쳐서 [보내기]·확인 카드 단추를 누를 수 있고, 채팅창을 눌러도 대화 상자는 닫히지 않는다", async () => {
    const onYes = vi.fn();
    const onNo = vi.fn();
    const { p, onModalClose } = await showWithModal({ confirm: { text: "[퇴직 처리] 를 누를까요?", onYes, onNo } });
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input(), "사유는 퇴사");
      input().dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(tid("chat-send"));
    // 확인 카드가 떠 있는 동안 글은 「계속」·「아니요」 로만 답한다 — 다른 글은 보내지 않고 칸에 남긴다(말로 답하기, 8bb6b7849).
    expect(p.onSend).not.toHaveBeenCalled();
    expect(input().value).toBe("사유는 퇴사");
    const [no, yes] = [...tid("chat-confirm").querySelectorAll("button")];
    click(yes);
    click(no);
    expect(onYes).toHaveBeenCalledTimes(1);
    expect(onNo).toHaveBeenCalledTimes(1);
    click(tid("chat-panel"));
    expect(onModalClose).not.toHaveBeenCalled();
  });
});
