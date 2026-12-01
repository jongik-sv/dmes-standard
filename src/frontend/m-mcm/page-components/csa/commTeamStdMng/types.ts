/**
 * commTeamStdMng (팀 기본 권한) 화면 계약 타입.
 *
 * 정본: docs/perm-bench/role-copy-dedup/phase4-contract.md §3.6, 칸 이름은
 * docs/mcm/design/commTeamStdMng/commTeamStdMng_BPMN설계서.md 의 action 표.
 * 호출 = POST /api/mcm/oasis/commTeamStdMng/{action}. 시험은 teamStd.fixture.ts 의 가짜 API 가 같은 모양으로 답한다.
 */

export type YN = "Y" | "N";

/** searchTeams 의 `ST` 조건. todo = nomaster 또는 nobase. */
export type TeamStFilter = "all" | "todo" | "nobase" | "dup" | "nomaster";

/** 팀 상태(우선순위 NOMASTER > NOBASE > DUP > OK). */
export type TeamStCd = "NOMASTER" | "NOBASE" | "DUP" | "OK";

/** 소속 줄 상태(우선순위 LEAVE > NOMASTER > NOBASE(주 팀만) > SOON > PREV > OK). */
export type MemberStCd = "LEAVE" | "NOMASTER" | "NOBASE" | "SOON" | "PREV" | "OK";

export type TeamTp = "MAIN" | "SUB" | "PREV";

/** NULL = 활성(관리자·협력사 계정, 계약 A6). */
export type HrSt = "ACTIVE" | "LEAVE" | "RETIRED" | null;

export type HrEvtTp = "HIRE" | "MOVE" | "LEAVE" | "RETURN" | "RETIRE";

export type HrAlertCd = "NONE" | "NOMASTER" | "NOBASE";

export type DisabledRsn = "SYSADMIN" | "SENSITIVE";

export interface TeamRow {
  DEPT_CD: string;
  /** 부서 기준 정보에 없으면 null. */
  DEPT_NM: string | null;
  MAIN_CNT: number;
  SUB_CNT: number;
  PREV_CNT: number;
  STD_GRP_CNT: number;
  /** 쉼표로 이은 이름. 없으면 null. */
  STD_GRP_NMS: string | null;
  SCREEN_CNT: number | null;
  LEAVE_CNT: number;
  DUP_CNT: number;
  ST_CD: TeamStCd;
}

/** 할 일 요약(조건과 상관없이 모든 팀). */
export interface TeamSummaryRow {
  NOBASE_TEAM_CNT: number;
  NOBASE_MEMBER_CNT: number;
  DUP_CNT: number;
  PREV_SOON_CNT: number;
  NOMASTER_CNT: number;
  RECENT_HR_CNT: number;
}

/** 팀 표준 줄(SELECTED_YN=Y)과 고를 수 있는 후보(N)가 한 목록으로 온다. */
export interface StdGroupRow {
  ROLE_GROUP_ID: string;
  ROLE_GROUP_NM: string;
  SELECTED_YN: YN;
  DISABLED_RSN: DisabledRsn | null;
  ROLE_NMS: string | null;
  SCREEN_CNT: number;
  NEW_SCREEN_CNT: number;
  OTHER_TEAM_NMS: string | null;
}

/** PERSONAL_GRPS_JSON 의 원소(camelCase). */
export interface PersonalGroup {
  groupId: string;
  groupNm: string;
  endDate: string | null;
  overlapYn: YN;
}

export interface TeamMemberRow {
  USER_ID: string;
  USER_NM: string;
  TEAM_TP: TeamTp;
  START_ACTIVE_DATE: string | null;
  END_ACTIVE_DATE: string | null;
  HR_ST: HrSt;
  STD_GRP_NMS: string | null;
  /** PersonalGroup[] 의 JSON 문자열. */
  PERSONAL_GRPS_JSON: string | null;
  DUP_CNT: number;
  SCREEN_CNT: number;
  ST_CD: MemberStCd;
  /** 서버가 주는 살아 있음 판정. 없으면 기간으로 본다(model.liveMembers). */
  LIVE_YN?: YN;
}

export interface HrApplyRow {
  EVT_DT: string;
  EVT_TP: HrEvtTp;
  ORDER_NO: string | null;
  USER_ID: string;
  USER_NM: string;
  FROM_DEPT_CD: string | null;
  TO_DEPT_CD: string | null;
  APPLY_DESC: string | null;
  ALERT_CD: HrAlertCd;
}

export interface SaveResultRow {
  APPLY_ID: string | null;
  CHANGE_CNT: number;
}

export interface SaveImpactRow {
  GAIN_USER_CNT: number;
  LOSE_USER_CNT: number;
  SCREEN_CNT: number;
}

export interface SearchTeamsResult {
  teams: TeamRow[];
  summary: TeamSummaryRow[];
}

export interface SaveTeamStdParams {
  deptCd: string;
  add: string[];
  del: string[];
  /** 저장 때만 필수(5-1000자). 미리보기는 보내지 않는다. */
  applyMemo?: string;
  confirmLoss?: YN;
  /** Y = 아무것도 쓰지 않고 impact 만 받는다. */
  previewYn?: YN;
}

/** previewYn=Y 이면 impact 만, 아니면 result 만 온다. */
export interface SaveTeamStdResult {
  result: SaveResultRow[];
  impact: SaveImpactRow[];
}

export interface HrHistParams {
  /** 빈 값 = 전체. */
  deptCd?: string;
  /** yyyy-MM-dd. 요청에는 yyyyMMdd 로 보낸다(BPMN설계서 searchHrApplyHist). */
  fromDt: string;
  toDt: string;
}

export interface TeamStdApi {
  searchTeams(p: { st: TeamStFilter }): Promise<SearchTeamsResult>;
  searchTeamStd(p: { deptCd: string }): Promise<{ stdGroups: StdGroupRow[] }>;
  searchTeamMembers(p: { deptCd: string }): Promise<{ members: TeamMemberRow[] }>;
  searchHrApplyHist(p: HrHistParams): Promise<{ hrHist: HrApplyRow[] }>;
  saveTeamStd(p: SaveTeamStdParams): Promise<SaveTeamStdResult>;
}
