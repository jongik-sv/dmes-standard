/** @vitest-environment happy-dom */

// lgcColMng 탭 ② 용어 대상·내용 유추 — 시안(TermMatch) 배치·글자, 비어 있는 그리드, 막힌 단추와 툴팁, 서버 호출 없음.
// 그리드는 그리지 않고 props 만 잡는다.
import { createElement, act, isValidElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grids[String(props.gridId)] = props;
      return null;
    },
  };
});

import { CandTab } from "../../../pages/dma/lgcColMng/CandTab";
import { KURE_COLUMNS } from "../../../pages/dma/lgcColMng/CandDetail";
import { NEXT_PHASE_TIP } from "../../../pages/dma/lgcColMng/CandTypes";

import { flush, installDomStorage, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const fetchSpy = vi.fn();

async function render(focusWord: string | null = null) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(CandTab, { focusWord })));
  });
  for (let i = 0; i < 3; i += 1) await flush();
}

const buttonsByText = (text: string) => [...container.querySelectorAll("button")].filter((b) => b.textContent?.trim() === text);

/** 탭 안 단추(시안 글자 그대로). */
const TAB_BUTTONS = [
  "다시 분해(전체)",
  "선택 유추 실행",
  "유추 전 전체 실행",
  "확인함 일괄 등록",
  "유추 다시",
  "보류",
  "반려(용어 아님)",
  "유추 값 그대로 확인",
  "확인 저장",
  "추천 찾기 실행",
  "합성어 직접 추가",
];

describe("CandTab (탭 ② 용어 대상·내용 유추)", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    fetchSpy.mockReset();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
  });

  afterEach(async () => {
    await act(async () => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
  });

  it("서버를 부르지 않고, 그리드는 비어 있다", async () => {
    await render();
    // 공통 제공자가 부르는 /api/auth/me 말고 업무 서버(/oasis/…)는 부르지 않는다.
    const oasis = fetchSpy.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/oasis/"));
    expect(oasis).toEqual([]);
    for (const id of ["candList", "candKure", "candCompound"]) {
      expect(mocks.grids[id], id).toBeTruthy();
      expect(mocks.grids[id].data).toEqual([]);
    }
    expect(container.querySelector('[data-testid="lgc-cand-next-phase"]')).not.toBeNull();
  });

  it("시안 글자 — 머리·진행 순서·상태 탭·목록 열·합성어 열", async () => {
    await render();
    const text = visibleText(container);
    for (const s of [
      "목표: 모르는 낱말 0 → 모든 기존 컬럼 등록",
      "지금 —회차 · 남은 한글 모르는 낱말 — / — · 분해 안 끝난 설명 — / —",
      "등록 끝 0",
      "확인함 0",
      "유추됨 0",
      "유추 전·보류 0",
      "① 자동 등록",
      "② 내용 유추",
      "③ 자동 검사",
      "④ 사람 확인",
      "⑤ 등록 → 다시 분해",
      "유추 값 옆 칸에서 고치거나 그대로 확정. 고친 칸은 「사람 수정」 표시",
      "분해는 되지만 기존 컬럼명이 다른 약어 묶음을 꾸준히 쓰는 낱말 → 합성어 대상으로 추천. 담당자가 직접 추가도 가능",
    ]) {
      expect(text, s).toContain(s);
    }
    expect(text).not.toContain("대기");
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((el) => el.textContent?.trim());
    expect(tabs).toEqual(["전체 0", "유추 전 0", "유추됨 0", "확인함 0", "등록 끝 0", "보류 0", "반려 0"]);

    const headers = (id: string) => (mocks.grids[id].columns as Array<{ header: string }>).map((c) => c.header);
    expect(headers("candList")).toEqual(["낱말", "출처", "걸린 설명·행", "상태", "조치", "유추 결과", "신뢰도", "검사"]);
    expect(headers("candCompound")).toEqual(["낱말", "지금 분해", "기존 컬럼명 묶음", "추천 합성어", "등록하면"]);
  });

  it("상세 — 항목 표 8줄, KURE·참고사항·근거·검사 제목", async () => {
    await render("수요가");
    const table = container.querySelector('[data-testid="lgc-cand-detail"]')!;
    const cols = [...table.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
    expect(cols).toEqual(["항목", "LLM 유추", "확정 값(사람)"]);
    const rows = [...table.querySelectorAll("tbody th")].map((th) => th.textContent?.trim());
    expect(rows).toEqual(["조치", "용어명", "약어", "영문명", "정의", "대표 용어", "구성 용어", "사용 시스템"]);
    const inputs = [...table.querySelectorAll("input")];
    expect(inputs).toHaveLength(8);
    expect(inputs.every((i) => i.disabled && i.value === "")).toBe(true);
    expect(inputs[0].getAttribute("aria-label")).toBe("조치 확정 값");

    const text = visibleText(container);
    for (const s of [
      "「수요가」",
      "설명 —종 · —행 · 유추 —",
      "KURE 비슷한 용어 → 바로 별칭 등록",
      "진하게 = 의미 점수 0.65 이상(기준 [0.65] 안) · 누르면 곧바로 그 용어의 별칭(ALIASES)에 저장",
      "참고사항 — 냉연 표준 단어 사전(제미나이)",
      "약어는 가져오지 않음",
      "근거(유추 입력)",
      "예시 설명·기존 컬럼명:",
      "비슷한 용어(임베딩) · llm-wiki 후보 · 약어 규칙도 함께 넣음",
    ]) {
      expect(text, s).toContain(s);
    }
    expect(container.querySelector('[data-testid="lgc-cand-checks"]')?.textContent).toContain("검사");
  });

  it("탭 안 단추는 모두 막혀 있고 「다음 단계에서 열립니다」 툴팁을 단다", async () => {
    await render();
    for (const label of TAB_BUTTONS) {
      const found = buttonsByText(label);
      expect(found, label).toHaveLength(1);
      expect(found[0].disabled, label).toBe(true);
      expect(found[0].closest(`[title="${NEXT_PHASE_TIP}"]`), label).not.toBeNull();
    }
  });

  it("KURE 행 단추 [별칭으로 등록] 은 막혀 있고 툴팁을 단다", async () => {
    const col = KURE_COLUMNS.find((c) => c.key === "act")!;
    const cell = col.render!(undefined, { termId: 1, termName: "케미컬", abbr: "CHM", score: 0.667, reason: "의미" });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(createElement(DmesUiProvider, null, cell));
    });
    const [btn] = buttonsByText("별칭으로 등록");
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(true);
    expect(btn.closest(`[title="${NEXT_PHASE_TIP}"]`)).not.toBeNull();
  });

  it("KURE 점수 0.65 이상·의미 일치만 진하게", () => {
    const name = KURE_COLUMNS.find((c) => c.key === "termName")!;
    const strong = name.render!("케미컬", { termName: "케미컬", score: 0.667, reason: "의미" }) as ReactElement;
    const weak = name.render!("방지약품", { termName: "방지약품", score: 0.8, reason: "글자" });
    expect(isValidElement(strong) && strong.type).toBe("strong");
    expect(weak).toBe("방지약품");
  });
});
