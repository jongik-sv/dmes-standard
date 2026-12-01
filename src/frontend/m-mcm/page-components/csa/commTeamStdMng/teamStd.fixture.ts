/**
 * commTeamStdMng 시험 고정 자료 + 가짜 API — 시험만 쓴다(화면은 api.ts 실연결만 쓴다).
 *
 * 표본 = docs/perm-bench/role-copy-dedup/perm-mng-screen.html 「팀 기본 권한」 탭의 줄임.
 * 팀 상태 네 가지(맞음·겹침·표준 없음·기준 정보에 없음)가 하나씩 있다.
 */
import type {
  HrApplyRow,
  StdGroupRow,
  TeamMemberRow,
  TeamRow,
  TeamStdApi,
  TeamSummaryRow,
} from "./types";

const team = (r: Partial<TeamRow> & Pick<TeamRow, "DEPT_CD" | "ST_CD">): TeamRow => ({
  DEPT_NM: r.DEPT_CD,
  MAIN_CNT: 0,
  SUB_CNT: 0,
  PREV_CNT: 0,
  STD_GRP_CNT: 0,
  STD_GRP_NMS: null,
  SCREEN_CNT: null,
  LEAVE_CNT: 0,
  DUP_CNT: 0,
  ...r,
});

export const FIXTURE_TEAMS: readonly TeamRow[] = [
  team({ DEPT_CD: "QC", DEPT_NM: "품질팀", MAIN_CNT: 6, PREV_CNT: 2, STD_GRP_CNT: 1, STD_GRP_NMS: "품질 MDM", SCREEN_CNT: 12, ST_CD: "OK" }),
  team({ DEPT_CD: "PRD1", DEPT_NM: "생산1팀", MAIN_CNT: 12, STD_GRP_CNT: 2, STD_GRP_NMS: "생산1팀 MDM, 현업 조회", SCREEN_CNT: 20, LEAVE_CNT: 1, DUP_CNT: 1, ST_CD: "DUP" }),
  team({ DEPT_CD: "PRD2", DEPT_NM: "생산2팀", MAIN_CNT: 7, ST_CD: "NOBASE" }),
  team({ DEPT_CD: "IT", DEPT_NM: null, MAIN_CNT: 3, ST_CD: "NOMASTER" }),
];

export const FIXTURE_SUMMARY: TeamSummaryRow = {
  NOBASE_TEAM_CNT: 1,
  NOBASE_MEMBER_CNT: 7,
  DUP_CNT: 1,
  PREV_SOON_CNT: 1,
  NOMASTER_CNT: 1,
  RECENT_HR_CNT: 3,
};

const group = (id: string, nm: string, selected: boolean, extra: Partial<StdGroupRow> = {}): StdGroupRow => ({
  ROLE_GROUP_ID: id,
  ROLE_GROUP_NM: nm,
  SELECTED_YN: selected ? "Y" : "N",
  DISABLED_RSN: null,
  ROLE_NMS: "MDM 조회",
  SCREEN_CNT: 10,
  NEW_SCREEN_CNT: selected ? 0 : 3,
  OTHER_TEAM_NMS: null,
  ...extra,
});

export const fixtureStdGroups = (selected: readonly string[]): StdGroupRow[] =>
  [
    ["G_PRD1", "생산1팀 MDM"],
    ["G_VIEW", "현업 조회"],
    ["G_QMDM", "품질 MDM"],
  ]
    .map(([id, nm]) => group(id, nm, selected.includes(id)))
    .concat(group("G_ADMIN", "시스템관리자", false, { DISABLED_RSN: "SYSADMIN", NEW_SCREEN_CNT: 0 }));

const member = (r: Partial<TeamMemberRow> & Pick<TeamMemberRow, "USER_ID" | "USER_NM">): TeamMemberRow => ({
  TEAM_TP: "MAIN",
  START_ACTIVE_DATE: "2025-03-01 00:00:00",
  END_ACTIVE_DATE: null,
  HR_ST: "ACTIVE",
  STD_GRP_NMS: "생산1팀 MDM, 현업 조회",
  PERSONAL_GRPS_JSON: "[]",
  DUP_CNT: 0,
  SCREEN_CNT: 20,
  ST_CD: "OK",
  ...r,
});

export const FIXTURE_MEMBERS: readonly TeamMemberRow[] = [
  member({
    USER_ID: "D2501",
    USER_NM: "문서준",
    PERSONAL_GRPS_JSON: JSON.stringify([
      { groupId: "G_VIEW", groupNm: "현업 조회", endDate: null, overlapYn: "Y" },
      { groupId: "G_QMDM", groupNm: "품질 MDM", endDate: "2026-12-31", overlapYn: "N" },
    ]),
    DUP_CNT: 1,
  }),
  member({ USER_ID: "D2512", USER_NM: "장하린", HR_ST: "LEAVE", STD_GRP_NMS: null, SCREEN_CNT: 0, ST_CD: "LEAVE" }),
  member({ USER_ID: "D2306", USER_NM: "김민수", TEAM_TP: "PREV", END_ACTIVE_DATE: "2026-12-05 00:00:00", ST_CD: "SOON" }),
];

export const FIXTURE_HR: readonly HrApplyRow[] = [
  { EVT_DT: "20261128", EVT_TP: "MOVE", ORDER_NO: "HR-1128-012", USER_ID: "D2306", USER_NM: "김민수", FROM_DEPT_CD: "PRD1", TO_DEPT_CD: "QC", APPLY_DESC: "주 팀 품질팀 · 이전 팀 생산1팀 ~12/28", ALERT_CD: "NONE" },
  { EVT_DT: "20261129", EVT_TP: "HIRE", ORDER_NO: "HR-1129-004", USER_ID: "D2602", USER_NM: "정수진", FROM_DEPT_CD: null, TO_DEPT_CD: "PRD2", APPLY_DESC: "주 팀 생산2팀", ALERT_CD: "NOBASE" },
];

/** 팀 표준 선택은 저장하면 바뀐다. 호출 기록은 `calls`. */
export function createMockTeamStdApi(): TeamStdApi & { calls: { action: string; args: unknown }[] } {
  const std = new Map<string, string[]>([["QC", ["G_QMDM"]], ["PRD1", ["G_PRD1", "G_VIEW"]], ["PRD2", []]]);
  const calls: { action: string; args: unknown }[] = [];
  const log = (action: string, args: unknown) => void calls.push({ action, args });
  return {
    calls,
    async searchTeams(p) {
      log("searchTeams", p);
      const keep = (t: TeamRow) =>
        p.st === "all" ? true
        : p.st === "todo" ? t.ST_CD === "NOBASE" || t.ST_CD === "NOMASTER"
        : p.st === "dup" ? t.DUP_CNT > 0
        : t.ST_CD === p.st.toUpperCase();
      return { teams: FIXTURE_TEAMS.filter(keep).map((t) => ({ ...t })), summary: [{ ...FIXTURE_SUMMARY }] };
    },
    async searchTeamStd(p) {
      log("searchTeamStd", p);
      return { stdGroups: fixtureStdGroups(std.get(p.deptCd) ?? []) };
    },
    async searchTeamMembers(p) {
      log("searchTeamMembers", p);
      return { members: p.deptCd === "PRD1" ? FIXTURE_MEMBERS.map((m) => ({ ...m })) : [] };
    },
    async searchHrApplyHist(p) {
      log("searchHrApplyHist", p);
      return { hrHist: FIXTURE_HR.filter((h) => !p.deptCd || h.FROM_DEPT_CD === p.deptCd || h.TO_DEPT_CD === p.deptCd) };
    },
    async saveTeamStd(p) {
      log("saveTeamStd", p);
      if (p.previewYn === "Y") {
        return { result: [], impact: [{ GAIN_USER_CNT: p.add.length ? 3 : 0, LOSE_USER_CNT: p.del.length ? 5 : 0, SCREEN_CNT: 4 }] };
      }
      const now = (std.get(p.deptCd) ?? []).filter((g) => !p.del.includes(g));
      std.set(p.deptCd, [...now, ...p.add.filter((g) => !now.includes(g))]);
      return { result: [{ APPLY_ID: "AP1", CHANGE_CNT: p.add.length + p.del.length }], impact: [] };
    },
  };
}
