/** role-dedup 2단계 F2b — 역할 추가·팀 이동 계산, 소속 기간 얹기, 새 역할 source=DRAFT 조회. */
import { describe, expect, it, vi } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import { withNewRoleSource } from "./api";
import { EMPTY_DRAFT, overlayBench, putChange, roleAddRow, userGrpEndRow } from "./draft";
import { indexBench, periodOf } from "./model";
import { memberPeriodSummary } from "./PeopleCol";
import { benchErrorText } from "./draft";
import { PermApplyError } from "./types";
import { applyRoleEdit, checkRoleAdd, checkRoleUpd, roleUpdRow, checkTeamMove, emptyRoleAddForm, initialOlds, moveCandidates, needExceptRsn, roleAddRows, teamMoveRows } from "./roleAddForm";
import { periodChipText, periodEnded, periodOrderError, lenError } from "./roleRules";

const idx = indexBench({
  users: [{ USER_ID: "u1", USER_NM: "가", DEPT_NM: null, USE_TP: "Y" }],
  groups: [
    { ROLE_GROUP_ID: "G1", ROLE_GROUP_NM: "냉연", USE_TP: "Y", USER_CNT: 1 },
    { ROLE_GROUP_ID: "G2", ROLE_GROUP_NM: "도금", USE_TP: "Y", USER_CNT: 0 },
    { ROLE_GROUP_ID: "G3", ROLE_GROUP_NM: "옛 팀", USE_TP: "Y", USER_CNT: 1 },
  ],
  roles: [{ ROLE_ID: "R1", ROLE_NM: "r", USE_TP: "Y", GROUP_CNT: 0, USER_CNT: 0, PERM_CNT: 0 }],
  userGroups: [
    { USER_ID: "u1", ROLE_GROUP_ID: "G1" },
    { USER_ID: "u1", ROLE_GROUP_ID: "G3", END_ACTIVE_DATE: "2026-10-31T00:00:00", PERIOD_RSN: "끝" },
  ],
  groupRoles: [],
});

describe("역할 추가 계산", () => {
  const ids = { roleIds: ["R1"], groupIds: ["G1"] };
  it("목적 10자·ID 중복(대소문자)·금지어 경고·예외 사유 칸", () => {
    const f = emptyRoleAddForm({ roleId: "r1", roleNm: "냉연 복사", roleDesc: "짧음" });
    const c = checkRoleAdd(f, ids, 2);
    expect(Object.keys(c.errors).sort()).toEqual(["roleDesc", "roleId"]);
    expect(c.nameWarn).toContain("복사");
    expect(c.showExcept).toBe(true);
    expect(checkRoleAdd({ ...f, roleKindTp: "A" }, ids, 2).showExcept).toBe(false);
    expect(needExceptRsn("B", 1)).toBe(false);
    expect(checkRoleAdd({ ...f, makeGroup: true }, ids).errors.groupId).toBeTruthy();
  });
  it("확인 줄 = ROLE ADD, 그룹도 만들면 ROLEGROUP ADD + GRP_ROLE ADD(새 역할 먼저, 중복 없음)", () => {
    const f = emptyRoleAddForm({ roleId: " R_NEW ", roleNm: "새 역할", roleDesc: "열 글자 넘는 목적 설명", makeGroup: true, groupId: "G_NEW", groupNm: "새 그룹", groupRoleIds: ["R1", "R_NEW"], exceptRsn: "무시됨" });
    const rows = roleAddRows(f, 1);
    expect(rows.map((r) => `${r.TP}|${r.KEY1}|${r.KEY2}|${r.OP}`)).toEqual(["ROLE|R_NEW||ADD", "ROLEGROUP|G_NEW||ADD", "GRP_ROLE|G_NEW|R_NEW|ADD", "GRP_ROLE|G_NEW|R1|ADD"]);
    expect(rows[0].EXCEPT_RSN).toBeUndefined();
    expect(roleAddRows({ ...f, makeGroup: false }, 2)[0].EXCEPT_RSN).toBe("무시됨");
  });
});

describe("팀 이동 계산", () => {
  it("끝난 소속·새 그룹은 옛 그룹 후보에서 빠지고, 종료일 범위·사유를 검사한다", () => {
    expect(moveCandidates(idx, "u1", "G2", "2026-11-30")).toEqual(["G1"]);
    expect(moveCandidates(idx, "u1", "G1", "2026-11-30")).toEqual([]);
    const olds = initialOlds(["G1"], "2026-12-30");
    expect(checkTeamMove({ userId: "u1", newGroupId: "G2", olds }, "2026-11-30").olds.G1).toEqual({ rsn: "사유를 적습니다." });
    const ok = { userId: "u1", newGroupId: "G2", olds: [{ ...olds[0], rsn: "팀 이동" }] };
    expect(checkTeamMove(ok, "2026-11-30").ok).toBe(true);
    expect(checkTeamMove({ ...ok, olds: [{ ...ok.olds[0], endDate: "2027-06-01" }] }, "2026-11-30").ok).toBe(false);
    expect(checkTeamMove({ ...ok, newGroupId: "" }, "2026-11-30").newGroup).toBeTruthy();
  });
  it("확인 줄 = USER_GRP ADD(상시) + 옛 그룹 UPD(종료일·사유)", () => {
    const rows = teamMoveRows({ userId: "u1", newGroupId: "G2", olds: [{ groupId: "G1", on: true, endDate: "2026-12-30", rsn: " 팀 이동 " }, { groupId: "G3", on: false, endDate: "", rsn: "" }] });
    expect(rows.map((r) => `${r.OP}|${r.KEY2}|${r.END_DATE ?? "-"}|${r.PERIOD_RSN ?? "-"}`)).toEqual(["ADD|G2|-|-", "UPD|G1|2026-12-30|팀 이동"]);
  });
});

describe("소속 기간 얹기·표시", () => {
  it("서버 기간이 색인에 들어가고, 초안 UPD 가 종료일을 얹거나(상시 빈 글 = 지움) 소속은 그대로 둔다", () => {
    expect(periodOf(idx, "u1", "G3")?.end).toBe("2026-10-31");
    const d = putChange(EMPTY_DRAFT, userGrpEndRow("u1", "G1", "2027-01-31", "이동"));
    const o = overlayBench(idx, d);
    expect(periodOf(o, "u1", "G1")).toMatchObject({ end: "2027-01-31", rsn: "이동" });
    expect(o.userGroups.get("u1")).toEqual(["G1", "G3"]);
    const back = overlayBench(idx, putChange(EMPTY_DRAFT, userGrpEndRow("u1", "G3", "", "복귀")));
    expect(periodOf(back, "u1", "G3")).toBeUndefined();
    expect(overlayBench(idx, putChange(EMPTY_DRAFT, roleAddRow("R9", { roleNm: "x", roleDesc: "열 글자 넘는 목적 글" }))).periods).toBe(idx.periods);
  });
  it("종료일 칩·끝남 판정, 사람 요약(가장 빠른 종료일)", () => {
    expect(periodChipText("2027-02-28T00:00:00")).toBe("~2027-02-28");
    expect(periodChipText(null)).toBeNull();
    expect(periodEnded("2026-11-29", "2026-11-30")).toBe(true);
    expect(periodEnded("2026-11-30", "2026-11-30")).toBe(false);
    expect(memberPeriodSummary(idx, "u1", "2026-11-30")).toEqual({ chip: null, ended: false, soon: false, startChip: null });
    const o = overlayBench(idx, putChange(EMPTY_DRAFT, userGrpEndRow("u1", "G1", "2027-01-31", "이동")));
    expect(memberPeriodSummary(o, "u1", "2026-11-30").chip).toBe("~2027-01-31");
  });
});

describe("새 역할 조회는 source=DRAFT(withNewRoleSource)", () => {
  it("새 역할만 저장을 기다린 뒤 DRAFT 로 부르고 값을 비운다. 다른 역할은 그대로", async () => {
    const mock = createMockPermBenchApi();
    const spy = vi.spyOn(mock, "searchRolePerm");
    const flushed = vi.fn(async () => true);
    const api = withNewRoleSource(mock, (id) => id === "R_NEW", flushed);
    await api.saveDraft({ grids: { changes: { rows: [roleAddRow("R_NEW", { roleNm: "새", roleDesc: "열 글자 넘는 목적 글" })] } } });
    const r = await api.searchRolePerm({ roleId: "R_NEW", menuFolderId: "", source: "CUR" });
    expect(flushed).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith({ roleId: "R_NEW", menuFolderId: "", source: "DRAFT" });
    expect(r.perms.every((p) => p.BTN_PERM === null)).toBe(true);
    await api.searchRolePerm({ roleId: "ROLE_VIEWER", menuFolderId: "", source: "CUR" });
    expect(spy).toHaveBeenLastCalledWith({ roleId: "ROLE_VIEWER", menuFolderId: "", source: "CUR" });
    expect(flushed).toHaveBeenCalledTimes(1);
  });
});

describe("V2 검사 해석(길이·SYSADMIN·ROLE UPD)", () => {
  it("SYSADMIN ID 는 만들기 단계에서 막고, 이름 100·목적 300 초과·시작일>종료일을 알린다", () => {
    const base = { roleNm: "이름", roleDesc: "열 글자 넘는 목적 설명" };
    expect(checkRoleAdd(emptyRoleAddForm({ ...base, roleId: "sysadmin" }), { roleIds: [], groupIds: [] }).errors.roleId).toContain("SYSADMIN");
    expect(checkRoleAdd(emptyRoleAddForm({ ...base, roleId: "R", roleNm: "가".repeat(101) }), { roleIds: [], groupIds: [] }).errors.roleNm).toContain("100");
    expect(checkRoleAdd(emptyRoleAddForm({ ...base, roleId: "R", roleDesc: "가".repeat(301) }), { roleIds: [], groupIds: [] }).errors.roleDesc).toContain("300");
    expect(lenError("사유", "가".repeat(301), 300)).not.toBeNull();
    expect(periodOrderError("2026-12-02", "2026-12-01")).not.toBeNull();
    expect(periodOrderError("2026-12-01", "2026-12-01")).toBeNull();
  });
  it("ROLE UPD 는 바꾼 칸만 보내고(안 바뀌면 줄 없음, 사유 빈 글 = 지움), 이름·목적 빈 글은 막는다", () => {
    const cur = { ROLE_NM: "가", ROLE_DESC: "열 글자 넘는 목적 설명", ROLE_KIND_TP: "B" as const, EXCEPT_RSN: "옛 사유" };
    expect(roleUpdRow("R1", { roleNm: "가", roleDesc: "열 글자 넘는 목적 설명" }, cur)).toBeNull();
    const row = roleUpdRow("R1", { roleNm: "가", exceptRsn: "" }, cur)!;
    expect(row.EXCEPT_RSN).toBe("");
    expect(row.ROLE_NM).toBeUndefined();
    expect(row.ROLE_DESC).toBeUndefined();
    expect(checkRoleUpd("R1", { roleNm: "", roleDesc: "짧음" })).toMatchObject({ roleNm: expect.any(String), roleDesc: expect.any(String) });
    expect(checkRoleUpd("SYSADMIN", { exceptRsn: "" }).roleId).toBeTruthy();
  });
  it("오류 문구: 역할 PERM_FORBIDDEN·PERM_BAD_VALUE, PERM_PERIOD, PERM_DUP_ID", () => {
    expect(benchErrorText(new PermApplyError("PERM_FORBIDDEN", "role:SYSADMIN")).message).toContain("역할을 만들 수 없고");
    expect(benchErrorText(new PermApplyError("PERM_BAD_VALUE", "role:R roleDesc")).message).toContain("목적 10자 이상");
    expect(benchErrorText(new PermApplyError("PERM_PERIOD", "user:U,group:G")).message).toContain("소속 기간");
    expect(benchErrorText(new PermApplyError("PERM_DUP_ID", "role:R")).message).toContain("이미 있는 ID");
  });
});

describe("역할 편집(F2d)", () => {
  const role = { ROLE_ID: "R1", ROLE_NM: "가", USE_TP: "Y" as const, GROUP_CNT: 0, USER_CNT: 0, PERM_CNT: 0, ROLE_KIND_TP: "B" as const, ROLE_DESC: "열 글자 넘는 목적 설명", EXCEPT_RSN: "옛 사유" };
  it("기존 역할 = 바뀐 칸만 ROLE UPD 1줄, 서버 값으로 되돌리면 줄이 지워지고 useTp 는 이어 둔다", () => {
    const d1 = applyRoleEdit(EMPTY_DRAFT, role, role, { roleKindTp: "A", roleDesc: role.ROLE_DESC, exceptRsn: "" });
    const row = d1.get("ROLE|R1|")!;
    expect(row).toMatchObject({ OP: "UPD", ROLE_KIND_TP: "A", EXCEPT_RSN: "" });
    expect(row.ROLE_DESC).toBeUndefined();
    const withUse = new Map(d1).set("ROLE|R1|", { ...row, USE_TP: "N" });
    expect(applyRoleEdit(withUse, role, role, { roleKindTp: "A" }).get("ROLE|R1|")?.USE_TP).toBe("N");
    expect(applyRoleEdit(d1, role, role, { roleKindTp: "B", roleDesc: role.ROLE_DESC, exceptRsn: "옛 사유" }).has("ROLE|R1|")).toBe(false);
  });
  it("초안 새 역할 = ROLE ADD 줄을 다시 쓴다(UPD 를 만들지 않음)", () => {
    const d = putChange(EMPTY_DRAFT, roleAddRow("R9", { roleNm: "새", roleDesc: "열 글자 넘는 목적 글" }));
    const out = applyRoleEdit(d, { ...role, ROLE_ID: "R9", isNew: true }, undefined, { roleKindTp: "A", roleDesc: "다시 쓴 열 글자 넘는 목적" });
    expect([...out.keys()]).toEqual(["ROLE|R9|"]);
    expect(out.get("ROLE|R9|")).toMatchObject({ OP: "ADD", ROLE_NM: "새", ROLE_KIND_TP: "A", ROLE_DESC: "다시 쓴 열 글자 넘는 목적" });
  });
});
