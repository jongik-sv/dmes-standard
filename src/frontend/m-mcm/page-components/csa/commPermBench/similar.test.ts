import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, draftRoleIds, draftRows, historyValText, putChange, roleAddRow, setLink, setPerm } from "./draft";
import type { BenchIndex } from "./model";
import { applyGate, applyNewAddon, applyRecommend, exceptionTexts, isNearRow, isPlusRow, recommendOf, retireBlocked, reuseSource, simErrorText, simPrefixRoom, similarRows, verdictText } from "./similar";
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
  it("나눈 새 부분이 기존 역할과 같으면 다시 쓴다: 새 부분 줄을 빼고 그룹·intoRoleIds 를 기존 역할로(그룹이 이미 가지면 줄 없음)", () => {
    const retire = { TP: "ROLE" as const, KEY1: "X", KEY2: "", OP: "UPD" as const, BTN_PERM: null, POPUP_PERM: null, USE_TP: "N", RETIRE_TP: "SPLIT", INTO_ROLE_IDS: "X_1,X_2" };
    let d = putChange(EMPTY_DRAFT, roleAddRow("X_2", { roleNm: "나눈 부분", roleDesc: "X 에서 나눔 — 조회" }));
    d = setLink(setLink(d, "GRP_ROLE", "G1", "X_2", true, false), "GRP_ROLE", "G2", "X_2", true, false);
    d = putChange(d, retire);
    const same = row({ ROLE_ID: "X_2", VERDICT: "BLOCK", REASON_CD: "SAME", SIM_ROLE_ID: "R_BASE", PLUS_BASE_ROLE_ID: null });
    expect(reuseSource(d, same)).toBe("X");
    // 새 부분이 아니거나(나눔 아님) 경고 줄이면 주지 않는다
    expect([reuseSource(d, row({ ...same, VERDICT: "WARN" })), reuseSource(EMPTY_DRAFT, same)]).toEqual([null, null]);
    const out = draftRows(applyRecommend(d, cur, same)).map((r) => `${r.TP}|${r.KEY1}|${r.KEY2}|${r.INTO_ROLE_IDS ?? ""}`);
    // G2 는 R_BASE 를 이미 가진다
    expect(out).toEqual(["GRP_ROLE|G1|R_BASE|", "ROLE|X||X_1,R_BASE"]);
    // 사람이 G2 에서 R_BASE 를 빼 둔 줄은 그대로 남는다
    const kept = applyRecommend(setLink(d, "GRP_ROLE", "G2", "R_BASE", false, true), cur, same).get("GRP_ROLE|G2|R_BASE");
    expect(kept?.OP).toBe("DEL");
  });

  it("없앤 역할: 종류 있는 FAIL_CD 만 적용을 막는다. 이력 RETIRE=·START= 글", () => {
    const r = { ROLE_ID: "X", RETIRE_TP: "SPLIT" as const, INTO_ROLE_IDS: "X_1", GROUP_CNT: 1, GAIN_USER_CNT: 0, LOSE_USER_CNT: 1, FAIL_CD: "LOSS" as const };
    const warnOnly = { ...r, ROLE_ID: "Y", RETIRE_TP: null, FAIL_CD: "GROUP_LEFT" as const };
    expect(retireBlocked({ summary: [], impacts: [], retire: [r, warnOnly, { ...r, FAIL_CD: null }] })).toEqual([r]);
    expect(historyValText("ROLE", "UPD", "NM=가|USE=N|RETIRE=SPLIT>R_1,R_2")).toBe("이름 가 · 사용 N · 나눔 → R_1, R_2");
    expect(historyValText("ROLE", "UPD", "RETIRE=MERGE>A")).toBe("합침 → A");
    expect(historyValText("USER_GRP", "UPD", "START=2026-12-01|END=|RSN=지원")).toBe("시작일 2026-12-01 · 상시 · 사유 지원");
  });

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
