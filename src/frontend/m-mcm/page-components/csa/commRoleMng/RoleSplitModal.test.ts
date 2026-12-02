import { describe, expect, it } from "vitest";
import { checkSplitParts } from "../commPermBench/clean";
import type { ApplyRoleCleanParams } from "./clean-api";
import { reasonError, reasonRoom, splitChanges } from "./clean-change";
import {
  APPLIED,
  createFakeRoleCleanApi,
  needConfirmError,
  PREVIEW,
  PREVIEW_LOSE,
  PREVIEW_SAME,
  ROLE_A,
  SPLIT_FOLDER,
  SPLIT_PLUS,
  SPLIT_SCREEN,
} from "./clean.fixture";
import {
  dupPartIds,
  loadSplitPlan,
  partDups,
  partInputs,
  planBlockText,
  PREVIEW_REASON,
  previewSplit,
  runSplitSave,
  saveBlockText,
  splitMethods,
  usableTp,
  type SplitSaveState,
} from "./split-flow";

const ALL = ["qcm0001", "qcm0002", "qcm0003"];
const ctx = { pickedObjectIds: ["qcm0002"], plusBaseRoleId: "ROLE_QC_WIDE", screenIds: ALL, folderCnt: 2 };
const byValue = (ms: ReturnType<typeof splitMethods>) => Object.fromEntries(ms.map((m) => [m.value, m]));
const applyCalls = (api: ReturnType<typeof createFakeRoleCleanApi>) =>
  api.calls.filter((c) => c.action === "applyRoleClean").map((c) => c.arg as ApplyRoleCleanParams);

describe("나누기 방법(A11)", () => {
  it("방법은 FOLDER · SCREEN · PLUS 셋, READEDIT 없음", () => {
    const ms = splitMethods(ctx);
    expect(ms.map((m) => m.value)).toEqual(["FOLDER", "SCREEN", "PLUS"]);
    expect(ms.map((m) => m.label)).toEqual(["폴더별 (2곳)", "고른 화면 (1개)", "기존 역할 + 나머지"]);
    expect(ms.every((m) => !m.disabled)).toBe(true);
  });
  it("고른 화면이 0개 · 전부면 SCREEN 흐리게, 기존 역할이 없으면 PLUS 흐리게", () => {
    expect(byValue(splitMethods({ ...ctx, pickedObjectIds: [] })).SCREEN.disabled).toBe(true);
    expect(byValue(splitMethods({ ...ctx, pickedObjectIds: ALL })).SCREEN.disabled).toBe(true);
    const noPlus = byValue(splitMethods({ ...ctx, plusBaseRoleId: null }));
    expect(noPlus.PLUS.disabled).toBe(true);
    expect(noPlus.PLUS.reason).not.toBeNull();
  });
  it("처음 방법을 못 쓰면 앞에서부터 쓸 수 있는 방법", () => {
    expect(usableTp("PLUS", splitMethods({ ...ctx, plusBaseRoleId: null }))).toBe("FOLDER");
    expect(usableTp("SCREEN", splitMethods({ ...ctx, pickedObjectIds: [] }))).toBe("FOLDER");
    expect(usableTp("PLUS", splitMethods(ctx))).toBe("PLUS");
  });
});

describe("계획 읽기", () => {
  it("SCREEN = screenParts \"\" 로 화면 목록을 받고, 고른 화면 1 · 나머지 0 으로 다시 읽는다", async () => {
    const api = createFakeRoleCleanApi();
    const r = await loadSplitPlan(api, ROLE_A, "SCREEN", ["qcm0002"]);
    expect(api.calls.map((c) => c.arg)).toEqual([
      { roleId: ROLE_A, splitTp: "SCREEN", screenParts: "" },
      { roleId: ROLE_A, splitTp: "SCREEN", screenParts: "qcm0001:0,qcm0002:1,qcm0003:0" },
    ]);
    expect(r.plan).toBe(SPLIT_SCREEN);
    expect(r.screenUnusable).toBe(false);
    expect(planBlockText(r.plan)).toBeNull();
  });
  it("SCREEN 인데 전부 골랐으면 두 번째로 읽지 않는다", async () => {
    const api = createFakeRoleCleanApi();
    const r = await loadSplitPlan(api, ROLE_A, "SCREEN", ALL);
    expect(api.calls).toHaveLength(1);
    expect(r.screenUnusable).toBe(true);
  });
  it("FOLDER = 한 번, 조각 2개 미만이면 막힘 글", async () => {
    const api = createFakeRoleCleanApi();
    const r = await loadSplitPlan(api, ROLE_A, "FOLDER", []);
    expect(api.calls.map((c) => c.arg)).toEqual([{ roleId: ROLE_A, splitTp: "FOLDER" }]);
    expect(planBlockText({ ...r.plan, parts: r.plan.parts.slice(0, 1) })).not.toBeNull();
  });
});

describe("중복 확인", () => {
  it("SAME 미리보기 줄 → 「기존 역할 쓰기」로 바꾸면 그 조각의 ROLE ADD 가 사라진다", () => {
    const nos = SPLIT_FOLDER.parts.map((p) => p.PART_NO);
    const inputs = partInputs(SPLIT_FOLDER, "품질 조회", {}, {});
    const dups = partDups(inputs, PREVIEW_SAME.similar!, {}, nos);
    expect(dups[0]).toEqual({ kind: "same", simRoleId: "ROLE_QC_WIDE" });
    expect(dups[1]).toMatchObject({ kind: "reuse", byUser: false });
    expect(splitChanges(SPLIT_FOLDER, inputs)!.some((r) => r.TP === "ROLE" && r.OP === "ADD")).toBe(true);

    const swapped = partInputs(SPLIT_FOLDER, "품질 조회", {}, { 1: "ROLE_QC_WIDE" });
    expect(partDups(swapped, PREVIEW_SAME.similar!, { 1: "ROLE_QC_WIDE" }, nos)[0]).toMatchObject({ kind: "reuse", byUser: true });
    const rows = splitChanges(SPLIT_FOLDER, swapped)!;
    expect(rows.some((r) => r.TP === "ROLE" && r.OP === "ADD")).toBe(false);
    expect(rows.find((r) => r.TP === "ROLE" && r.KEY1 === ROLE_A)?.INTO_ROLE_IDS).toBe("ROLE_QC_WIDE,ROLE_QC_EXTRA");
  });
  it("90% 이상 = 경고 칩(막지 않음), 같음 = 저장 막음", () => {
    const nos = SPLIT_FOLDER.parts.map((p) => p.PART_NO);
    const inputs = partInputs(SPLIT_FOLDER, "품질 조회", {}, {});
    expect(partDups(inputs, PREVIEW.similar!, {}, nos)[0]).toEqual({ kind: "warn", simRoleId: "ROLE_QC_WIDE", pct: 92 });
    const st = (similar = PREVIEW.similar!): SplitSaveState => ({
      planBlock: null,
      partCnt: 2,
      checks: checkSplitParts(inputs, new Set<string>()),
      dupIds: dupPartIds(inputs),
      dups: partDups(inputs, similar, {}, nos),
      reasonErr: null,
      retireFails: 0,
      busy: false,
    });
    expect(saveBlockText(st())).toBeNull();
    expect(saveBlockText(st(PREVIEW_SAME.similar!))).toContain("기존 역할 쓰기");
  });
  it("두 조각이 같은 역할을 가리키면 막는다", () => {
    const inputs = partInputs(SPLIT_FOLDER, "품질 조회", {}, { 1: "ROLE_QC_EXTRA" });
    expect(dupPartIds(inputs)).toEqual(["ROLE_QC_EXTRA"]);
  });
  it("고친 값은 조각 번호로 붙고, 이미 있는 ID 는 오류", () => {
    const inputs = partInputs(SPLIT_PLUS, "품질 조회", { 2: { roleId: "ROLE_MES_ALL" } }, {});
    expect(inputs[1].roleId).toBe("ROLE_MES_ALL");
    expect(checkSplitParts(inputs, new Set(["ROLE_MES_ALL"]))[1].roleId).toBeTruthy();
  });
});

describe("사유 · 저장", () => {
  it("사유가 room 보다 길면 막는다", () => {
    const room = reasonRoom(PREVIEW.similar);
    expect(reasonError("가".repeat(room + 1), room)).not.toBeNull();
    expect(reasonError("가".repeat(room), room)).toBeNull();
  });
  it("미리보기는 미리보기용 사유, 저장은 진짜 사유로 미리보기 → 저장(kind SPLIT · targetRoleId)", async () => {
    const api = createFakeRoleCleanApi();
    const changes = splitChanges(SPLIT_FOLDER, partInputs(SPLIT_FOLDER, "품질 조회", {}, {}))!;
    await previewSplit(api, ROLE_A, changes);
    const out = await runSplitSave(api, { roleId: ROLE_A, reason: "  폴더별 역할로 정리  ", changes }, false);
    expect(out).toEqual({ type: "done", applyId: APPLIED.APPLY_ID });
    const calls = applyCalls(api);
    expect(calls.map((c) => [c.previewYn, c.reason, c.confirmLoss])).toEqual([
      ["Y", PREVIEW_REASON, "N"],
      ["Y", "폴더별 역할로 정리", "N"],
      ["N", "폴더별 역할로 정리", "N"],
    ]);
    expect(calls.every((c) => c.kind === "SPLIT" && c.targetRoleId === ROLE_A && c.changes === changes)).toBe(true);
  });
  it("미리보기 잃는 사람 > 0 → 확인 단계, 확인 뒤 confirmLoss Y", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW_LOSE });
    const changes = splitChanges(SPLIT_FOLDER, partInputs(SPLIT_FOLDER, "품질 조회", {}, {}))!;
    const first = await runSplitSave(api, { roleId: ROLE_A, reason: "폴더별 정리", changes }, false);
    expect(first).toMatchObject({ type: "confirm", lose: 3 });
    expect(applyCalls(api).map((c) => c.previewYn)).toEqual(["Y"]);
    const second = await runSplitSave(api, { roleId: ROLE_A, reason: "폴더별 정리", changes }, true);
    expect(second.type).toBe("done");
    expect(applyCalls(api).at(-1)).toMatchObject({ previewYn: "N", confirmLoss: "Y" });
  });
  it("저장 중 PERM_NEED_CONFIRM → 확인 단계, 다시 누르면 confirmLoss Y", async () => {
    const api = createFakeRoleCleanApi({ applyError: (p) => (p.confirmLoss === "Y" ? undefined : needConfirmError(4)) });
    const changes = splitChanges(SPLIT_FOLDER, partInputs(SPLIT_FOLDER, "품질 조회", {}, {}))!;
    const first = await runSplitSave(api, { roleId: ROLE_A, reason: "폴더별 정리", changes }, false);
    expect(first).toMatchObject({ type: "confirm", lose: 4 });
    const second = await runSplitSave(api, { roleId: ROLE_A, reason: "폴더별 정리", changes }, true);
    expect(second).toEqual({ type: "done", applyId: APPLIED.APPLY_ID });
    expect(applyCalls(api).map((c) => [c.previewYn, c.confirmLoss])).toEqual([
      ["Y", "N"],
      ["N", "N"],
      ["N", "Y"],
    ]);
  });
  it("없앨 역할 검사 실패 → blocked, 그 밖 오류 → 글", async () => {
    const failPreview = { ...PREVIEW, retire: [{ ...PREVIEW.retire![0], FAIL_CD: "GROUP_LEFT" as const }] };
    const api = createFakeRoleCleanApi({ preview: failPreview });
    const changes = splitChanges(SPLIT_FOLDER, partInputs(SPLIT_FOLDER, "품질 조회", {}, {}))!;
    expect((await runSplitSave(api, { roleId: ROLE_A, reason: "폴더별 정리", changes }, false)).type).toBe("blocked");
    const api2 = createFakeRoleCleanApi({ applyError: new Error("PERM_CLEAN_REASON: 짧음") });
    const out = await runSplitSave(api2, { roleId: ROLE_A, reason: "폴더별 정리", changes }, false);
    expect(out.type).toBe("error");
  });
});
