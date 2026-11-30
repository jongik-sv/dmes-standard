import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, draftRoleIds, draftRows, roleAddRow, setPerm } from "./draft";
import type { BenchIndex } from "./model";
import { applyGate, applyNewAddon, applyRecommend,exceptionTexts, isNearRow, isPlusRow, recommendOf, simErrorText, simPrefixRoom, similarRows, verdictText } from "./similar";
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
  it("새 추가 역할: 더한 화면은 판정 역할의 값(오브젝트 밖 값 제외), 대상 그룹에 새 역할·기존 역할. 화면 값이 없으면 null", () => {
    const addon = { ROLE_ID: "R_NEW", BASE_ROLE_ID: "R_BASE", ADDED_OBJECT_IDS: "O1", SUGGEST_ROLE_ID: "R_BASE_ADD", SUGGEST_ROLE_NM: "품목 추가", GROUP_IDS: "G1,G2" };
    const perm = { ROLE_ID: "R_NEW", OBJECT_ID: "O1", OBJECT_NM: "품목", MENU_PATH: "", OBJ_BTN_PERM: "search,save", OBJ_POPUP_PERM: "lot", OBJ_READ_PERM: "search", BTN_PERM: "search,old", POPUP_PERM: "lot", DATA_PERM: null };
    const head = [roleAddRow("R_BASE_ADD", { roleNm: "품목 추가", roleDesc: "품목 화면 추가 역할", roleKindTp: "A" })];
    const rows = draftRows(applyNewAddon(EMPTY_DRAFT, cur, addon, head, [perm])!).map((r) => `${r.TP}|${r.KEY1}|${r.KEY2}|${r.OP}|${r.BTN_PERM ?? ""}|${r.POPUP_PERM ?? ""}`);
    expect(rows).toEqual([
      "ROLE|R_BASE_ADD||ADD||",
      "ROLE_OBJ|R_BASE_ADD|O1|ADD|search|lot",
      "GRP_ROLE|G1|R_BASE_ADD|ADD||",
      "GRP_ROLE|G1|R_BASE|ADD||",
      // G2 는 기존 역할이 이미 있어 새 역할만
      "GRP_ROLE|G2|R_BASE_ADD|ADD||",
    ]);
    expect(applyNewAddon(EMPTY_DRAFT, cur, addon, head, [])).toBeNull();
  });

  it("메모에 서버가 붙이는 길이: [유사]·[예외] 는 있는 것만 센다(PermApplyService.simMemo)", () => {
    const tail = " · 사유:  · 메모: ".length;
    expect(simPrefixRoom([], ["R1", "G9=G1"])).toBe("[예외] R1, G9=G1".length + tail);
    // [유사] 는 줄마다 「 100.0%≈, 」까지 넉넉히 잡는다
    const sim = "[유사] ".length + "R_NEW".length + "R_BASE".length + " 100.0%≈, ".length;
    expect(simPrefixRoom([row({})])).toBe(sim + tail);
    expect(simPrefixRoom([row({})], ["R1"])).toBe(sim + " · ".length + "[예외] R1".length + tail);
    expect(exceptionTexts({ summary: [], impacts: [], roleWarn: [{ ROLE_ID: "R2", WARN_CD: "NAME_WORD", DETAIL: "복사" }, { ROLE_ID: "R1", WARN_CD: "FOLDER_MULTI", DETAIL: null }], groupSame: [{ ROLE_GROUP_ID: "G9", SAME_GROUP_ID: "G1" }] })).toEqual(["R1", "G9=G1"]);
  });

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
