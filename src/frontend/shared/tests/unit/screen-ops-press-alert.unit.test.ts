/** @vitest-environment happy-dom */
/**
 * 단추를 누른 뒤 같은 자리(대화 상자·그리드 패널·내용 패널)에 새로 뜬 오류 알림 글을 누른 결과의 alerts 에 싣는다(13f A3).
 * 버전 확정 [검사] 가 「적용 시작 일시를 입력하세요」 를 화면에만 보여 AI 가 몰랐다.
 * 오류로 칠지(성공 글이 있으면 알림만)는 code-runner 가 정한다 — 여기는 messages 에 섞지 않는다.
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Alert, MantineProvider } from "@mantine/core";
import { NoticeBox } from "../../src/components/form/NoticeBox";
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
  const [standing, setStanding] = useState(0);
  const [notices, setNotices] = useState(false);
  return createElement(
    "div",
    null,
    createElement(
      "div",
      { className: "content-panel" },
      // 누르기 전부터 있던 알림은 이 누름의 결과가 아니다. key 가 바뀌면 같은 글로 다시 그려진다.
      createElement("div", { role: "alert", key: `standing-${standing}` }, "직전 버전과 적용 구간이 겹칩니다"),
      error && createElement("div", { role: "alert", "data-testid": "rc-error" }, error),
      checked > 0 && createElement(Alert, { color: "green", title: "검사 통과" }, "문제 없음"),
      checked > 1 && createElement(Alert, { color: "red", title: "검사 실패" }, "변수 없음"),
      notices &&
        createElement(
          "div",
          null,
          createElement("span", { role: "alert", "data-kind": "notice" }, "시뮬레이션 안내"),
          createElement(NoticeBox, { tone: "warning", alert: true }, "주의 안내"),
          createElement("span", { className: "form-error-message", role: "alert", "data-testid": "cron-mode-notice" }, "입력 방식을 바꿨습니다"),
          createElement("span", { role: "alert", "data-testid": "body-count-warning" }, "글자 수가 많습니다"),
          createElement("span", { role: "alert", "data-kind": "error", className: "rsf-dbg-notice" }, "실행 오류"),
          createElement(NoticeBox, { tone: "danger", alert: true }, "저장 막힘"),
        ),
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
      createElement(Button, { onClick: () => setStanding((n) => n + 1) }, "다시 그림"),
      createElement(Button, { onClick: () => setNotices(true) }, "안내 띄움"),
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

it("press_reports_place_alert: 누른 뒤 같은 자리에 새로 뜬 오류 글을 alerts 로 준다. 전부터 있던 글·다른 자리 글은 주지 않는다", async () => {
  await draw();
  const r = await press("검사");
  expect(r.alerts).toEqual(["적용 시작 일시를 입력하세요"]);
  // 성공·실패는 code-runner 가 정한다 — messages 에 섞지 않는다.
  expect(r.messages).toEqual([]);
  // 다른 자리의 단추는 그 자리 글만 본다(누르기 전부터 있던 글).
  expect((await press("다른 일")).alerts).toBeUndefined();
});

it("press_alert_by_text: 누르기 전에 있던 글은 다시 그려져도 새 글이 아니다(13f 수정 2a)", async () => {
  await draw();
  await press("검사");
  // 같은 오류가 지워졌다 같은 글로 다시 그려졌다 — 누르기 전에 있던 글이다.
  expect((await press("검사")).alerts).toBeUndefined();
  // 늘 서 있던 알림이 저장 뒤 다시 그려져도 새 글이 아니다.
  expect((await press("다시 그림")).alerts).toBeUndefined();
});

it("press_alert_dedupe_exact: 창·토스트로 온 글과 똑같은 패널 글만 빼고, 일부만 겹치면 싣는다", async () => {
  await draw();
  const r = await press("검사 실행");
  expect(r.messages).toEqual([{ type: "error", text: "검사 실패" }]);
  expect(r.alerts).toEqual(["검사 실패: 변수 없음"]);
  expect((await press("같은 글 검사")).alerts).toBeUndefined();
});

it("press_skips_non_red_alert: 초록 Mantine Alert 는 싣지 않고 빨간 Alert 는 싣는다", async () => {
  await draw();
  // 초록(검사 통과)만 뜬다.
  expect((await press("다시 검사")).alerts).toBeUndefined();
  // 빨간 Alert 가 더 뜬다.
  expect((await press("다시 검사")).alerts).toEqual(["검사 실패 변수 없음"]);
});

it("press_skips_notice_alert: 안내 표지(data-kind notice·NoticeBox danger 밖·notice·warning 표지)는 오류가 아니다(13f 수정 2b)", async () => {
  await draw();
  expect((await press("안내 띄움")).alerts).toEqual(["실행 오류", "저장 막힘"]);
});
