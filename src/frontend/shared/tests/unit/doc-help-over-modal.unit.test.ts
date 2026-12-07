/** @vitest-environment happy-dom */
/**
 * 화면의 대화 상자(공통 Modal)가 열린 채로도 도움말 창(DocHelpModal)을 쓴다 — 도움말을 보면서 등록 팝업을 채운다(2026-12-07).
 * 쌓임 순서(도움말 창이 Modal 위)는 브라우저에서만 보인다. 여기서는 Esc·휠·클릭이 Modal 에 뺏기지 않는지 본다.
 */
import { act, createElement, Fragment } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DocHelpModal } from "../../src/components/doc-help-modal";
import { Modal } from "../../src/components/modal";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

let r: Rendered | null = null;
afterEach(() => {
  r?.unmount();
  r = null;
});

const tid = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
const DOCS = [
  { key: "a", tab: "사용 방법", title: "사용 방법", ariaLabel: "사용 방법", markdown: "# 사용 방법\n\n## 등록\n\n본문", testId: "help-a" },
  { key: "b", tab: "규칙", title: "규칙", ariaLabel: "규칙", markdown: "# 규칙\n\n## 규칙 1\n\n본문", testId: "help-b" },
];

async function showWithModal() {
  const onModalClose = vi.fn();
  const onHelpClose = vi.fn();
  r = renderWithMantine(
    createElement(
      Fragment,
      null,
      createElement(DocHelpModal, { open: true, onClose: onHelpClose, docs: DOCS, testIdPrefix: "h" }),
      createElement(Modal, { open: true, onClose: onModalClose, title: "등록" }, createElement("input", { "data-testid": "modal-input" })),
    ),
  );
  // Mantine 초점 가둠·스크롤 잠금은 한 박자 늦게 켜진다.
  await act(async () => {
    await new Promise((res) => setTimeout(res, 50));
  });
  return { onModalClose, onHelpClose };
}

describe("DocHelpModal — 화면 대화 상자가 열려 있을 때", () => {
  it("도움말 창의 Esc 는 도움말만 닫고 대화 상자는 닫지 않는다 — 대화 상자 안의 Esc 는 대화 상자를 닫는다", async () => {
    const { onModalClose, onHelpClose } = await showWithModal();
    const esc = (el: Element) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    esc(tid("h-tab-a"));
    expect(onHelpClose).toHaveBeenCalledTimes(1);
    expect(onModalClose).not.toHaveBeenCalled();
    esc(tid("modal-input"));
    expect(onModalClose).toHaveBeenCalledTimes(1);
  });

  it("도움말 본문을 휠로 굴릴 수 있다(스크롤 잠금이 막지 않는다)", async () => {
    await showWithModal();
    const e = new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true });
    act(() => void tid("h-body").dispatchEvent(e));
    expect(e.defaultPrevented).toBe(false);
  });

  it("도움말 탭을 눌러 바꿔도 대화 상자는 닫히지 않는다", async () => {
    const { onModalClose } = await showWithModal();
    act(() => tid("h-tab-b").click());
    expect(tid("h-tab-b").getAttribute("aria-pressed")).toBe("true");
    expect(onModalClose).not.toHaveBeenCalled();
  });
});
