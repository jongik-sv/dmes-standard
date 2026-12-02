import { describe, expect, it } from "vitest";
import { runCleanSave } from "./clean-flow";
import { offChanges, reasonError } from "./clean-change";
import { APPLIED, PREVIEW, PREVIEW_LOSE, ROLE_B, createFakeRoleCleanApi, needConfirmError } from "./clean.fixture";

const input = { kind: "OFF" as const, targetRoleId: ROLE_B, reason: "같은 권한 역할이 있고 쓰는 사람 없음", changes: offChanges(ROLE_B) };
const args = (api: ReturnType<typeof createFakeRoleCleanApi>) => api.calls.filter((c) => c.action === "applyRoleClean").map((c) => c.arg as { kind: string; targetRoleId: string; previewYn: string; confirmLoss: string });

describe("사용 안 함 저장 흐름", () => {
  it("사유가 5자 미만이면 오류", () => {
    expect(reasonError("짧음", 1000)).not.toBeNull();
    expect(reasonError("같은 권한 역할이 있음", 1000)).toBeNull();
  });
  it("잃는 사람이 없으면 미리보기 뒤 바로 저장", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW });
    expect(await runCleanSave(api, input, { confirmed: false, preview: null })).toEqual({ type: "done", applyId: APPLIED.APPLY_ID });
    const a = args(api);
    expect(a.map((c) => c.previewYn)).toEqual(["Y", "N"]);
    expect(a.every((c) => c.kind === "OFF" && c.targetRoleId === ROLE_B)).toBe(true);
  });
  it("잃는 사람이 있으면 한 번 더 확인한 뒤 confirmLoss Y 로 저장", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW_LOSE });
    const first = await runCleanSave(api, input, { confirmed: false, preview: null });
    expect(first.type).toBe("confirm");
    expect(args(api).map((c) => c.previewYn)).toEqual(["Y"]);
    if (first.type !== "confirm") return;
    expect((await runCleanSave(api, input, { confirmed: true, preview: first.preview })).type).toBe("done");
    expect(args(api).map((c) => `${c.previewYn}${c.confirmLoss}`)).toEqual(["YN", "NY"]);
  });
  it("저장 중 PERM_NEED_CONFIRM 이면 같은 확인 단계로 간다", async () => {
    const api = createFakeRoleCleanApi({ preview: PREVIEW, applyError: needConfirmError(2) });
    expect((await runCleanSave(api, input, { confirmed: false, preview: null })).type).toBe("confirm");
  });
});
