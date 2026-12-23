/** AI 예약(aiAgentJob) 화면·위젯 공용 타입. 설계 docs/superpowers/specs/2026-12-23-ai-scheduled-tasks-design.md §5·§8. */
import type { ReportDoc } from "@dk-oasis/shared/report-doc";

import type { UserQueryColumn } from "../../_userq/types";

export const SCREEN_ID = "aiAgentJob";
/** 포털이 여는 화면 ID(`<모듈>:<그룹>/<화면>`). */
export const PAGE_ID = "mcm:cmq/aiAgentJob";

/** AI 가 자료를 고르고 구성하는 보고서의 양식 ID(서버 DocPlan.REPORT_ID). */
export const AI_DOC = "AI_DOC";

export type RunStatus = "WAIT" | "RUN" | "DONE" | "DONE_NOAI" | "NO_DATA" | "BLOCKED" | "STOPPED" | "FAIL";
/** CRON 은 사용자가 crontab 식을 직접 정한 주기다. */
export type RepeatTp = "ONCE" | "DAILY" | "WEEKDAY" | "WEEKLY" | "MONTHLY" | "CRON";

export interface ResultRow {
  runId: string;
  title: string;
  jobNm: string;
  rptId: string;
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
  /** AI 가 구성한 보고서. 고정 양식이면 null. */
  doc: ReportDoc | null;
  /** 이 결과를 만든 요청·프롬프트·구성. 고정 양식이거나 남은 것이 없으면 null. */
  origin: ResultOrigin | null;
}

export interface ResultOrigin {
  jobNm: string;
  doc: JobDoc;
  /** 결과를 만들 때의 구성인가. false 면 결과에 남은 것이 없어 예약의 지금 구성을 받았다. */
  kept: boolean;
  /** 이미 되풀이하는 예약의 결과인가. */
  repeats: boolean;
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
  /** 담당자 기준으로 조회하는 레포트라 다른 사용자에게 보낼 수 없다. */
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
  /** repeatTp 가 CRON 일 때의 5칸 식. */
  cronExpr: string;
  /** 양식 고정 — 반복 예약을 다시 구성할 때 쪽·차트·표는 그대로 두고 기간과 조건만 바꾼다. */
  keepForm: boolean;
  receivers: string[];
  ver: number | null;
  /** AI 가 구성하는 보고서(rptId = AI_DOC)의 칸. 고정 양식이면 비어 있다. */
  doc: JobDoc;
}

export interface JobDoc {
  /** 무엇을 만들지 사용자가 쓴 말. */
  request: string;
  /** AI 가 쓰고 사용자가 고치는 기본 프롬프트. */
  prompt: string;
  /** 사용자가 더하는 프롬프트. */
  extra: string;
  /** 구성(JSON). 비면 아직 구성하지 않았다. */
  planJson: string;
  /** 구성한 뒤 요청이나 프롬프트를 고쳤다 — 저장하기 전에 다시 구성한다. */
  stale: boolean;
  /** 쪽 목록과 사용 자료(보이기만 한다). */
  outline: string[];
  tables: string[];
  /** 조회 조건에 고정된 날짜. 있으면 되풀이해도 늘 같은 기간을 조회한다. */
  fixedDates: string[];
}

/** AI 가 만든 구성. 저장하지 않은 값이다. */
export interface DocDraft {
  title: string;
  prompt: string;
  planJson: string;
  outline: string[];
  tables: string[];
  fixedDates: string[];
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
