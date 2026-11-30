/** role-dedup 2단계 F2e — 기간 소속 추가·시작일·7일 안 강조 계산. */
import { describe, expect, it } from "vitest";
import { EMPTY_DRAFT, changeText, overlayBench, putChange } from "./draft";
import { indexBench, periodOf } from "./model";
import { memberPeriodSummary } from "./PeopleCol";
import { checkMemberAdd, checkTeamMove, initialOlds, memberAddRows, teamMoveRows } from "./roleAddForm";
import { addDaysYmd, periodSoon, periodStartChipText, startDateError, SYSADMIN_GROUP_PERIOD_TEXT } from "./roleRules";

const T = "2026-11-30";

describe("기간 소속 추가(지원 근무)", () => {
  const ok = { userId: "u1", groupId: "G2", startDate: "", endDate: "2027-01-31", rsn: "지원 근무" };
  it("종료일·사유 필수, 최대 3개월, 시작일은 선택이며 종료일보다 늦으면 안 된다", () => {
    expect(checkMemberAdd(ok, T).ok).toBe(true);
    expect(checkMemberAdd({ ...ok, rsn: " " }, T).rsn).toBeTruthy();
    expect(checkMemberAdd({ ...ok, endDate: "" }, T).endDate).toBeTruthy();
    expect(checkMemberAdd({ ...ok, endDate: "2027-03-01" }, T).endDate).toContain("2027-02-28");
    expect(checkMemberAdd({ ...ok, startDate: "2027-02-01" }, T).startDate).toContain("시작일");
    expect(checkMemberAdd({ ...ok, groupId: "" }, T).group).toBeTruthy();
  });
  it("SYSADMIN 그룹은 기간 칸 잠금(이유 표시)·확인 불가, 확인 줄 = USER_GRP ADD 1줄(시작일은 있을 때만)", () => {
    const c = checkMemberAdd(ok, T, true);
    expect(c.locked).toBe(SYSADMIN_GROUP_PERIOD_TEXT);
    expect(c.ok).toBe(false);
    expect(memberAddRows(ok)).toEqual([{ TP: "USER_GRP", KEY1: "u1", KEY2: "G2", OP: "ADD", BTN_PERM: null, POPUP_PERM: null, END_DATE: "2027-01-31", PERIOD_RSN: "지원 근무" }]);
    expect(memberAddRows({ ...ok, startDate: "2026-12-05" })[0].START_DATE).toBe("2026-12-05");
  });
  it("팀 이동의 새 그룹 시작일: 형식 검사, 값이 있을 때만 ADD 줄에 싣는다", () => {
    const olds = initialOlds([], "2026-12-30");
    expect(checkTeamMove({ userId: "u1", newGroupId: "G2", olds, newStartDate: "12/05" }, T).newStart).toBeTruthy();
    expect(teamMoveRows({ userId: "u1", newGroupId: "G2", olds, newStartDate: "2026-12-05" })[0].START_DATE).toBe("2026-12-05");
    expect(teamMoveRows({ userId: "u1", newGroupId: "G2", olds })[0].START_DATE).toBeUndefined();
    expect(startDateError("")).toBeNull();
  });
});

describe("종료일 7일 안 강조", () => {
  it("오늘~7일 뒤만 곧 끝남, 지났거나 멀거나 종료일 없음은 아님", () => {
    expect(addDaysYmd("2026-11-28", 7)).toBe("2026-12-05");
    expect(periodSoon("2026-12-07", T)).toBe(true);
    expect(periodSoon("2026-11-30", T)).toBe(true);
    expect(periodSoon("2026-12-08", T)).toBe(false);
    expect(periodSoon("2026-11-29", T)).toBe(false);
    expect(periodSoon(null, T)).toBe(false);
  });
  it("초안에 담은 기간 소속이 사람 요약·그룹 기간에 곧 끝남으로 잡힌다", () => {
    const base = indexBench({
      users: [{ USER_ID: "u1", USER_NM: "가", DEPT_NM: null, USE_TP: "Y" }],
      groups: [{ ROLE_GROUP_ID: "G2", ROLE_GROUP_NM: "지원", USE_TP: "Y", USER_CNT: 0 }],
      roles: [], userGroups: [], groupRoles: [],
    });
    const d = putChange(EMPTY_DRAFT, memberAddRows({ userId: "u1", groupId: "G2", startDate: "", endDate: "2026-12-04", rsn: "지원" })[0]);
    const o = overlayBench(base, d);
    expect(periodOf(o, "u1", "G2")?.end).toBe("2026-12-04");
    expect(memberPeriodSummary(o, "u1", T)).toEqual({ chip: "~2026-12-04", ended: false, soon: true, startChip: null });
  });
});

describe("시작일 표시(F2e 보강)", () => {
  it("초안 「바꾼 것」 글에 시작일이 나오고, 미래 시작은 「~부터」 칩·사람 요약에 잡힌다", () => {
    const names = { user: (i: string) => i, group: (i: string) => i, role: (i: string) => i, object: (i: string) => i };
    const row = memberAddRows({ userId: "u1", groupId: "G2", startDate: "2026-12-05", endDate: "2027-01-31", rsn: "지원" })[0];
    expect(changeText(row, names)).toBe("「u1」을(를) 「G2」에 2026-12-05 부터 2027-01-31 까지 넣음");
    expect(changeText({ ...row, END_DATE: undefined, PERIOD_RSN: undefined }, names)).toContain("2026-12-05 부터 넣음");
    expect(periodStartChipText("2026-12-05", T)).toBe("2026-12-05 부터");
    expect(periodStartChipText("2026-11-30", T)).toBeNull();
    expect(periodStartChipText(null, T)).toBeNull();
    // 시작일만 있고 종료일이 없는 초안(팀 이동 새 그룹)도 기간 색인에 시작일이 들어간다
    const base = indexBench({ users: [{ USER_ID: "u1", USER_NM: "가", DEPT_NM: null, USE_TP: "Y" }], groups: [{ ROLE_GROUP_ID: "G2", ROLE_GROUP_NM: "지원", USE_TP: "Y", USER_CNT: 0 }], roles: [], userGroups: [], groupRoles: [] });
    const o = overlayBench(base, putChange(EMPTY_DRAFT, teamMoveRows({ userId: "u1", newGroupId: "G2", olds: [], newStartDate: "2026-12-05" })[0]));
    expect(periodOf(o, "u1", "G2")).toMatchObject({ start: "2026-12-05", end: null });
    expect(memberPeriodSummary(o, "u1", T).startChip).toBe("2026-12-05 부터");
  });
});
