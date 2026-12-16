/** role-dedup 2단계 F2a — 계약 타입·초안 모델·새 역할 합치기·이름 규칙·이력 이름표. */
import { describe, expect, it } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import {
  historyTpLabel, historyUserCnt, historyValText, newRoleIds, overlayBench, parseChangesJson, permSourceOf, putChange, rebaseDraft,
  roleAddRow, roleGroupAddRow, userGrpEndRow, changeText, draftRows, EMPTY_DRAFT,
} from "./draft";
import { indexBench } from "./model";
import { addMonthsYmd, descError, endDateError, idError, idTaken, nameWarn } from "./roleRules";
import { fromDraftChange, toDraftChange } from "./types";
import { createPermBenchApi } from "./api";
import { benchErrorText } from "./draft";
import { PermApplyError } from "./types";

const names = { user: (i: string) => `U${i}`, group: (i: string) => `G${i}`, role: (i: string) => `R${i}`, object: (i: string) => i };

describe("PermChange attrs 왕복", () => {
  it("평평한 칸 ↔ attrs, 옛 초안(attrs 없음)은 {} 로 읽고 ROLE 의 빈 KEY2 를 받는다", () => {
    const row = roleAddRow("R_NEW", { roleNm: "새 역할", roleDesc: "목적을 열 자 넘게 적음" });
    const dc = toDraftChange(row);
    expect(dc.attrs).toEqual({ roleNm: "새 역할", roleDesc: "목적을 열 자 넘게 적음" });
    expect(fromDraftChange(dc)).toEqual(row);
    // 빈 글 endDate(상시로 되돌림)도 값으로 남는다
    expect(toDraftChange(userGrpEndRow("u", "g", "", "복귀")).attrs).toEqual({ endDate: "", periodRsn: "복귀" });
    const json = JSON.stringify([dc, { tp: "GRP_ROLE", key1: "g", key2: "r", op: "ADD", btnPerm: null, popupPerm: null }]);
    const m = parseChangesJson(json);
    expect(m.size).toBe(2);
    expect(m.get("ROLE|R_NEW|")?.ROLE_NM).toBe("새 역할");
    expect(() => parseChangesJson(JSON.stringify([{ tp: "GRP_ROLE", key1: "g", key2: "", op: "ADD" }]))).toThrow();
  });
});

describe("새 역할·그룹 합치기", () => {
  const base = indexBench({
    users: [], userGroups: [], groupRoles: [],
    groups: [{ ROLE_GROUP_ID: "G1", ROLE_GROUP_NM: "g", USE_TP: "Y", USER_CNT: 0 }],
    roles: [{ ROLE_ID: "R1", ROLE_NM: "r", USE_TP: "Y", GROUP_CNT: 0, USER_CNT: 0, PERM_CNT: 0 }],
  });
  it("ROLE ADD·ROLEGROUP ADD 가 「새」 줄로 합쳐지고 새 역할만 DRAFT 로 조회한다", () => {
    let d = putChange(EMPTY_DRAFT, roleAddRow("R2", { roleNm: "추가", roleDesc: "열 자 이상의 목적 글" }));
    d = putChange(d, roleGroupAddRow("G2", { roleGroupNm: "새 그룹" }));
    d = putChange(d, userGrpEndRow("u1", "G1", "2027-02-28", "팀 이동")); // 소속 기간 줄은 목록을 안 바꾼다
    const idx = overlayBench(base, d);
    expect(idx.roles.map((r) => [r.ROLE_ID, r.isNew])).toEqual([["R1", undefined], ["R2", true]]);
    expect(idx.roleById.get("R2")?.ROLE_KIND_TP).toBeUndefined();
    expect(idx.groups.at(-1)).toMatchObject({ ROLE_GROUP_ID: "G2", ROLE_GROUP_NM: "새 그룹", isNew: true });
    expect(idx.userGroups.get("u1")).toBeUndefined();
    expect(permSourceOf(idx, "R2")).toBe("DRAFT");
    expect(permSourceOf(idx, "R1")).toBe("CUR");
    expect(newRoleIds(d)).toEqual(["R2"]);
    expect(overlayBench(base, EMPTY_DRAFT)).toBe(base);
  });
  it("rebaseDraft 는 새 역할·기간 줄을 지우지 않고, 이미 생긴 역할 ADD 는 지운다", () => {
    let d = putChange(EMPTY_DRAFT, roleAddRow("R2", { roleNm: "x", roleDesc: "열 자 이상의 목적 글" }));
    d = putChange(d, userGrpEndRow("u1", "G1", "2027-01-31", "r"));
    expect(draftRows(rebaseDraft(d, base, new Map()))).toHaveLength(2);
    const made = indexBench({ users: [], userGroups: [], groupRoles: [], groups: [], roles: [{ ROLE_ID: "R2", ROLE_NM: "x", USE_TP: "Y", GROUP_CNT: 0, USER_CNT: 0, PERM_CNT: 0 }] });
    expect(draftRows(rebaseDraft(d, made, new Map())).map((c) => c.TP)).toEqual(["USER_GRP"]);
  });
});

describe("이름표·글", () => {
  it("이력 종류 이름표와 USER_GRP UPD 값", () => {
    expect(historyTpLabel("ROLE")).toBe("역할");
    expect(historyTpLabel("ROLEGROUP")).toBe("역할 그룹");
    expect(historyTpLabel("XX")).toBe("XX");
    expect(historyValText("USER_GRP", "UPD", "END=2027-02-28|RSN=팀 이동")).toBe("종료일 2027-02-28 · 사유 팀 이동");
    expect(historyValText("USER_GRP", "UPD", "END=|RSN=복귀")).toBe("상시 · 사유 복귀");
    // 역할 종류(KIND)는 2026-12-01 없앤 칸이라 옛 이력에 있어도 보이지 않는다
    expect(historyValText("ROLE", "ADD", "NM=가|DESC=목적|KIND=A|USE=Y|EXC=")).toBe("이름 가 · 목적 목적 · 사용");
    expect(historyValText("ROLE", "UPD", "NM=가|DESC=|USE=N|START=2026-01-01|END=9999-12-31")).toBe("이름 가 · 미사용 · 시작일 2026-01-01 · 종료일 9999-12-31");
    expect(historyValText("GRP_ROLE", "DEL", "Y")).toBe("Y");
    expect(historyValText("ROLE", "ADD", null)).toBe("");
    expect([-1, 0, 1234].map(historyUserCnt)).toEqual(["-", "0", "1,234"]);
  });
  it("changeText 가 새 역할·그룹·기간을 말한다", () => {
    expect(changeText(roleAddRow("R2", { roleNm: "추가", roleDesc: "d" }), names)).toBe("새 역할 「추가」(R2) 만듦");
    expect(changeText(roleGroupAddRow("G2", { roleGroupNm: "새" }), names)).toContain("새 역할 그룹 「새」");
    expect(changeText(userGrpEndRow("u", "g", "2027-02-28", "r"), names)).toContain("2027-02-28 까지");
  });
});

describe("roleRules", () => {
  it("금지어·끝 숫자 경고, 목적 10자, ID, 종료일 범위", () => {
    expect(nameWarn("냉연 복사")).toContain("복사");
    expect(nameWarn("냉연 (신)")).toContain("(신)");
    expect(nameWarn("냉연 조업2")).toContain("숫자");
    expect(nameWarn("냉연 조업")).toBeNull();
    expect(descError("아홉글자입니다만")).toContain("10자");
    expect(descError("열 글자 이상의 목적입니다")).toBeNull();
    expect(idError("")).not.toBeNull();
    expect(idError("a".repeat(31))).not.toBeNull();
    expect(idTaken("role_a", ["ROLE_A"])).toBe(true);
    expect(addMonthsYmd("2026-11-30", 3)).toBe("2027-02-28");
    expect(endDateError("2027-02-28", "2026-11-30")).toBeNull();
    expect(endDateError("2027-03-01", "2026-11-30")).toContain("2027-02-28");
    expect(endDateError("2026-11-29", "2026-11-30")).toContain("앞");
  });
});

describe("fixture·api 2단계", () => {
  it("가짜 API: ROLE ADD 초안이 DRAFT 조회·목록에 보이고 권한 이력에 값 형식이 남는다", async () => {
    const api = createMockPermBenchApi();
    await api.saveDraft({ grids: { changes: { rows: [
      roleAddRow("R_NEW", { roleNm: "추가 역할", roleDesc: "열 자 이상의 목적 글" }),
      roleGroupAddRow("G_NEW", { roleGroupNm: "새 그룹" }),
      userGrpEndRow("u", "G_NEW", "2027-02-28", "팀 이동"),
    ] } } });
    const perms = await api.searchRolePerm({ roleId: "R_NEW", source: "DRAFT" });
    expect(perms.perms).toEqual([]);
    const res = await api.apply({ confirmLoss: "Y", memo: "m" });
    const ids = res.result[0] as unknown as { APPLY_ID: string };
    const dtl = (await api.searchHistoryDtl({ applyId: ids.APPLY_ID })).dtl;
    expect(dtl.find((r) => r.TARGET_TP === "ROLE")?.AFTER_VAL).toBe("NM=추가 역할|DESC=열 자 이상의 목적 글|KIND=B|USE=Y|EXC=");
    expect(dtl.find((r) => r.OP_TP === "UPD")?.AFTER_VAL).toBe("END=2027-02-28|RSN=팀 이동");
    const b = await api.searchBench({});
    expect(b.roles.some((r) => r.ROLE_ID === "R_NEW")).toBe(true);
    expect(b.groups.some((g) => g.ROLE_GROUP_ID === "G_NEW")).toBe(true);
  });
  it("api.impact 가 2단계 블록을 넘기고 옛 서버(칸 없음)는 넣지 않는다", async () => {
    const mk = (extra: object) => createPermBenchApi((async () => new Response(JSON.stringify({ meta: { success: true }, data: { result: { summary: [], impacts: [], ...extra } } }))) as typeof fetch);
    const r = await mk({ newAddon: [{ ROLE_ID: "R" }], groupSame: [{ ROLE_GROUP_ID: "G" }], roleWarn: [{ ROLE_ID: "R", WARN_CD: "NAME_WORD" }] }).impact();
    expect([r.newAddon?.length, r.groupSame?.length, r.roleWarn?.length]).toEqual([1, 1, 1]);
    const old = await mk({}).impact();
    expect(["newAddon", "groupSame", "roleWarn"].some((k) => k in old)).toBe(false);
  });
});

describe("오류 문구 보충", () => {
  it("PERM_SIM_SAME·PERM_SIM_REASON 문구, 비교 action 의 PERM_BAD_VALUE 는 비교 불가 문구", () => {
    expect(benchErrorText(new PermApplyError("PERM_SIM_SAME", "R1=R2")).message).toBe("같은 역할이 이미 있습니다: R1=R2");
    expect(benchErrorText(new PermApplyError("PERM_SIM_REASON", "x")).message).toContain("사유를 5자 이상 적어 주세요");
    const bad = new PermApplyError("PERM_BAD_VALUE", "roleA");
    expect(benchErrorText(bad, "compareRoles").message).toContain("비교할 수 없습니다");
    expect(benchErrorText(bad).message).toContain("기간 등");
  });
});
