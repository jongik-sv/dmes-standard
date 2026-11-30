import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, draftRoleIds, draftRows, setPerm } from "./draft";
import type { BenchIndex } from "./model";
import { applyGate, applyRecommend, isNearRow, isPlusRow, recommendOf, simErrorText, similarRows, verdictText } from "./similar";
import type { ImpactResult, SimCheckRow } from "./types";

const row = (p: Partial<SimCheckRow>): SimCheckRow => ({
  ROLE_ID: "R_NEW", VERDICT: "WARN", REASON_CD: "PLUS", SIM_ROLE_ID: "R_BASE", SAME_PCT: 84, SCREEN_PCT: 80, CONTAIN_PCT: 100, DIFF_CNT: 2,
  PLUS_BASE_ROLE_ID: "R_BASE", PLUS_OBJECT_IDS: "O1,O2", ALT_ROLE_IDS: "R_ADD", ...p,
});

/** 그룹 G1 = R_NEW, G2 = R_NEW + R_BASE. applyRecommend 가 읽는 칸만 둔다. */
const cur = {
  userGroups: new Map<string, string[]>(),
  groupRoles: new Map([["G1", ["R_NEW"]], ["G2", ["R_NEW", "R_BASE"]]]),
  roleGroups: new Map([["R_NEW", ["G1", "G2"]], ["R_BASE", ["G2"]]]),
} as unknown as BenchIndex;

describe("similar", () => {
  it("similar 칸이 없는 옛 서버 응답은 빈 목록이고, 줄을 ②④·적용 판정으로 가른다", () => {
    expect(similarRows({ summary: [], impacts: [] } as ImpactResult)).toEqual([]);
    const same = row({ VERDICT: "BLOCK", REASON_CD: "SAME", SAME_PCT: 100, PLUS_BASE_ROLE_ID: null });
    const plus = row({});
    expect([isNearRow(same), isPlusRow(same), isNearRow(plus), isPlusRow(plus)]).toEqual([true, false, false, true]);
    expect(applyGate([same, plus, row({ VERDICT: "OK", REASON_CD: "NONE" })])).toEqual({ blocked: [same], warned: [plus] });
    // 실서버는 OK 줄에도 SIM_ROLE_ID·CONTAIN_PCT 를 줄 수 있다 — 표시·막기는 VERDICT 로만 가른다
    const ok = row({ VERDICT: "OK", REASON_CD: "NONE", CONTAIN_PCT: 100 });
    expect([isNearRow(ok), isPlusRow(ok), applyGate([ok])]).toEqual([false, false, { blocked: [], warned: [] }]);
    expect(verdictText(row({ REASON_CD: "DIFF_SMALL", SAME_PCT: 85.7, DIFF_CNT: 1 }), "조업")).toContain("85.7% · 화면 일치율 80.0% · 차이 1개");
  });

  it("권장안은 그 역할을 주는 그룹의 GRP_ROLE 만 바꾼다(이미 있는 역할은 더하지 않음)", () => {
    const d = applyRecommend(EMPTY_DRAFT, cur, row({}));
    expect(draftRows(d).map((c) => `${c.TP} ${c.KEY1} ${c.KEY2} ${c.OP}`)).toEqual([
      "GRP_ROLE G1 R_NEW DEL", "GRP_ROLE G1 R_BASE ADD", "GRP_ROLE G1 R_ADD ADD", "GRP_ROLE G2 R_NEW DEL", "GRP_ROLE G2 R_ADD ADD",
    ]);
    expect(recommendOf(row({}), cur, d)?.groupIds).toEqual([]);
    expect(recommendOf(row({ ALT_ROLE_IDS: "" }), cur, EMPTY_DRAFT)).toBeNull();
  });

  it("권장안은 그 역할의 초안 퍼미션 줄을 되돌려 similar 대상(ROLE_OBJ KEY1)에서 빠진다", () => {
    const base = { has: false, btn: [], popup: [], allowedBtn: ["search"], allowedPopup: [], readBtn: [] };
    const edited = setPerm(setPerm(EMPTY_DRAFT, "R_NEW", "O1", ["search"], [], base), "R_OTHER", "O1", ["search"], [], base);
    const d = applyRecommend(edited, cur, row({}));
    expect(draftRoleIds(d)).toEqual(["R_OTHER"]);
  });

  it("서버의 유사 역할 거절만 한국어 글로 바꾼다", () => {
    expect(simErrorText(new Error("PERM_SIM_SAME: R_NEW=R_BASE"))).toContain("권한이 같은 역할");
    expect(simErrorText(Object.assign(new Error("R_NEW"), { code: "PERM_SIM_REASON" }))).toContain("사유 5자 이상");
    expect(simErrorText(new Error("PERM_BUSY: 잠시"))).toBeNull();
  });
});
