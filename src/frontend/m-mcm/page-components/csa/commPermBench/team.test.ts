import { describe, expect, it } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import { changeText, draftFromRows, endPrevTeamRow, historyTpLabel, historyValText, overlayBench, parseChangesJson, rebaseDraft, setDeptGroup, setLink, type ChangeNames } from "./draft";
import { groupsOfUser, indexBench } from "./model";
import { mainNoStdNotice, duplicateGroupsOf, effectiveGroupsOf, personalGroupsOf, teamSourceText, teamSourcesOf } from "./team";
import { toTeamStd, withTeamStd } from "./teamList";
import { toDraftChange } from "./types";

const load = async () => indexBench(await createMockPermBenchApi().searchBench({}));
const names: ChangeNames = {
  user: (id) => id, group: (id) => id, role: (id) => id, object: (id) => id,
  dept: () => "냉연생산팀", userTeam: () => ({ user: "홍길동", dept: "냉연생산팀" }),
};

describe("팀 표준 계산", () => {
  it("받는 그룹 = 개인 ∪ 살아 있는 팀의 팀 표준, 겹침·출처를 나눠 준다", async () => {
    const idx = await load();
    expect(personalGroupsOf(idx, "u0007")).toEqual(["RG_MDM_TEAM"]);
    expect(effectiveGroupsOf(idx, "u0007")).toEqual(["RG_MDM_TEAM", "RG_PLAN_TEAM", "RG_MAINT"]);
    expect(groupsOfUser(idx, "u0007")).toEqual(effectiveGroupsOf(idx, "u0007"));
    expect(duplicateGroupsOf(idx, "u0007")).toEqual(["RG_MDM_TEAM"]);
    expect(teamSourceText(teamSourcesOf(idx, "u0007").get("RG_MAINT")![0])).toMatch(/^냉연생산팀 \(이전 ~\d\d\/\d\d\)$/);
    expect(teamSourceText(teamSourcesOf(idx, "u0008").get("RG_QC_TEAM")![0])).toBe("품질보증팀 (보조)");
  });

  it("휴직은 팀 표준에서 빠지고 HR_ST 가 없으면 활성이다", async () => {
    const idx = await load();
    expect(teamSourcesOf(idx, "u0009").size).toBe(0);
    expect(effectiveGroupsOf(idx, "u0009")).toEqual(personalGroupsOf(idx, "u0009"));
    expect(teamSourcesOf(idx, "u0008").size).toBeGreaterThan(0);
  });

  it("「바로 끝내기」 초안: 종료일 = 어제, 그 팀 표준이 바로 빠지고, 저장한 초안을 다시 읽는다", async () => {
    const idx = await load();
    const row = endPrevTeamRow("UT_u0007_P", "보안", "2026-12-01");
    expect(row).toMatchObject({ TP: "USER_TEAM", OP: "UPD", KEY1: "UT_u0007_P", KEY2: "", END_DATE: "2026-11-30", PERIOD_RSN: "보안" });
    expect(toDraftChange(row).attrs).toEqual({ endDate: "2026-11-30", periodRsn: "보안" });
    const live = draftFromRows([endPrevTeamRow("UT_u0007_P", "보안")]);
    expect(effectiveGroupsOf(overlayBench(idx, live), "u0007")).not.toContain("RG_MAINT");
    expect(parseChangesJson(JSON.stringify([toDraftChange(row)])).size).toBe(1);
    expect(rebaseDraft(live, idx, new Map())).toBe(live);
    expect(changeText(row, names)).toBe("「홍길동」의 이전 팀 냉연생산팀 바로 끝냄 · 사유 보안");
  });

  it("개인 소속 빼기 = USER_GRP DEL — 팀 표준으로 계속 받는다", async () => {
    const idx = await load();
    const d = setLink(new Map(), "USER_GRP", "u0007", "RG_MDM_TEAM", false, true);
    const view = overlayBench(idx, d);
    expect(personalGroupsOf(view, "u0007")).toEqual([]);
    expect(effectiveGroupsOf(view, "u0007")).toContain("RG_MDM_TEAM");
  });

  it("DEPT_GRP 초안은 팀 전원에게 반영되고, 현재 값으로 되돌리면 줄이 없다", async () => {
    const idx = await load();
    const d = setDeptGroup(new Map(), "MDM1", "RG_QC_LEAD", true, false);
    expect(effectiveGroupsOf(overlayBench(idx, d), "u0008")).toContain("RG_QC_LEAD");
    expect(setDeptGroup(d, "MDM1", "RG_QC_LEAD", false, false).size).toBe(0);
    expect(changeText([...d.values()][0], names)).toBe("냉연생산팀 팀 표준에 「RG_QC_LEAD」 넣음");
  });

  it("이력 글자", () => {
    expect([historyTpLabel("DEPT_GRP"), historyTpLabel("USER_TEAM")]).toEqual(["팀 표준", "팀 소속"]);
    expect(historyValText("USER_TEAM", "UPD", "END=2026-11-30|RSN=보안")).toBe("종료일 2026-11-30 · 사유 보안");
    expect(historyValText("USER_TEAM", "ADD", "TP=MAIN|START=2026-12-16|END=|RSN=발령 12")).toBe("주 팀 · 시작일 2026-12-16 · 상시 · 사유 발령 12");
    expect(historyValText("USER_TEAM", "UPD", "TP=PREV|START=2026-01-01|END=2027-01-15|RSN=")).toBe("이전 팀 · 시작일 2026-01-01 · 종료일 2027-01-15");
  });
});

describe("팀 모드 — 읽은 사람이 없는 팀", () => {
  it("searchTeamStd 의 현재 팀 표준을 얹고 DEPT_GRP 초안을 그 위에 계산한다", async () => {
    const api = createMockPermBenchApi();
    const idx = indexBench(await api.searchBench({}));
    const { teams } = await api.searchTeams();
    expect(teams.map((t) => t.DEPT_CD)).toContain("LOG1");
    expect(idx.teams!.deptGroups.get("LOG1")).toBeUndefined();
    const std = toTeamStd((await api.searchTeamStd({ deptCd: "LOG1" })).stdGroups);
    const stds = new Map([["LOG1", std]]);
    expect(withTeamStd(idx, teams, stds).teams!.deptGroups.get("LOG1")).toEqual(["RG_LOGI_TEAM"]);
    const draft = setDeptGroup(new Map(), "LOG1", "RG_LOGI_TEAM", false, true);
    expect(withTeamStd(idx, teams, stds, draft.values()).teams!.deptGroups.get("LOG1")).toEqual([]);
    expect(withTeamStd(idx, teams, stds).teams!.deptNames.get("LOG1")).toBe("물류팀");
    expect(std.blocked.has("RG_ADMIN")).toBe(true);
  });
});

describe("팀 화면이 만든 초안", () => {
  it("읽지 않은 사람의 개인 소속 빼기 줄은 현재 값 맞춤에서 지우지 않는다", async () => {
    const idx = await load();
    const d = setLink(new Map(), "USER_GRP", "zz-not-loaded", "RG_MDM_TEAM", false, true);
    expect(rebaseDraft(d, idx, new Map())).toBe(d);
  });
});

describe("주 팀 표준 없음 안내", () => {
  const row = (id: string, tp: "MAIN" | "SUB" | "PREV", dept: string, live = "Y") => ({ USER_TEAM_ID: id, TEAM_TP: tp, DEPT_CD: dept, LIVE_YN: live }) as never;
  const dg = new Map([["D2", ["G1"]]]);
  it("다른 살아 있는 팀이 그룹을 주면 others, 없으면 none, 주 팀에 표준이 있으면 null", () => {
    expect(mainNoStdNotice([row("a", "MAIN", "D1"), row("b", "PREV", "D2")], dg)).toBe("others");
    expect(mainNoStdNotice([row("a", "MAIN", "D1"), row("b", "PREV", "D2", "N")], dg)).toBe("none");
    expect(mainNoStdNotice([row("a", "MAIN", "D1")], dg)).toBe("none");
    expect(mainNoStdNotice([row("a", "MAIN", "D2")], dg)).toBeNull();
  });
});
