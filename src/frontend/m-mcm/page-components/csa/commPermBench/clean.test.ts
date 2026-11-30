/** role-dedup 3단계 F3a — 합치기·나누기 초안 만들기, 부분 다시 쓰기, 초안 겹침, 계획 api. */
import { describe, expect, it } from "vitest";
import { createPermBenchApi } from "./api";
import { createMockPermBenchApi } from "./bench.fixture";
import {
  mergeCounts, mergeDraft, mergeReady, mergeView, retireText, reuseSplitPart, screenPartsParam, splitDraft, splitPartInputs, splitView, touchesRoles,
  type MergeChoice,
} from "./clean";
import { EMPTY_DRAFT, draftRows, putChange, roleAddRow, type DraftMap } from "./draft";
import { toRolePermMap } from "./model";
import type { MergePlanResult, RolePermRow, SplitPlanResult } from "./types";

const lines = (d: DraftMap) =>
  draftRows(d).map((c) => `${c.TP}|${c.KEY1}|${c.KEY2}|${c.OP}|${c.BTN_PERM ?? ""}|${c.USE_TP ?? ""}${c.RETIRE_TP ? `|${c.RETIRE_TP}>${c.INTO_ROLE_IDS}` : ""}`);

const mergePlan: MergePlanResult = {
  summary: [{ KEEP_ROLE_ID: "A", RETIRE_ROLE_ID: "B", GROUP_CNT: 2, GROUP_HAVE_KEEP_CNT: 1, KEEP_ONLY_GAIN_USER_CNT: 3, DATA_PERM_YN: "N" }],
  groups: [{ ROLE_GROUP_ID: "G1", HAS_KEEP_YN: "Y" }, { ROLE_GROUP_ID: "G2", HAS_KEEP_YN: "N" }],
  onlyRetire: [
    { OBJECT_ID: "o1", OBJECT_NM: "화면1", FOLDER_PATH: "냉연 › 조업", BTN_PERM: "search,save", POPUP_PERM: "", REGISTER_YN: "Y", ADD_GAIN_USER_CNT: 4, DROP_LOSE_USER_CNT: 2 },
    { OBJECT_ID: "o2", OBJECT_NM: "화면2", FOLDER_PATH: null, BTN_PERM: "confirm", POPUP_PERM: "itemPop", REGISTER_YN: "N", ADD_GAIN_USER_CNT: 1, DROP_LOSE_USER_CNT: 5 },
  ],
};
const aRow = (p: Partial<RolePermRow>): RolePermRow => ({
  ROLE_ID: "A", OBJECT_ID: "o2", OBJECT_NM: "화면2", MENU_PATH: "", OBJ_BTN_PERM: "search,save,confirm", OBJ_POPUP_PERM: "itemPop", OBJ_READ_PERM: "search", BTN_PERM: "search", POPUP_PERM: "", DATA_PERM: null, ...p,
});

describe("합치기", () => {
  it("다 고르기 전엔 초안을 만들지 않고, 고른 만큼 사람 수를 합친다", () => {
    const part = new Map<string, MergeChoice>([["o1", "ADD"]]);
    expect(mergeReady(mergePlan, part)).toBe(false);
    expect(mergeDraft(EMPTY_DRAFT, mergePlan, part, new Map())).toBe(EMPTY_DRAFT);
    const all = new Map<string, MergeChoice>([["o1", "ADD"], ["o2", "DROP"]]);
    expect(mergeReady(mergePlan, all)).toBe(true);
    expect(mergeCounts(mergePlan, all)).toEqual({ gain: 4, lose: 5 });
    expect(mergeView(mergePlan, all)?.items.map((i) => [i.value, i.choice])).toEqual([["search,save", "ADD"], ["confirm · itemPop", "DROP"]]);
  });
  it("그룹마다 B 를 빼고(A 없으면 넣고), ADD 화면은 A 에 등록·UPD(합집합), B 는 사용 안 함+MERGE 표시", () => {
    const choice = new Map<string, MergeChoice>([["o1", "ADD"], ["o2", "ADD"]]);
    const d = mergeDraft(EMPTY_DRAFT, mergePlan, choice, toRolePermMap([aRow({})]));
    expect(lines(d)).toEqual([
      "GRP_ROLE|G1|B|DEL||",
      "GRP_ROLE|G2|B|DEL||",
      "GRP_ROLE|G2|A|ADD||",
      "ROLE_OBJ|A|o1|ADD|search,save|",
      "ROLE_OBJ|A|o2|UPD|search,confirm|",
      "ROLE|B||UPD||N|MERGE>A",
    ]);
    const drop = mergeDraft(EMPTY_DRAFT, mergePlan, new Map<string, MergeChoice>([["o1", "DROP"], ["o2", "DROP"]]), new Map());
    expect(lines(drop).some((l) => l.startsWith("ROLE_OBJ"))).toBe(false);
  });
});

const splitPlan: SplitPlanResult = {
  summary: [{ ROLE_ID: "X", SPLIT_TP: "FOLDER", GROUP_CNT: 2, USER_CNT: 9, BLOCK_CD: null, DATA_PERM_YN: "N", LOST_TOKENS: null }],
  parts: [
    { PART_NO: 1, SUGGEST_ID: "X_1", SUGGEST_NM: "조업 담당", ROLE_KIND_TP: "B", FOLDER_ID: "f1", FOLDER_PATH: "냉연 › 조업", REUSE_ROLE_ID: null, STANDARD_ROLE_ID: null },
    { PART_NO: 2, SUGGEST_ID: "X_2", SUGGEST_NM: "품질 담당", ROLE_KIND_TP: "B", FOLDER_ID: "f2", FOLDER_PATH: "냉연 › 품질", REUSE_ROLE_ID: "R_OLD", STANDARD_ROLE_ID: null },
  ],
  partPerms: [
    { PART_NO: 1, OBJECT_ID: "o1", OBJECT_NM: "화면1", BTN_PERM: "search,save", POPUP_PERM: "" },
    { PART_NO: 2, OBJECT_ID: "o2", OBJECT_NM: "화면2", BTN_PERM: "search", POPUP_PERM: "" },
  ],
  screens: [],
  groups: [{ ROLE_GROUP_ID: "G1" }, { ROLE_GROUP_ID: "G2" }],
};

describe("나누기", () => {
  it("새 부분만 만들고(다시 쓰는 부분은 줄 없음), 그룹마다 X 를 빼고 부분을 넣고, X 는 SPLIT 표시", () => {
    const inputs = splitPartInputs(splitPlan, "냉연 조업자");
    expect(inputs.map((p) => [p.roleId, p.reuse, p.roleDesc])).toEqual([["X_1", false, "냉연 조업자 에서 나눔 — 조업"], ["R_OLD", true, "냉연 조업자 에서 나눔 — 품질"]]);
    const d = splitDraft(EMPTY_DRAFT, splitPlan, inputs, new Map([["G2", ["R_OLD"]]]));
    expect(lines(d)).toEqual([
      "ROLE|X_1||ADD||",
      "ROLE_OBJ|X_1|o1|ADD|search,save|",
      "GRP_ROLE|G1|X|DEL||",
      "GRP_ROLE|G1|X_1|ADD||",
      "GRP_ROLE|G1|R_OLD|ADD||",
      "GRP_ROLE|G2|X|DEL||",
      "GRP_ROLE|G2|X_1|ADD||",
      "ROLE|X||UPD||N|SPLIT>X_1,R_OLD",
    ]);
    const blocked = { ...splitPlan, summary: [{ ...splitPlan.summary[0], BLOCK_CD: "LOSS" as const, LOST_TOKENS: "o3:save" }] };
    expect(splitDraft(EMPTY_DRAFT, blocked, inputs)).toBe(EMPTY_DRAFT);
    expect(splitView(blocked)?.block).toContain("o3:save");
    expect(screenPartsParam(new Map<string, 0 | 1 | 2>([["o1", 0], ["o2", 2]]))).toBe("o1:0,o2:2");
  });
  it("SAME 줄의 「다시 쓰기」 = 새 부분을 기존 역할로 바꾼다", () => {
    const d = splitDraft(EMPTY_DRAFT, splitPlan, splitPartInputs(splitPlan, "냉연").map((p) => ({ ...p, reuse: false, roleId: p.reuse ? "X_2" : p.roleId })));
    const out = reuseSplitPart(d, "X", "X_2", "R_EXIST");
    const l = lines(out);
    expect(l.some((x) => x.includes("|X_2|") && x.startsWith("ROLE"))).toBe(false);
    expect(l).toContain("GRP_ROLE|G1|R_EXIST|ADD||");
    expect(l.at(-1)).toBe("ROLE|X||UPD||N|SPLIT>X_1,R_EXIST");
    expect(reuseSplitPart(EMPTY_DRAFT, "X", "X_2", "R_EXIST")).toBe(EMPTY_DRAFT);
  });
});

describe("초안 겹침·없앤 역할 글", () => {
  it("역할을 고친 초안이 있으면 겹침(ROLE·ROLE_OBJ 대상, GRP_ROLE 의 역할)", () => {
    expect(touchesRoles(EMPTY_DRAFT, ["A"])).toBe(false);
    expect(touchesRoles(putChange(EMPTY_DRAFT, roleAddRow("A", { roleNm: "a", roleDesc: "열 글자 넘는 목적 글" })), ["A", "B"])).toBe(true);
    expect(touchesRoles(putChange(EMPTY_DRAFT, { TP: "GRP_ROLE", KEY1: "G", KEY2: "B", OP: "ADD", BTN_PERM: null, POPUP_PERM: null }), ["A", "B"])).toBe(true);
    expect(touchesRoles(putChange(EMPTY_DRAFT, { TP: "GRP_ROLE", KEY1: "A", KEY2: "Z", OP: "ADD", BTN_PERM: null, POPUP_PERM: null }), ["A"])).toBe(false);
  });
  it("retire 줄 글과 실패 이유", () => {
    const t = retireText({ ROLE_ID: "X", RETIRE_TP: "SPLIT", INTO_ROLE_IDS: "X_1,X_2", GROUP_CNT: 2, GAIN_USER_CNT: 0, LOSE_USER_CNT: 1, FAIL_CD: "LOSS" }, (id) => `[${id}]`);
    expect(t.text).toBe("[X] → [X_1], [X_2] 로 나눔 · 그룹 2 · 얻는 사람 0 · 잃는 사람 1");
    expect(t.fail).toContain("잃는 사람");
  });
});

describe("계획 api", () => {
  it("실연결: 새 action 2개를 params 로 보내고 블록을 풀어 준다", async () => {
    const sent: { url: string; params: unknown }[] = [];
    const api = createPermBenchApi((async (url: string, init: { body: string }) => {
      sent.push({ url, params: JSON.parse(init.body).params });
      return new Response(JSON.stringify({ meta: { success: true }, data: { result: { summary: [{ KEEP_ROLE_ID: "A" }], groups: [], onlyRetire: [], parts: [], partPerms: [], screens: [] } } }));
    }) as unknown as typeof fetch);
    expect((await api.searchMergePlan({ keepRoleId: "A", retireRoleId: "B" })).summary[0].KEEP_ROLE_ID).toBe("A");
    await api.searchSplitPlan({ roleId: "X", splitTp: "SCREEN", screenParts: "o1:1" });
    expect(sent.map((s) => [s.url.split("/").pop(), s.params])).toEqual([
      ["searchMergePlan", { keepRoleId: "A", retireRoleId: "B" }],
      ["searchSplitPlan", { roleId: "X", splitTp: "SCREEN", screenParts: "o1:1" }],
    ]);
  });
  it("가짜 API: 폴더별 나누기 계획과 합치기 계획이 모양대로 나오고, SYSADMIN 은 거절한다", async () => {
    const api = createMockPermBenchApi();
    const sp = await api.searchSplitPlan({ roleId: "ROLE_CR_OPERATOR", splitTp: "READEDIT" });
    expect(sp.summary[0]).toMatchObject({ ROLE_ID: "ROLE_CR_OPERATOR", SPLIT_TP: "READEDIT" });
    expect(sp.parts.length).toBeGreaterThan(0);
    const mp = await api.searchMergePlan({ keepRoleId: "ROLE_GL_OPERATOR", retireRoleId: "ROLE_CR_OPERATOR" });
    expect(mp.summary[0]).toMatchObject({ KEEP_ROLE_ID: "ROLE_GL_OPERATOR", RETIRE_ROLE_ID: "ROLE_CR_OPERATOR" });
    await expect(api.searchMergePlan({ keepRoleId: "SYSADMIN", retireRoleId: "ROLE_CR_OPERATOR" })).rejects.toMatchObject({ code: "PERM_FORBIDDEN" });
  });
});
