/** @vitest-environment happy-dom */
/**
 * useConfirm — 확인 창을 띄우고 사람의 답을 Promise<boolean> 으로 돌려준다(화면 리팩토링 2026-12 R4).
 * `window.confirm` 대신 쓴다. 공통 확인 창이라 모습이 같고, AI 도우미가 채팅에서 확인받은 누름이면 창 없이 true 다.
 */
import { act, createElement } from "react";
import { describe, expect, it } from "vitest";
import { MessageProvider, useConfirm } from "../../src/components/message-provider";
import { screenMessages } from "../../src/screen-ops/message-bus";
import { renderWithMantine } from "./mantine-test-utils";

function setup() {
  let confirm: ReturnType<typeof useConfirm> | null = null;
  function Consumer() {
    confirm = useConfirm();
    return null;
  }
  const r = renderWithMantine(createElement(MessageProvider, null, createElement(Consumer)));
  return { ...r, ask: (...a: Parameters<ReturnType<typeof useConfirm>>) => confirm!(...a) };
}

/** Mantine 창이 열리고 닫히는 전환을 기다린다. */
async function settle(ms = 50) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

function buttonByText(text: string): HTMLButtonElement {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error(`단추 없음: ${text}`);
  return b as HTMLButtonElement;
}

describe("useConfirm", () => {
  it("[확인] 을 누르면 true", async () => {
    const { ask, unmount } = setup();
    let p!: Promise<boolean>;
    act(() => {
      p = ask("저장하시겠습니까?");
    });
    await settle();
    expect(document.body.textContent).toContain("저장하시겠습니까?");
    act(() => buttonByText("확인").click());
    await expect(p).resolves.toBe(true);
    unmount();
  });

  it("[취소] 를 누르면 false, 제목을 줄 수 있다", async () => {
    const { ask, unmount } = setup();
    let p!: Promise<boolean>;
    act(() => {
      p = ask("버리고 계속할까요?", { title: "변경 버리기" });
    });
    await settle();
    expect(document.body.textContent).toContain("변경 버리기");
    act(() => buttonByText("취소").click());
    await expect(p).resolves.toBe(false);
    unmount();
  });

  it("앞 창에 답하기 전에 새 확인을 띄우면 앞 것은 false 로 끝난다(매달린 Promise 없음)", async () => {
    const { ask, unmount } = setup();
    let p1!: Promise<boolean>;
    let p2!: Promise<boolean>;
    act(() => {
      p1 = ask("첫 질문");
    });
    act(() => {
      p2 = ask("두 번째 질문");
    });
    await settle();
    await expect(p1).resolves.toBe(false);
    act(() => buttonByText("확인").click());
    await expect(p2).resolves.toBe(true);
    unmount();
  });

  it("AI 가 채팅에서 확인받고 누르는 중이면 창 없이 true", async () => {
    const { ask, unmount } = setup();
    const listener = screenMessages.listen({ confirm: true, until: Date.now() + 5000, stillValid: () => true });
    let p!: Promise<boolean>;
    act(() => {
      p = ask("저장하시겠습니까?");
    });
    await settle();
    await expect(p).resolves.toBe(true);
    listener.stop();
    unmount();
  });
});
