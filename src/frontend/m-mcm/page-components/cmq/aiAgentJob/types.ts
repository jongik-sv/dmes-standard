/** AI 예약(aiAgentJob) 화면·위젯 공용 타입. 설계 docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §5·§8. */
import type { UserQueryColumn } from "../../_userq/types";

export const SCREEN_ID = "aiAgentJob";
/** 포털이 여는 화면 ID(`<모듈>:<그룹>/<화면>`). */
export const PAGE_ID = "mcm:cmq/aiAgentJob";

export type RunStatus = "WAIT" | "RUN" | "DONE" | "DONE_NOAI" | "NO_DATA" | "BLOCKED" | "STOPPED" | "FAIL";
export type RepeatTp = "ONCE" | "DAILY" | "WEEKDAY" | "WEEKLY" | "MONTHLY";

export interface ResultRow {
  runId: string;
  title: string;
  jobNm: string;
  /** 대상일 yyyyMMdd. */
  baseDd: string;
  status: string;
  msg: string;
  schedAt: string;
  endedAt: string;
  ownerNm: string;
  read: boolean;
}

export interface ResultFact {
  key: string;
  label: string;
  text: string;
}

export interface ResultDetail extends ResultRow {
  /** false 면 자료 없음·실패처럼 안내만 있는 결과다. */
  hasReport: boolean;
  rowCnt: number;
  modelNm: string;
  columns: UserQueryColumn[];
  rows: Record<string, unknown>[];
  facts: ResultFact[];
  aiWritten: boolean;
  summary: string[];
  checks: string[];
  headline: string[];
}

export interface JobRow {
  jobId: string;
  jobNm: string;
  rptNm: string;
  scheduleDesc: string;
  useYn: string;
  nextRunAt: string;
  lastStatus: string;
  lastMsg: string;
  lastSchedAt: string;
  recvCnt: number;
  ownerUsrId: string;
  ownerNm: string;
  ownerDeptCd: string;
  ver: number;
}

export interface JobList {
  rows: JobRow[];
  /** 서버에서 AI 예약이 켜져 있는가. */
  enabled: boolean;
  stopped: boolean;
  maxJobs: number;
}

export interface ReportUser {
  userId: string;
  userNm: string;
  deptCd: string;
}

export interface ReportOption {
  rptId: string;
  rptNm: string;
  /** 보고서에 무엇이 나오는지 한 줄. */
  rptDesc: string;
  /** 예약할 수 없는 이유. 없으면 "". */
  denyReason: string;
  /** 등록자 기준으로 조회하는 레포트라 다른 사용자에게 보낼 수 없다. */
  ownerOnly: boolean;
  users: ReportUser[];
}

export interface JobForm {
  jobId: string;
  jobNm: string;
  rptId: string;
  repeatTp: RepeatTp;
  /** 1=월 … 7=일. */
  days: number[];
  dayOfMonth: string;
  /** 한 번만 실행할 날짜 yyyy-MM-dd. 되풀이하는 예약이면 "". */
  runDate: string;
  time: string;
  receivers: string[];
  ver: number | null;
}

export interface JobPreview {
  scheduleDesc: string;
  nextRuns: string[];
  /** 서버에서 AI 예약이 켜져 있는가. */
  enabled: boolean;
}

export interface JobFilter {
  keyword: string;
  useYn: string;
}
