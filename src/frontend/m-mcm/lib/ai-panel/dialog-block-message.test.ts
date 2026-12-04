/** @vitest-environment happy-dom */

// 화면 창 위에 알림 창(showMessage)이 뜨면 — 실제 blockedReason 으로 맨 위 창을 알림으로 보고,
// 알림 [확인] 은 탭 밖이라 도우미가 못 누르므로 단추 목록을 비우고 사용자에게 창을 닫아 달라고 안내한다(13f-C 수정 2회차 1).
import { act, createElement as h, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Button } from "@dk-oasis/shared/form";
import { MessageProvider, useMessage } from "@dk-oasis/shared/message-provider";
import { Modal } from "@dk-oasis/shared/modal";
import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { blockedReason } from "./dialog-block";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mcm:csa/x", serviceId: "", tabId: "t1" };
let container: HTMLDivElement;
let root: Root;
let style: HTMLStyleElement;
const realRects = HTMLElement.prototype.getClientRects;

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

async function render(node: ReactNode) {
  await act(async () => {
    root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: TAB }, node)));
  });
  await settle();
}

beforeEach(() => {
  // happy-dom 은 배치를 계산하지 않는다 — 붙은 요소는 보이는 것으로 본다. 알림 창은 modal.css 처럼 늘 위.
  HTMLElement.prototype.getClientRects = function () {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList;
  };
  style = document.createElement("style");
  style.textContent = ".cm-message-modal-overlay { position: fixed; z-index: 10000; }";
  document.head.appendChild(style);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  style.remove();
  HTMLElement.prototype.getClientRects = realRects;
});

let show: ReturnType<typeof useMessage>["showMessage"] = () => {};
function Grab() {
  show = useMessage().showMessage;
  return null;
}

function Page() {
  const [open, setOpen] = useState(true);
  return h(
    "div",
    null,
    h(Button, { onClick: () => setOpen(true) }, "필드 관리"),
    h(Modal, { open, title: "메뉴 필드 관리", onClose: () => setOpen(false) } as never, h(Button, { onClick: () => {} }, "저장")),
  );
}

it("알림 창이 먼저 붙고 화면 창이 나중에 열려도 — 막힘 글은 「알림」 을 가리키고 단추 목록은 비며 창을 닫아 달라고 안내한다", async () => {
  // 포털 뿌리처럼 MessageProvider 가 먼저 붙고, 탭 화면이 나중에 붙는다.
  await render(h(MessageProvider, null, null));
  await render(h(MessageProvider, null, h(Grab), h(Page)));
  await settle(400);
  const s = createScreenSession(() => screenOpsStore.get("t1"), { blocked: blockedReason });
  expect(s.buttons().map((b) => b.label)).toEqual(["저장"]);
  await act(async () => show({ title: "알림", message: "저장 완료", alertType: "info" } as never));
  await settle(400);

  expect(blockedReason(1)).toContain("「알림」");
  expect(s.buttons()).toEqual([]);
  const d = s.describe();
  expect(d?.buttons).toEqual([]);
  expect(d?.newButtons).toEqual([]);
  expect(d?.blockedBy).toContain("「알림」");
  expect(d?.blockedBy).toContain("사용자에게 「알림」 창을 닫아 달라고 안내하세요");
  expect(() => s.findButton("저장")).toThrow("사용자에게 「알림」 창을 닫아 달라고 안내하세요");
}, 20_000);
