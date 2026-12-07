/** AI 권한(AI_PERM, D48) — 초안 계산 시험. 버튼·팝업을 켜면 AI 도 켬, 끄면 AI 도 끔, AI ⊆ 그 줄 BTN ∪ POPUP. */
import { describe, expect, it } from "vitest";
import { fromDraftChange, toDraftChange, type MergePlanResult, type PermChangeRow, type RolePermRow, type SplitPlanResult } from "./types";
import { mergeDraft, splitDraft, type MergeChoice, type SplitPartInput } from "./clean";
import {
  EMPTY_DRAFT,
  changeKey,
  changeText,
  overlayRolePerm,
  parseChangesJson,
  permBaseOf,
  permDiffKind,
  rebaseDraft,
  setPerm,
  setRegister,
} from "./draft";
import { indexBench, toRolePermMap } from "./model";

const row = (over: Partial<RolePermRow> = {}): RolePermRow => ({
  ROLE_ID: "R1", OBJECT_ID: "o1", OBJECT_NM: "화면 1", MENU_PATH: "", OBJ_BTN_PERM: "search,save,export", OBJ_POPUP_PERM: "itemPop,lotPop",
  OBJ_READ_PERM: "search", BTN_PERM: null, POPUP_PERM: null, DATA_PERM: null, ...over,
});
const K = changeKey("ROLE_OBJ", "R1", "o1");

describe("setPerm — AI 권한 연동", () => {
  it("버튼을 새로 켜면 AI 도 켠다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "search" }));
    const d = setPerm(EMPTY_DRAFT, "R1", "o1", ["search", "save"], [], base.ai, base);
    expect(d.get(K)).toMatchObject({ OP: "UPD", BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,save" });
  });

  it("팝업을 새로 켜도 AI 에 더한다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "search" }));
    const d = setPerm(EMPTY_DRAFT, "R1", "o1", ["search"], ["itemPop"], ["search"], base);
    expect(d.get(K)).toMatchObject({ OP: "UPD", POPUP_PERM: "itemPop", AI_PERM: "search,itemPop" });
  });

  it("버튼을 끄면 AI 에서도 뺀다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search,save", POPUP_PERM: "itemPop", AI_PERM: "search,save,itemPop" }));
    const d = setPerm(EMPTY_DRAFT, "R1", "o1", ["search"], ["itemPop"], base.ai, base);
    expect(d.get(K)).toMatchObject({ OP: "UPD", BTN_PERM: "search", POPUP_PERM: "itemPop", AI_PERM: "search,itemPop" });
  });

  it("AI 만 바꾸면 UPD 한 줄이다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,save" }));
    const d = setPerm(EMPTY_DRAFT, "R1", "o1", ["search", "save"], [], ["search"], base);
    expect(d.get(K)).toEqual({ TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "UPD", BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search" });
    expect(permDiffKind(row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,save" }), overlayRolePerm(new Map([["o1", row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,save" })]]), "R1", d).get("o1"))).toBe("mod");
  });

  it("AI 를 현재 값으로 되돌리면 줄을 지운다 · 같으면 줄이 없다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,save" }));
    const d1 = setPerm(EMPTY_DRAFT, "R1", "o1", ["search", "save"], [], ["search"], base);
    expect(setPerm(d1, "R1", "o1", ["search", "save"], [], ["search", "save"], base).size).toBe(0);
    expect(setPerm(EMPTY_DRAFT, "R1", "o1", ["save", "search"], [], ["save", "search"], base).size).toBe(0);
  });

  it("AI_PERM 이 null 인 줄은 없음([])으로 본다 — AI 를 안 바꾸면 줄 없음", () => {
    const base = permBaseOf(row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: null }));
    expect(base.ai).toEqual([]);
    expect(setPerm(EMPTY_DRAFT, "R1", "o1", ["search", "save"], [], [], base).size).toBe(0);
  });

  it("버튼을 껐다 다시 켜면 현재 AI 값으로 돌아가 줄이 지워진다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search" }));
    const d1 = setPerm(EMPTY_DRAFT, "R1", "o1", ["search"], [], ["search"], base);
    expect(d1.get(K)).toMatchObject({ BTN_PERM: "search", AI_PERM: "search" });
    expect(setPerm(d1, "R1", "o1", ["search", "save"], [], ["search"], base).size).toBe(0);
  });

  it("BTN ∪ POPUP 밖·오브젝트 밖 AI 값은 뺀다", () => {
    const base = permBaseOf(row({ BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "search,ghost" }));
    // ghost 는 오브젝트 밖, export 는 그 줄 버튼에 없음 → 둘 다 빠짐. 남은 값이 현재와 같으면 줄 없음
    expect(setPerm(EMPTY_DRAFT, "R1", "o1", ["search"], [], ["search", "ghost", "export"], base).size).toBe(0);
    const d = setPerm(EMPTY_DRAFT, "R1", "o1", ["search", "save"], [], ["search", "ghost", "export", "lotPop"], base);
    expect(d.get(K)).toMatchObject({ BTN_PERM: "search,save", AI_PERM: "search,save" });
  });

  it("새로 등록(ADD)하면 AI = 켠 버튼·팝업 · 등록 해제(DEL)는 AI 를 싣지 않는다", () => {
    const none = permBaseOf(row());
    expect(setPerm(EMPTY_DRAFT, "R1", "o1", ["search"], [], [], none).get(K)).toMatchObject({ OP: "ADD", BTN_PERM: "search", AI_PERM: "search" });
    const has = permBaseOf(row({ BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "search" }));
    expect(setPerm(EMPTY_DRAFT, "R1", "o1", [], [], [], has).get(K)).toEqual({ TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "DEL", BTN_PERM: null, POPUP_PERM: null });
  });

  it("link: false 면 받은 AI 값을 그대로 쓴다(복사 길)", () => {
    const none = permBaseOf(row());
    const d = setPerm(EMPTY_DRAFT, "R1", "o1", ["search", "save"], [], ["search"], none, { link: false });
    expect(d.get(K)).toMatchObject({ OP: "ADD", AI_PERM: "search" });
  });

  it("SYSADMIN 은 그대로", () => {
    const base = permBaseOf(row({ ROLE_ID: "SYSADMIN" }));
    expect(setPerm(EMPTY_DRAFT, "SYSADMIN", "o1", ["search"], [], ["search"], base)).toBe(EMPTY_DRAFT);
  });
});

describe("AI 권한 — 등록·얹기·되돌리기·글", () => {
  it("메뉴 체크 등록은 AI = 등록한 버튼", () => {
    const b = permBaseOf(row());
    const r = setRegister(EMPTY_DRAFT, "R1", ["o1"], true, () => b, () => false);
    expect(r.draft.get(K)).toMatchObject({ OP: "ADD", BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "search" });
  });

  it("초안 줄을 얹으면 AI_PERM 이 보이고, AI 없는 옛 초안 줄은 BTN ∪ POPUP 으로 본다", () => {
    const map = new Map([["o1", row({ BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "search" })]]);
    const withAi: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "UPD", BTN_PERM: "search,save", POPUP_PERM: "itemPop", AI_PERM: "search" };
    expect(overlayRolePerm(map, "R1", [withAi]).get("o1")?.AI_PERM).toBe("search");
    const old: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "UPD", BTN_PERM: "search,save", POPUP_PERM: "itemPop" };
    expect(overlayRolePerm(map, "R1", [old]).get("o1")?.AI_PERM).toBe("search,save,itemPop");
    const del: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "DEL", BTN_PERM: null, POPUP_PERM: null };
    expect(overlayRolePerm(map, "R1", [del]).get("o1")?.AI_PERM).toBeNull();
  });

  it("초안 JSON 왕복 — AI_PERM ↔ attrs.aiPerm", () => {
    const r: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "UPD", BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "" };
    expect(toDraftChange(r).attrs).toEqual({ aiPerm: "" });
    expect(fromDraftChange(toDraftChange(r))).toEqual(r);
    const d = parseChangesJson('[{"tp":"ROLE_OBJ","key1":"R1","key2":"o1","op":"UPD","btnPerm":"search","popupPerm":"","attrs":{"aiPerm":"search"}}]');
    expect(d.get(K)?.AI_PERM).toBe("search");
  });

  it("다시 읽은 뒤(rebase) AI 만 다른 줄은 남기고, AI 까지 같아진 줄은 지운다", () => {
    const idx = indexBench({ users: [], groups: [], roles: [], userGroups: [], groupRoles: [] });
    const aiOnly: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "UPD", BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "" };
    const d = new Map([[K, aiOnly]]);
    const perms = (ai: string | null) => new Map([["R1", new Map([["o1", row({ BTN_PERM: "search", POPUP_PERM: "", AI_PERM: ai })]])]]);
    expect(rebaseDraft(d, idx, perms("search")).size).toBe(1);
    expect(rebaseDraft(d, idx, perms(null)).size).toBe(0);
  });

  it("바꾼 것 글에 AI 바뀜이 보인다", () => {
    const n = { user: (x: string) => x, group: (x: string) => x, role: () => "역할", object: () => "화면" };
    const base = permBaseOf(row({ BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,save" }));
    const c: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "UPD", BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search" };
    expect(changeText(c, n, base)).toBe("「역할」 × 「화면」 o1 AI −save");
    const both: PermChangeRow = { ...c, BTN_PERM: "search,save,export", AI_PERM: "search,export" };
    expect(changeText(both, n, base)).toBe("「역할」 × 「화면」 o1 버튼 +export · AI +export −save");
    const add: PermChangeRow = { TP: "ROLE_OBJ", KEY1: "R1", KEY2: "o1", OP: "ADD", BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search" };
    expect(changeText(add, n, permBaseOf(row()))).toBe("「역할」 × 「화면」 o1 등록 +search +save · AI search");
  });
});

describe("AI 권한 — 합치기·나누기 초안", () => {
  const plan: MergePlanResult = {
    summary: [{ KEEP_ROLE_ID: "A", RETIRE_ROLE_ID: "B", GROUP_CNT: 1, GROUP_HAVE_KEEP_CNT: 1, KEEP_ONLY_GAIN_USER_CNT: 0, DATA_PERM_YN: "N" }],
    groups: [{ ROLE_GROUP_ID: "G1", HAS_KEEP_YN: "Y" }],
    onlyRetire: [
      { OBJECT_ID: "o1", OBJECT_NM: null, FOLDER_PATH: null, BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search", REGISTER_YN: "Y", ADD_GAIN_USER_CNT: 0, DROP_LOSE_USER_CNT: 0 },
      { OBJECT_ID: "o2", OBJECT_NM: null, FOLDER_PATH: null, BTN_PERM: "confirm", POPUP_PERM: "", REGISTER_YN: "Y", ADD_GAIN_USER_CNT: 0, DROP_LOSE_USER_CNT: 0 },
    ],
  };
  const choice = new Map<string, MergeChoice>([["o1", "ADD"], ["o2", "ADD"]]);

  it("합치기: A 에 없던 화면은 B 의 AI 그대로, 있던 화면은 A AI ∪ B AI(옛 서버 = B 의 BTN ∪ POPUP)", () => {
    const keep = toRolePermMap([row({ ROLE_ID: "A", OBJECT_ID: "o2", OBJ_BTN_PERM: "search,confirm", BTN_PERM: "search", POPUP_PERM: "", AI_PERM: "" })]);
    const d = mergeDraft(EMPTY_DRAFT, plan, choice, keep);
    expect(d.get(changeKey("ROLE_OBJ", "A", "o1"))).toMatchObject({ OP: "ADD", BTN_PERM: "search,save", AI_PERM: "search" });
    expect(d.get(changeKey("ROLE_OBJ", "A", "o2"))).toMatchObject({ OP: "UPD", BTN_PERM: "search,confirm", AI_PERM: "confirm" });
  });

  it("나누기: 부분 줄에 AI 값이 오면 BTN ∪ POPUP 안만 싣고, 없으면 싣지 않는다(서버 처음 값)", () => {
    const split: SplitPlanResult = {
      summary: [{ ROLE_ID: "X", SPLIT_TP: "FOLDER", GROUP_CNT: 0, USER_CNT: 0, BLOCK_CD: null, DATA_PERM_YN: "N", LOST_TOKENS: null }],
      parts: [],
      partPerms: [],
      screens: [],
      groups: [],
    };
    const parts: SplitPartInput[] = [{ roleId: "X_1", roleNm: "부분", roleDesc: "부분 설명", reuse: false, perms: [
      { PART_NO: 1, OBJECT_ID: "o1", OBJECT_NM: null, BTN_PERM: "search,save", POPUP_PERM: "", AI_PERM: "search,ghost" },
      { PART_NO: 1, OBJECT_ID: "o2", OBJECT_NM: null, BTN_PERM: "search", POPUP_PERM: "" },
    ] }];
    const d = splitDraft(EMPTY_DRAFT, split, parts);
    expect(d.get(changeKey("ROLE_OBJ", "X_1", "o1"))?.AI_PERM).toBe("search");
    expect(d.get(changeKey("ROLE_OBJ", "X_1", "o2"))).not.toHaveProperty("AI_PERM");
  });
});
