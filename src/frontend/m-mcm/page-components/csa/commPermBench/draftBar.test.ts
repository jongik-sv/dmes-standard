/** @vitest-environment happy-dom */
/** 작업대 D34 · D35 — 초안 줄 경고 수 · 작업 단계 · 편집 막힘 이유, 못 쓰는 버튼을 흐리게 + 이유로 남김. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { createMockPermBenchApi } from "./bench.fixture";
import { draftStep, draftWarnCount, editBlockedText } from "./draftBar";
import { indexBench } from "./model";
import { BenchContext } from "./parts";
import { RoleAllCol } from "./RoleCol";
import type { ImpactResult } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("초안 줄 계산", () => {
  it("경고 수 = 비슷한 역할(막음 · 사유) + 합치기 · 나누기 실패 + 같은 권한 그룹 + 이름 경고. OK · 실패 없는 줄은 세지 않는다", () => {
    const impact = {
      summary: [{ GAIN_USER_CNT: 0, LOSE_USER_CNT: 0, SCREEN_CNT: 0 }],
      impacts: [],
      similar: [{ VERDICT: "BLOCK" }, { VERDICT: "WARN" }, { VERDICT: "OK" }],
      retire: [{ RETIRE_TP: "MERGE", FAIL_CD: "LOSS" }, { RETIRE_TP: "MERGE", FAIL_CD: null }],
      groupSame: [{}],
      roleWarn: [{}, {}],
    } as unknown as ImpactResult;
    expect(draftWarnCount(impact)).toBe(6);
    expect(draftWarnCount(null)).toBe(0);
  });

  it("작업 단계: 바꾼 것 있으면 적용, 고른 것만 있으면 바꾸기, 아니면 고르기", () => {
    expect(draftStep(2, false)).toBe(3);
    expect(draftStep(0, true)).toBe(2);
    expect(draftStep(0, false)).toBe(1);
  });

  it("편집 막힘 이유는 canEdit 조건 순서대로, 편집할 수 있으면 null", () => {
    const ok = { phase: 2, draftStatus: "ready" as const, discarding: false, benchLoading: false };
    expect(editBlockedText(ok)).toBeNull();
    expect(editBlockedText({ ...ok, phase: 1 })).toContain("1단계");
    expect(editBlockedText({ ...ok, draftStatus: "loading" })).toContain("읽는 중");
    expect(editBlockedText({ ...ok, discarding: true })).toContain("버리는 중");
    expect(editBlockedText({ ...ok, benchLoading: true })).toContain("다시 읽는 중");
  });
});

describe("역할 칸 버튼 글자 · 흐리게 + 이유(D35)", () => {
  let root: Root | null = null;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    host.remove();
  });

  it("편집할 수 없으면 「역할 수정」 · 「새 역할」을 없애지 않고 흐리게 하고 이유를 단다", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const ctx = { bench, base: bench, canLink: false, isSysadmin: true, editBlocked: "자료를 다시 읽는 중입니다" };
    const el = createElement(RoleAllCol, { roleId: bench.roles[0].ROLE_ID, canEdit: false, onSelect: () => undefined, onAddRole: () => undefined, onEditRole: () => undefined });
    await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(BenchContext.Provider, { value: ctx }, el))));
    const btn = (text: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);
    for (const text of ["역할 수정", "새 역할"]) {
      const b = btn(text);
      expect(b, text).toBeDefined();
      expect(b!.disabled).toBe(true);
      expect(b!.closest(".pb-why")?.getAttribute("title")).toBe("자료를 다시 읽는 중입니다");
    }
  });
});
