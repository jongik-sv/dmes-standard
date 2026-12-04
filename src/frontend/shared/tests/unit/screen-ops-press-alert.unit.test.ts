/** @vitest-environment happy-dom */
/**
 * 단추를 누른 뒤 같은 자리(대화 상자·그리드 패널·내용 패널)에 뜬 빨간 글을 누른 결과에 싣는다(13f A3).
 * 버전 확정 [검사] 가 「적용 시작 일시를 입력하세요」 를 화면에만 보여 AI 가 몰랐다.
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Alert, MantineProvider } from "@mantine/core";
import { Button } from "../../src/components/form/Button";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenMessages, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mdm:dme/ruleConfirm", serviceId: "", tabId: "t1" };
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

const s = () => createScreenSession(() => screenOpsStore.get("t1"));
// 이름으로 종류를 모르는 단추는 확인 단추다 — 확인받은 누름으로 누른다.
const press = (label: string) => during(() => s().pressButton(s().findButton(label), { confirmed: true, stillValid: () => true }));

/** 버전 확정 모양 — 내용 패널 안에 오류 글·[검사]. 다른 패널의 오류 글은 이 단추의 것이 아니다. */
function Screen() {
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(0);
  return createElement(
    "div",
    null,
    createElement(
      "div",
      { className: "content-panel" },
      // 누르기 전부터 있던 알림은 이 누름의 결과가 아니다.
      createElement("div", { role: "alert" }, "직전 버전과 적용 구간이 겹칩니다"),
      error && createElement("div", { role: "alert", "data-testid": "rc-error" }, error),
      checked > 0 && createElement(Alert, { color: "green", title: "검사 통과" }, "문제 없음"),
      checked > 1 && createElement(Alert, { color: "red", title: "검사 실패" }, "변수 없음"),
      createElement(
        Button,
        {
          // ruleConfirm 처럼 글을 지운 뒤 서버 답을 기다려 다시 쓴다.
          onClick: async () => {
            setError(null);
            await new Promise((r) => setTimeout(r, 20));
            setError("적용 시작 일시를 입력하세요");
          },
        },
        "검사",
      ),
      createElement(Button, { onClick: () => setChecked((n) => n + 1) }, "다시 검사"),
      // 토스트와 패널 글을 함께 띄운다 — 같은 글은 한 번, 짧은 토스트 글이 패널 글에 들어 있어도 패널 글은 싣는다.
      createElement(
        Button,
        {
          onClick: () => {
            screenMessages.note({ type: "error", text: "검사 실패" });
            setError("검사 실패: 변수 없음");
          },
        },
        "검사 실행",
      ),
      createElement(
        Button,
        {
          onClick: () => {
            screenMessages.note({ type: "error", text: "같은 글" });
            setError("같은 글");
          },
        },
        "같은 글 검사",
      ),
    ),
    createElement(
      "div",
      { className: "content-panel" },
      createElement(Button, { onClick: () => {} }, "다른 일"),
      createElement("div", { role: "alert" }, "다른 패널 오류"),
    ),
  );
}

async function draw() {
  await act(async () => {
    root.render(createElement(MantineProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(Screen))));
  });
  await settle();
}

it("press_reports_place_alert: 누른 뒤 같은 자리에 뜬 오류 글을 error 로 싣는다. 전부터 있던 알림·다른 자리 글은 싣지 않는다", async () => {
  await draw();
  const r = await press("검사");
  expect(r.messages).toEqual([{ type: "error", text: "적용 시작 일시를 입력하세요" }]);
  // 같은 글이라도 지웠다가 다시 그렸으면 이 누름의 결과다.
  const again = await press("검사");
  expect(again.messages).toEqual([{ type: "error", text: "적용 시작 일시를 입력하세요" }]);
  // 다른 자리의 단추는 그 자리 글만 본다(누르기 전부터 있던 글).
  expect((await press("다른 일")).messages).toEqual([]);
});

it("press_alert_dedupe_exact: 창·토스트로 온 글과 똑같은 패널 글만 빼고, 일부만 겹치면 싣는다", async () => {
  await draw();
  expect((await press("검사 실행")).messages).toEqual([
    { type: "error", text: "검사 실패" },
    { type: "error", text: "검사 실패: 변수 없음" },
  ]);
  expect((await press("같은 글 검사")).messages).toEqual([{ type: "error", text: "같은 글" }]);
});

it("press_skips_non_red_alert: 초록 Mantine Alert 는 싣지 않고 빨간 Alert 는 싣는다", async () => {
  await draw();
  // 초록(검사 통과)만 뜬다.
  expect((await press("다시 검사")).messages).toEqual([]);
  // 빨간 Alert 가 더 뜬다.
  const r = await press("다시 검사");
  expect(r.messages).toEqual([{ type: "error", text: "검사 실패 변수 없음" }]);
});
