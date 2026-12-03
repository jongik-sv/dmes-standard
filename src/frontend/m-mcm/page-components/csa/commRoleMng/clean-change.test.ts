import { describe, expect, it } from "vitest";
import { toRolePermMap } from "../commPermBench/model";
import { splitPartInputs } from "../commPermBench/clean";
import { PermApplyError } from "../commPermBench/types";
import { cleanErrorText, createRoleCleanApi, roleMngFetch } from "./clean-api";
import { groupLabel, mergeChanges, offChanges, reasonError, reasonRoom, reusePart, reuseSplitRows, screenPartsOf, splitChanges } from "./clean-change";
import { KEEP_PERMS, MERGE_PLAN, MERGE_PLAN_NO_ONLY, PREVIEW, ROLE_A, ROLE_B, SPLIT_FOLDER, SPLIT_PLUS, needConfirmError } from "./clean.fixture";

const keepPerms = toRolePermMap(KEEP_PERMS);

describe("mergeChanges", () => {
  it("한쪽에만 있던 권한을 안 골랐으면 null", () => {
    expect(mergeChanges(MERGE_PLAN, null, keepPerms)).toBeNull();
  });
  it("넣기 = 그룹 교체 + ROLE_OBJ 더함 + 없앨 역할 MERGE 한 줄", () => {
    const rows = mergeChanges(MERGE_PLAN, "ADD", keepPerms)!;
    const role = rows.filter((r) => r.TP === "ROLE");
    expect(role).toHaveLength(1);
    expect(role[0]).toMatchObject({ KEY1: ROLE_B, OP: "UPD", USE_TP: "N", RETIRE_TP: "MERGE", INTO_ROLE_IDS: ROLE_A });
    expect(rows.filter((r) => r.TP === "GRP_ROLE" && r.OP === "DEL")).toHaveLength(2);
    // A 를 아직 안 가진 그룹 1개만 A 를 더한다
    expect(rows.filter((r) => r.TP === "GRP_ROLE" && r.OP === "ADD").map((r) => r.KEY1)).toEqual(["RG_QC_SUB"]);
    expect(rows.find((r) => r.TP === "ROLE_OBJ")).toMatchObject({ KEY1: ROLE_A, KEY2: "qcm0004", OP: "ADD" });
  });
  it("버림 = ROLE_OBJ 줄 없음", () => {
    const rows = mergeChanges(MERGE_PLAN, "DROP", keepPerms)!;
    expect(rows.some((r) => r.TP === "ROLE_OBJ")).toBe(false);
  });
  it("한쪽에만 있던 권한이 없으면 안 골라도 된다", () => {
    expect(mergeChanges(MERGE_PLAN_NO_ONLY, null, keepPerms)).not.toBeNull();
  });
});

describe("offChanges", () => {
  it("한 줄 · RETIRE_TP 없음", () => {
    const rows = offChanges(ROLE_B);
    expect(rows).toEqual([{ TP: "ROLE", KEY1: ROLE_B, KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null, USE_TP: "N" }]);
    expect(rows[0].RETIRE_TP).toBeUndefined();
  });
});

describe("splitChanges", () => {
  it("새 조각은 ROLE ADD, 다시 쓰는 조각은 ROLE ADD 없음, 나눈 역할은 SPLIT", () => {
    const parts = splitPartInputs(SPLIT_FOLDER, "품질 조회");
    const rows = splitChanges(SPLIT_FOLDER, parts)!;
    expect(rows.filter((r) => r.TP === "ROLE" && r.OP === "ADD").map((r) => r.KEY1)).toEqual(["ROLE_QC_VIEW_F1"]);
    const retire = rows.find((r) => r.TP === "ROLE" && r.OP === "UPD")!;
    expect(retire).toMatchObject({ KEY1: ROLE_A, RETIRE_TP: "SPLIT", USE_TP: "N", INTO_ROLE_IDS: "ROLE_QC_VIEW_F1,ROLE_QC_EXTRA" });
  });
  it("조각을 기존 역할로 바꿔 쓰면(reusePart) 그 조각의 ROLE ADD 가 사라진다", () => {
    const parts = splitPartInputs(SPLIT_PLUS, "품질 조회");
    const swapped = parts.map((p, i) => (i === 1 ? reusePart(p, "ROLE_QC_EXTRA") : p));
    const rows = splitChanges(SPLIT_PLUS, swapped)!;
    expect(rows.some((r) => r.TP === "ROLE" && r.OP === "ADD")).toBe(false);
  });
  it("reuseSplitRows = 만든 줄에서 새 조각을 기존 역할로 바꾼다", () => {
    const rows = splitChanges(SPLIT_PLUS, splitPartInputs(SPLIT_PLUS, "품질 조회"))!;
    const out = reuseSplitRows(rows, ROLE_A, "ROLE_QC_VIEW_ADD", "ROLE_QC_EXTRA");
    expect(out.some((r) => r.TP === "ROLE" && r.KEY1 === "ROLE_QC_VIEW_ADD")).toBe(false);
    expect(out.find((r) => r.TP === "ROLE" && r.KEY1 === ROLE_A)?.INTO_ROLE_IDS).toContain("ROLE_QC_EXTRA");
  });
});

describe("screenPartsOf", () => {
  it("고른 화면 = 1, 나머지 = 0", () => {
    expect(screenPartsOf(["b"], ["a", "b", "c"])).toBe("a:0,b:1,c:0");
  });
});

describe("사유", () => {
  it("5자 미만 · 최대 초과를 막는다", () => {
    expect(reasonError("짧다")).not.toBeNull();
    expect(reasonError("다섯 글자요")).toBeNull();
    expect(reasonError("가".repeat(11), 10)).not.toBeNull();
  });
  it("미리보기의 비슷함 줄이 있으면 최대 글자 수가 줄어든다", () => {
    expect(reasonRoom([])).toBeGreaterThan(reasonRoom(PREVIEW.similar));
    expect(reasonRoom(undefined)).toBeLessThanOrEqual(1000);
  });
});

describe("cleanErrorText", () => {
  it("PERM_NEED_CONFIRM = 잃는 사람 수를 돌려준다", () => {
    const r = cleanErrorText(needConfirmError(3));
    expect(r.needConfirm).toBe(3);
    expect(r.message).toContain("3");
  });
  it("작업대에 없는 역할 관리 코드는 글로 바꾼다", () => {
    expect(cleanErrorText(new Error("PERM_CLEAN_REASON: 사유 짧음")).message).toContain("사유");
    expect(cleanErrorText(new Error("PERM_SYSADMIN: SYSADMIN")).needConfirm).toBeNull();
  });
  it("작업대 코드는 작업대 글을 쓴다", () => {
    expect(cleanErrorText(new PermApplyError("PERM_SPLIT_LOSS", "role:R")).message).toContain("나누면");
  });
});

describe("createRoleCleanApi", () => {
  const ok = (data: unknown, grids?: unknown) => new Response(JSON.stringify({ meta: { success: true }, data, grids }), { status: 200 });

  it("roleMngFetch = URL · menuId 를 commRoleMng 로 바꾼다", async () => {
    let seen: { url: string; body: string } | null = null;
    const base = (async (u: RequestInfo | URL, init?: RequestInit) => {
      seen = { url: String(u), body: String(init?.body) };
      return ok({});
    }) as typeof fetch;
    await roleMngFetch(base)("/api/mcm/oasis/commPermBench/searchMergePlan", { method: "POST", body: '{"meta":{"menuId":"commPermBench"},"params":{}}' });
    expect(seen!.url).toBe("/api/mcm/oasis/commRoleMng/searchMergePlan");
    expect(seen!.body).toContain('"menuId":"commRoleMng"');
  });

  it("별칭 읽기는 commRoleMng 로 간다", async () => {
    const urls: string[] = [];
    const api = createRoleCleanApi((async (u: RequestInfo | URL) => {
      urls.push(String(u));
      return ok({ result: { summary: [], groups: [], onlyRetire: [] } });
    }) as typeof fetch);
    await api.searchMergePlan({ keepRoleId: "A", retireRoleId: "B" });
    expect(urls).toEqual(["/api/mcm/oasis/commRoleMng/searchMergePlan"]);
  });

  it("applyRoleClean 미리보기 · 저장 응답을 가른다", async () => {
    const bodies: Record<string, unknown>[] = [];
    const api = createRoleCleanApi((async (_u: RequestInfo | URL, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body)) as { params: { previewYn: string }; grids: unknown };
      bodies.push(b);
      return b.params.previewYn === "Y"
        ? ok({}, { summary: { rows: [{ GAIN_USER_CNT: 1, LOSE_USER_CNT: 2, SCREEN_CNT: 3 }] }, impacts: { rows: [] }, similar: { rows: [] }, retire: { rows: [] } })
        : ok({}, { result: { rows: [{ APPLY_ID: "AP1", CHANGE_CNT: 4 }] } });
    }) as typeof fetch);
    const base = { kind: "OFF", targetRoleId: "R", reason: "사유 다섯자", confirmLoss: "N", changes: offChanges("R") } as const;
    const pv = await api.applyRoleClean({ ...base, previewYn: "Y" });
    expect(pv.summary[0].LOSE_USER_CNT).toBe(2);
    const ap = await api.applyRoleClean({ ...base, previewYn: "N" });
    expect(ap).toEqual({ APPLY_ID: "AP1", CHANGE_CNT: 4 });
    expect(bodies[0]).toMatchObject({ meta: { menuId: "commRoleMng" }, params: { kind: "OFF", targetRoleId: "R" }, grids: { changes: { rows: [{ TP: "ROLE", KEY1: "R" }] } } });
  });

  it("서버 실응답 모양(S5): 미리보기 = data.result.{summary,impacts,similar,retire}, 적용 = data.result.result[]", async () => {
    const api = createRoleCleanApi((async (_u: RequestInfo | URL, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body)) as { params: { previewYn: string } };
      return b.params.previewYn === "Y"
        ? ok({ result: { summary: [{ GAIN_USER_CNT: 0, LOSE_USER_CNT: 3, SCREEN_CNT: 1 }], impacts: [], similar: [], retire: [{ ROLE_ID: "R" }], newAddon: [], groupSame: [], roleWarn: [] } })
        : ok({ result: { result: [{ APPLY_ID: "PA1", CHANGE_CNT: 2 }] } });
    }) as typeof fetch);
    const base = { kind: "OFF", targetRoleId: "R", reason: "사유 다섯자", confirmLoss: "N", changes: offChanges("R") } as const;
    const pv = await api.applyRoleClean({ ...base, previewYn: "Y" });
    expect(pv.summary[0].LOSE_USER_CNT).toBe(3);
    expect(pv.retire).toHaveLength(1);
    expect(await api.applyRoleClean({ ...base, previewYn: "N" })).toEqual({ APPLY_ID: "PA1", CHANGE_CNT: 2 });
  });
});

describe("groupLabel", () => {
  it("이름이 있으면 이름, 없거나 빈 값이면 ID", () => {
    expect(groupLabel({ ROLE_GROUP_ID: "RG_QC", ROLE_GROUP_NM: "품질 그룹" })).toBe("품질 그룹");
    expect(groupLabel({ ROLE_GROUP_ID: "RG_QC", ROLE_GROUP_NM: " " })).toBe("RG_QC");
    expect(groupLabel({ ROLE_GROUP_ID: "RG_QC" })).toBe("RG_QC");
  });
});
