import { describe, expect, it } from "vitest";
import { toRolePermMap } from "../commPermBench/model";
import type { MergePlanResult } from "../commPermBench/types";
import { runCleanSave } from "./clean-flow";
import { APPLIED, KEEP_PERMS, MERGE_PLAN, MERGE_PLAN_NO_ONLY, PREVIEW, PREVIEW_LOSE, ROLE_A, ROLE_B, createFakeRoleCleanApi, needConfirmError } from "./clean.fixture";
import { mergeChanges } from "./clean-change";
import { groupListText, mergeEffect, mergeSaveState } from "./merge-flow";

const keepPerms = toRolePermMap(KEEP_PERMS);
const REASON = "분기 정리 — 같은 업무 역할 통합";
const input = (changes = mergeChanges(MERGE_PLAN, "ADD", keepPerms)!) => ({ kind: "MERGE" as const, targetRoleId: ROLE_B, reason: REASON, changes });

describe("mergeSaveState", () => {
  it("한쪽에만 있던 권한이 있으면 고르기 전까지 저장 못 한다", () => {
    const s = mergeSaveState(MERGE_PLAN, null, keepPerms, REASON, 1000);
    expect(s.rows).toBeNull();
    expect(s.needChoice).toBe(true);
    expect(s.why).toContain("고르세요");
  });
  it("고르면 저장 가능", () => {
    expect(mergeSaveState(MERGE_PLAN, "DROP", keepPerms, REASON, 1000)).toMatchObject({ why: null });
    expect(mergeSaveState(MERGE_PLAN, "ADD", keepPerms, REASON, 1000).rows).not.toBeNull();
  });
  it("한쪽에만 있던 권한이 없으면 안 골라도 된다", () => {
    const s = mergeSaveState(MERGE_PLAN_NO_ONLY, null, keepPerms, REASON, 1000);
    expect(s.needChoice).toBe(false);
    expect(s.rows).not.toBeNull();
  });
  it("사유가 짧으면 막는다", () => {
    expect(mergeSaveState(MERGE_PLAN, "ADD", keepPerms, "짧음", 1000).rows).toBeNull();
  });
  it("DATA_PERM 이면 고르고 사유를 써도 막는다", () => {
    const plan: MergePlanResult = { ...MERGE_PLAN, summary: [{ ...MERGE_PLAN.summary[0], DATA_PERM_YN: "Y" }] };
    const s = mergeSaveState(plan, "ADD", keepPerms, REASON, 1000);
    expect(s.dataPerm).toBe(true);
    expect(s.rows).toBeNull();
  });
});

describe("mergeEffect · groupListText", () => {
  it("넣기 = 늘어나는 사람, 버림 = 줄어드는 사람, 안 골랐으면 null", () => {
    expect(mergeEffect(MERGE_PLAN, "ADD")).toEqual({ gain: 12, lose: 0 });
    expect(mergeEffect(MERGE_PLAN, "DROP")).toEqual({ gain: 0, lose: 3 });
    expect(mergeEffect(MERGE_PLAN, null)).toBeNull();
  });
  it("그룹이 많으면 줄인다", () => {
    expect(groupListText(["a", "b"])).toBe("a, b");
    expect(groupListText(["a", "b", "c", "d", "e", "f"])).toBe("a, b, c, d 외 2개");
  });
});

describe("합치기 저장 흐름", () => {
  it("잃는 사람이 없으면 미리보기(Y) 뒤 바로 저장(N)한다", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW });
    const r = await runCleanSave(api, input(), { confirmed: false, preview: null });
    expect(r).toEqual({ type: "done", applyId: APPLIED.APPLY_ID });
    const calls = api.calls.filter((c) => c.action === "applyRoleClean").map((c) => c.arg as { kind: string; targetRoleId: string; previewYn: string; confirmLoss: string });
    expect(calls.map((c) => c.previewYn)).toEqual(["Y", "N"]);
    expect(calls.every((c) => c.kind === "MERGE" && c.targetRoleId === ROLE_B)).toBe(true);
    expect(calls[1].confirmLoss).toBe("N");
  });
  it("잃는 사람이 있으면 저장 전에 멈추고 확인을 요구한다", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW_LOSE });
    const r = await runCleanSave(api, input(), { confirmed: false, preview: null });
    expect(r).toMatchObject({ type: "confirm", message: "3명의 권한이 줄어듭니다." });
    expect(api.calls.map((c) => (c.arg as { previewYn?: string }).previewYn)).toEqual(["Y"]);
  });
  it("확인한 뒤에는 confirmLoss Y 로 저장한다", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW_LOSE });
    const first = await runCleanSave(api, input(), { confirmed: false, preview: null });
    if (first.type !== "confirm") throw new Error("confirm 이어야 함");
    const r = await runCleanSave(api, input(), { confirmed: true, preview: first.preview });
    expect(r.type).toBe("done");
    const last = api.calls[api.calls.length - 1].arg as { previewYn: string; confirmLoss: string };
    expect(last).toMatchObject({ previewYn: "N", confirmLoss: "Y" });
    expect(api.calls.filter((c) => (c.arg as { previewYn?: string }).previewYn === "Y")).toHaveLength(1);
  });
  it("저장 중 PERM_NEED_CONFIRM 이 오면 확인 단계로 간다", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW, applyError: needConfirmError(5) });
    const r = await runCleanSave(api, input(), { confirmed: false, preview: null });
    expect(r).toMatchObject({ type: "confirm", message: "받는 사람 5명이 권한을 잃습니다." });
  });
  it("없앨 역할 검사에서 막히면 저장하지 않는다", async () => {
    const blocked = { ...PREVIEW, retire: [{ ...PREVIEW.retire![0], FAIL_CD: "GROUP_LEFT" as const }] };
    const api = createFakeRoleCleanApi({ preview: blocked });
    const r = await runCleanSave(api, input(), { confirmed: false, preview: null });
    expect(r.type).toBe("blocked");
    expect(api.calls.map((c) => (c.arg as { previewYn?: string }).previewYn)).toEqual(["Y"]);
  });
  it("다른 오류는 error 로 돌려준다", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW, applyError: new Error("PERM_BUSY: 다른 적용 중") });
    const r = await runCleanSave(api, input(), { confirmed: false, preview: null });
    expect(r.type).toBe("error");
  });
});

describe("합치기 계획 읽기", () => {
  it("남길 역할 퍼미션은 CUR 로 남길 역할만 읽는다(가짜 api 확인)", async () => {
    const api = createFakeRoleCleanApi();
    await api.searchRolePerms({ roleIds: [ROLE_A], source: "CUR" });
    expect(api.calls[0]).toEqual({ action: "searchRolePerms", arg: { roleIds: [ROLE_A], source: "CUR" } });
  });
});
