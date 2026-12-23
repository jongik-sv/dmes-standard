/**
 * jobSchedMng(예약 작업 관리) 타입·상수. 설계 docs/superpowers/specs/2026-10-08-job-scheduler-design.md §7, 계획 Task 10·12.
 * @dk-oasis/shared 는 타입만 import 한다(m-mcm vitest 가 shared 런타임 없이 시험한다).
 */
import type { JobVarRow } from "@dk-oasis/shared/variable-table";

export const SCREEN_ID = "jobSchedMng";

/** AGENT 는 「AI 예약」 화면이 등록한다. 이 화면에서는 조회와 중지만 한다(서버도 저장·삭제·실행·재개를 거절한다). */
export type JobKind = "CODE" | "BPMN" | "QUERY" | "COLLECT" | "AGENT";
export const JOB_KINDS: readonly JobKind[] = ["CODE", "BPMN", "QUERY", "COLLECT", "AGENT"];

export const JOB_MODULES = ["MCM", "MDM", "MPP", "MLS", "MQC", "MPN"] as const;
export type JobModule = (typeof JOB_MODULES)[number];

export type RunStatus = "OK" | "FAIL" | "RUN" | "SKIP" | "TIMEOUT";
export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  OK: "정상",
  FAIL: "실패",
  RUN: "실행 중",
  SKIP: "건너뜀",
  TIMEOUT: "시간 초과",
};

/** 목록 한 줄(list 응답). CLOB 칸은 싣지 않는다. */
export interface JobListRow extends Record<string, unknown> {
  jobId: string;
  moduleCd: string;
  jobNm: string;
  jobKind: string;
  cronExpr: string;
  cronDesc: string;
  useYn: string;
  nextRunAt: string;
  lastStatus: string;
  lastServerNm: string;
  lastEndedAt: string;
  ownerTp: string;
  codeMissing: boolean;
}

/** 목록 그리드 행 — 서버 값에 표시용 글자를 더한다. */
export interface JobGridRow extends Record<string, unknown> {
  jobId: string;
  moduleCd: string;
  jobNm: string;
  jobKind: string;
  kindLabel: string;
  cronExpr: string;
  cronDesc: string;
  useYn: string;
  nextRun: string;
  lastStatus: string;
  lastServerNm: string;
  codeMissing: boolean;
}

/** get·save·setUse 의 def. 칸 이름은 서버(JobSchedMngService.defView)와 같다. */
export interface JobDef {
  jobId: string;
  moduleCd: string;
  jobNm: string;
  jobKind: string;
  serviceId: string;
  svcAction: string;
  cronExpr: string;
  cronDesc: string;
  useYn: string;
  configJson: string;
  varsJson: string;
  optsJson: string;
  /** 놓친 회차 한 번 실행 옵션 "Y"·"N" (서버 칼럼 MISFIRE_RUN_YN). */
  misfireRunYn: string;
  timeoutSec: number;
  nextRunAt: string;
  jobDesc: string;
  ownerTp: string;
  ver: number;
}

/** 실행 이력 한 줄(history 응답). */
export interface JobRunRow extends Record<string, unknown> {
  schedAt: string;
  triggerTp: string;
  status: string;
  serverNm: string;
  serviceTag: string;
  startedAt: string;
  endedAt: string;
  itemCnt: number | null;
  msg: string;
  reqUsrId: string;
}

/** 이력 그리드 행 — 서버 값에 구분 이름·소요 글자를 더한다. */
export interface JobRunGridRow extends Record<string, unknown> {
  rowId: string;
  schedAt: string;
  trigger: string;
  status: string;
  serverNm: string;
  serviceTag: string;
  startedAt: string;
  endedAt: string;
  duration: string;
  itemCnt: number | null;
  msg: string;
}

export interface HandlerRow {
  handlerId: string;
  moduleCd: string;
  handlerNm: string;
  defaultCron: string;
  varsJson: string;
  seenAt: string;
  missing: boolean;
}

export interface CronPreviewResult {
  valid: boolean;
  error?: string;
  desc?: string;
  next?: string[];
  minGapMin?: number;
}

export interface RunNowResult {
  accepted: boolean;
  message: string;
  runId: string;
}

/** collectData 응답의 한 행 — 수집 값 표 TB_MCM_JOB_COLLECT_DATA 한 칸(회차 SLOT·항목 키). */
export interface CollectDataRow {
  /** 수집 회차(yyyyMMddHHmm). */
  slot: string;
  itemKey: string;
  valueNum: number | null;
  valueTxt: string;
  /** 서버가 값을 쓴 시각(ISO). */
  collectedAt: string;
}

export interface CollectDataResult {
  rows: CollectDataRow[];
  truncated: boolean;
  /** 잘렸을 때 다음 쪽을 읽을 기준 SLOT(이 SLOT 보다 작은 행). */
  nextBeforeSlot: string;
  latestSlot: string;
  count: number;
}

/** collectData 요청 — 서버 JobSchedMngRequest 의 칸 이름 그대로다. */
export interface CollectDataQuery {
  jobId: string;
  days?: number;
  itemKey?: string;
  latestOnly?: boolean;
  limit?: number;
  beforeSlot?: string;
}

/** 수집 값 표의 그리드 행(최신 회차 보기). */
export type CollectLatestGridRow = {
  itemKey: string;
  value: string;
  collectedAt: string;
};

export interface JobListFilters {
  moduleCd: string;
  jobKind: string;
  useYn: string;
  lastStatus: string;
  keyword: string;
}

export const EMPTY_FILTERS: JobListFilters = { moduleCd: "", jobKind: "", useYn: "", lastStatus: "", keyword: "" };

/** save 요청 params. 서버 JobSchedMngRequest 의 칸 이름 그대로다(BPMN 의 action 은 예약 키라 svcAction). */
export interface JobSaveRequest {
  jobId: string;
  moduleCd: string;
  jobNm: string;
  jobKind: JobKind;
  serviceId?: string;
  svcAction?: string;
  cronExpr: string;
  useYn: "Y" | "N";
  configJson?: string;
  varsJson: string;
  optsJson?: string;
  misfireRunYn?: "Y" | "N";
  jobDesc?: string;
  timeoutSec: number;
  ver?: number;
  newJob: boolean;
}

export type { JobVarRow };
