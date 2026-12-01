/**
 * commPermBench 팀 표준 계산(4단계, phase4-contract.md §3) — 화면·API 와 떨어진 순수 함수.
 *
 * 사람이 받는 그룹 = 개인 소속(BenchIndex.userGroups) ∪ 살아 있는 팀 소속의 팀 표준. 휴직·퇴사는 팀 표준에서 빠진다.
 * 개인 소속과 팀 표준은 섞어 담지 않는다(§1.2) — 체크·「개인 소속 빼기」 초안은 개인 소속만 본다.
 */
import type { BenchDeptGroupRow, BenchTeamRow, TeamTp, YN } from "./types";

export interface TeamData {
  /** USER_ID → 팀 소속 행(주 · 보조 · 이전 순). */
  byUser: Map<string, BenchTeamRow[]>;
  /** DEPT_CD → ROLE_GROUP_ID[] */
  deptGroups: Map<string, string[]>;
  /** DEPT_CD → 팀 이름. */
  deptNames: Map<string, string>;
  /** USER_TEAM_ID → 행. */
  rowById: Map<string, BenchTeamRow>;
}

/** 팀 계산이 읽는 색인 부분(BenchIndex 가 만족한다). */
export interface TeamIndex {
  userById: ReadonlyMap<string, { HR_ST?: string | null }>;
  userGroups: ReadonlyMap<string, string[]>;
  teams?: TeamData;
}

export const TEAM_TP_LABEL: Readonly<Record<TeamTp, string>> = { MAIN: "주", SUB: "보조", PREV: "이전" };
const TP_ORDER: Readonly<Record<TeamTp, number>> = { MAIN: 0, SUB: 1, PREV: 2 };

export function indexTeams(rows: readonly BenchTeamRow[], deptGroups: readonly BenchDeptGroupRow[]): TeamData {
  const byUser = new Map<string, BenchTeamRow[]>();
  const deptNames = new Map<string, string>();
  const rowById = new Map<string, BenchTeamRow>();
  for (const r of [...rows].sort((a, b) => TP_ORDER[a.TEAM_TP] - TP_ORDER[b.TEAM_TP])) {
    const list = byUser.get(r.USER_ID);
    if (list) list.push(r);
    else byUser.set(r.USER_ID, [r]);
    if (r.DEPT_NM) deptNames.set(r.DEPT_CD, r.DEPT_NM);
    rowById.set(r.USER_TEAM_ID, r);
  }
  const groups = new Map<string, string[]>();
  for (const g of deptGroups) {
    const list = groups.get(g.DEPT_CD) ?? [];
    if (!list.includes(g.ROLE_GROUP_ID)) groups.set(g.DEPT_CD, [...list, g.ROLE_GROUP_ID]);
  }
  return { byUser, deptGroups: groups, deptNames, rowById };
}

export const deptName = (idx: TeamIndex, deptCd: string): string => idx.teams?.deptNames.get(deptCd) ?? deptCd;

/** 인사 상태로 팀 표준에서 빠지는가. null(관리자·협력사 계정)은 활성. */
export const hrExcluded = (hrSt: string | null | undefined): boolean => hrSt === "LEAVE" || hrSt === "RETIRED";

/** 팀 소속 행(주 · 보조 · 이전 순). 살아 있지 않은 행은 뺀다. */
export const liveTeamsOf = (idx: TeamIndex, userId: string): BenchTeamRow[] => (idx.teams?.byUser.get(userId) ?? []).filter((r) => r.LIVE_YN === "Y");

/** 주 팀의 팀 표준이 없을 때 안내 종류. none = 어느 살아 있는 팀으로도 받는 그룹이 없음, others = 보조·이전 팀 표준으로만 받음, null = 안내 없음. */
export function mainNoStdNotice(rows: readonly BenchTeamRow[], deptGroups: ReadonlyMap<string, readonly string[]> | undefined): "none" | "others" | null {
  const live = rows.filter((r) => r.LIVE_YN === "Y");
  const main = live.find((r) => r.TEAM_TP === "MAIN");
  if (!main || deptGroups?.get(main.DEPT_CD)?.length) return null;
  return live.some((r) => r !== main && deptGroups?.get(r.DEPT_CD)?.length) ? "others" : "none";
}

export interface TeamSource {
  deptCd: string;
  deptNm: string;
  teamTp: TeamTp;
  /** yyyy-MM-dd 또는 null. */
  end: string | null;
}

/** ROLE_GROUP_ID → 그 그룹을 주는 팀들. */
export function teamSourcesOf(idx: TeamIndex, userId: string): Map<string, TeamSource[]> {
  const out = new Map<string, TeamSource[]>();
  if (!idx.teams || hrExcluded(idx.userById.get(userId)?.HR_ST)) return out;
  for (const row of liveTeamsOf(idx, userId)) {
    const src: TeamSource = { deptCd: row.DEPT_CD, deptNm: deptName(idx, row.DEPT_CD), teamTp: row.TEAM_TP, end: row.END_ACTIVE_DATE?.slice(0, 10) ?? null };
    for (const g of idx.teams.deptGroups.get(row.DEPT_CD) ?? []) {
      const list = out.get(g);
      if (list) list.push(src);
      else out.set(g, [src]);
    }
  }
  return out;
}

/** 팀 이름 옆 꼬리: 주 = "" · 보조 = "(보조)" · 이전 = "(이전 ~MM/DD)". */
export function teamSuffix(s: Pick<TeamSource, "teamTp" | "end">): string {
  if (s.teamTp === "SUB") return "(보조)";
  if (s.teamTp === "PREV") return s.end ? `(이전 ~${s.end.slice(5, 7)}/${s.end.slice(8, 10)})` : "(이전)";
  return "";
}

export const teamSourceText = (s: TeamSource): string => {
  const tail = teamSuffix(s);
  return tail ? `${s.deptNm} ${tail}` : s.deptNm;
};

/** 개인 소속만. 소속 체크·초안·기간이 본다. */
export const personalGroupsOf = (idx: TeamIndex, userId: string): string[] => idx.userGroups.get(userId) ?? [];

/** 받는 그룹 = 개인 ∪ 팀 표준. */
export function effectiveGroupsOf(idx: TeamIndex, userId: string): string[] {
  const own = personalGroupsOf(idx, userId);
  const team = [...teamSourcesOf(idx, userId).keys()].filter((g) => !own.includes(g));
  return team.length ? [...own, ...team] : own;
}

/** 개인 소속이면서 팀 표준으로도 받는 그룹(겹침). */
export function duplicateGroupsOf(idx: TeamIndex, userId: string): string[] {
  const team = teamSourcesOf(idx, userId);
  return personalGroupsOf(idx, userId).filter((g) => team.has(g));
}

/** 팀 소속 행에 새 종료일을 얹는다(초안 USER_TEAM UPD). today = yyyy-MM-dd. */
export function endTeamRow(teams: TeamData, userTeamId: string, endDate: string, today: string): TeamData {
  const row = teams.rowById.get(userTeamId);
  if (!row) return teams;
  const next: BenchTeamRow = { ...row, END_ACTIVE_DATE: `${endDate} 00:00:00`, LIVE_YN: (endDate >= today ? "Y" : "N") as YN };
  const byUser = new Map(teams.byUser);
  byUser.set(row.USER_ID, (teams.byUser.get(row.USER_ID) ?? []).map((r) => (r.USER_TEAM_ID === userTeamId ? next : r)));
  const rowById = new Map(teams.rowById);
  rowById.set(userTeamId, next);
  return { ...teams, byUser, rowById };
}

/** 팀 모드의 팀 목록 = 읽은 사람의 소속 팀 + 팀 표준이 있는 팀(코드 순). */
export function deptCodes(idx: TeamIndex): string[] {
  const out = new Set<string>(idx.teams?.deptGroups.keys() ?? []);
  for (const r of idx.teams?.rowById.values() ?? []) if (r.LIVE_YN === "Y") out.add(r.DEPT_CD);
  return [...out].sort();
}

/** 그 팀 소속 사람(살아 있는 소속. 휴직·퇴사도 보인다). */
export function teamMembersOf(idx: TeamIndex, deptCd: string): Array<{ userId: string; row: BenchTeamRow }> {
  const out: Array<{ userId: string; row: BenchTeamRow }> = [];
  for (const [userId, rows] of idx.teams?.byUser ?? []) {
    const row = rows.find((r) => r.DEPT_CD === deptCd && r.LIVE_YN === "Y");
    if (row) out.push({ userId, row });
  }
  return out.sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
}
