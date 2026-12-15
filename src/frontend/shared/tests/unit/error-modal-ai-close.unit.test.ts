/** @vitest-environment happy-dom */
/**
 * 오류 창(ErrorModal)의 [확인] 은 AI 단추 목록에 「바로」 로 오른다 — AI 가 값을 넣다 오류 창이 뜨면 닫고 다음 일을 한다(#22).
 * 창이 열린 동안 목록에는 그 창의 단추만 보인다(사람도 뒤 화면을 못 누른다).
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Button } from "../../src/components/form/Button";
import { ErrorModal } from "../../src/layout/ErrorModal";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mdm:dmd/dataItemMng", serviceId: "", tabId: "t1" };
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

it("오류 창 [확인] 이 바로 누르는 단추로 오르고, 누르면 창이 닫혀 뒤 화면 단추가 다시 보인다", async () => {
  // happy-dom 은 배치를 계산하지 않아 붙은 창 수로 본다(호스트는 보이는 창 수).
  const blocked = (dialogs: number) => (document.querySelectorAll('[aria-modal="true"]').length > dialogs ? "대화 상자가 열려 있습니다" : null);
  const s = () => createScreenSession(() => screenOpsStore.get("t1"), { blocked });
  function Screen() {
    const [err, setErr] = useState<string | null>("입력값이 올바르지 않습니다: 없는 마스터 데이터입니다: X");
    return createElement("div", null, createElement(Button, { onClick: () => {} }, "항목 추가"), createElement(ErrorModal, { message: err, onClose: () => setErr(null) }));
  }
  await act(async () => {
    root.render(createElement(MantineProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(Screen))));
  });
  await settle();
  expect(s().buttons().map((b) => [b.label, b.place, b.kind])).toEqual([["확인", "오류", "direct"]]);
  await during(() => s().pressButton(s().findButton("확인"), { confirmed: false, stillValid: () => true }));
  await settle(400);
  expect(document.querySelector('[aria-modal="true"]')).toBeNull();
  expect(s().buttons().map((b) => b.label)).toEqual(["항목 추가"]);
});
