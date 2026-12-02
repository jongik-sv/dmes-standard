/** 역할 비교 탭 — 순수 계산(화면 수 · 합치기 순서 · 일치율 색 · 안내 글). */
import { describe, expect, it } from "vitest";
import { buildCompareLines } from "../commPermBench/report";
import { createFakeRoleCleanApi, COMPARE, COMPARE_SAME, ROLE_A, ROLE_B, USER_CNT, roleNameOf } from "./clean.fixture";
import { mergeLabel, mergeOrder, noteText, pctTone, statusCounts } from "./compare-view";

describe("화면 수", () => {
  it("화면 상태별로 센다(토큰 줄 수가 아니다)", () => {
    expect(statusCounts(buildCompareLines(COMPARE.rows, false))).toEqual({ same: 1, onlyA: 1, onlyB: 1, diff: 1 });
    expect(statusCounts(buildCompareLines(COMPARE_SAME.rows, false))).toEqual({ same: 2, onlyA: 0, onlyB: 0, diff: 0 });
  });

  it("다른 것만으로 거른 줄이 아니라 전체 줄로 센다", () => {
    expect(buildCompareLines(COMPARE.rows, true)).toHaveLength(3);
    expect(statusCounts(buildCompareLines(COMPARE.rows, false)).same).toBe(1);
  });

  it("안내 글 — 둘 다 가진 사람은 0 이면 뺀다", () => {
    const n = statusCounts(buildCompareLines(COMPARE.rows, false));
    const s = COMPARE.summary[0];
    expect(noteText(n, s.USER_CNT_A, s.USER_CNT_B, s.BOTH_USER_CNT)).toBe("같음 1 · 이쪽만 1 · 저쪽만 1 · 버튼 다름 1 · 받은 사람 12 / 3명 · 둘 다 가진 사람 2명");
    expect(noteText(n, 12, 3, 0)).not.toContain("둘 다");
  });
});

describe("합치기 순서", () => {
  it("받은 사람 적은 쪽을 없애는 것이 먼저고, 없앨 역할이 앞 인자다", () => {
    const m = mergeOrder(ROLE_A, ROLE_B, USER_CNT[ROLE_A], USER_CNT[ROLE_B]);
    expect(m.primary).toEqual({ retire: ROLE_B, keep: ROLE_A });
    expect(m.secondary).toEqual({ retire: ROLE_A, keep: ROLE_B });
  });

  it("B 가 더 많으면 A 를 없앤다", () => {
    expect(mergeOrder("A", "B", 1, 5).primary).toEqual({ retire: "A", keep: "B" });
  });

  it("버튼 글 — 없앨 역할을 앞에 쓴다", () => {
    expect(mergeLabel(roleNameOf(ROLE_B), roleNameOf(ROLE_A), true)).toBe("「품질 조회 2」를 「품질 조회」로 합치기 · 받은 사람 적은 쪽을 없앰");
    expect(mergeLabel("가", "나", false)).toBe("「가」를 「나」로 합치기");
  });
});

describe("일치율 색", () => {
  it("100 이상 danger · 90 이상 warning · 그 아래와 값 없음 neutral", () => {
    expect([100, 99.9, 90, 89.9, null, undefined, Number.NaN].map(pctTone)).toEqual(["danger", "warning", "warning", "neutral", "neutral", "neutral", "neutral"]);
  });
});

describe("가짜 API 연결", () => {
  it("roleB 를 주면 compareRoles 가 roleA·roleB 로 불린다", async () => {
    const api = createFakeRoleCleanApi();
    await api.compareRoles({ roleA: ROLE_A, roleB: ROLE_B });
    expect(api.calls).toEqual([{ action: "compareRoles", arg: { roleA: ROLE_A, roleB: ROLE_B } }]);
  });
});
