/**
 * 탭 ③ 등록 대상(시안 3-B) 요청·응답·화면 상태 타입. 서버 계약은 기능설계서 §6.4(`targetSearch`·`mapSaveBatch`·`targetRemove`)·§6.3(`mapCancel`).
 * 탭 ① 맵핑(types.ts)과 같은 모양이지만 이 탭 파일만으로 서도록 따로 둔다.
 */
import type { ScoreGuide } from "@/score-guide";

import type { LgcTokenStatus } from "./types";

/** 맵핑 대상 사전 컬럼 — 있는 컬럼(colId) 또는 새로 만들 이름(logical·phys). */
export type MapTarget = { colId: number } | { logical: string; phys: string };

/** `dictSearch` 응답 한 행 — 컬럼 사전(TB_MDM_COLUMN) 한 컬럼. */
export interface DictColRow {
  colId: number;
  columnName: string;
  physName: string;
  domainId: number | null;
  domainName: string | null;
  dataType: string | null;
  length: number | null;
  scale: number | null;
}

/** `mapCancel` 응답. */
export interface MapCancelResult {
  canceled: number;
}

/** `targetSearch` 맵핑 상태 조건. 「전체」는 보내지 않는다. */
export type TargetMapStat = "UNMAPPED" | "DRAFT" | "CONFIRMED" | "MIXED";

/** 상태 탭 키 — 전체 + 맵핑 상태. */
export type TargetTab = "ALL" | TargetMapStat;

/** 등록 판정 조건(화면 안에서 받아 둔 쪽에만 건다). */
export type GateFilter = "" | "READY" | "DICT" | "UNKNOWN";

/** 행 맵핑 상태 — 맵핑 없음은 null. */
export type TargetRowMapStat = "DRAFT" | "CONFIRMED" | "MIXED" | null;

/** 분해 낱말 한 개(`targetSearch` 행의 `tokens`). 서버가 주지 않으면 `unknownWords` 로 대신한다. */
export interface TargetToken {
  surface: string;
  status: LgcTokenStatus | string | null;
  numeric?: boolean | null;
}

/** `targetSearch` 한 행 — (COLUMN_NAME, 다듬은 설명) 묶음. */
export interface TargetRow {
  key: string;
  columnName: string;
  cleanCmt: string | null;
  comments: string | null;
  /** 묶음 설명 = 다듬은 설명, 없으면 원문. `tokenSim` 에 이 값을 보낸다. */
  descKey?: string | null;
  rowCnt: number;
  tableCnt: number;
  lgcColIds: number[];
  propLogical: string | null;
  propPhys: string | null;
  placeholder: boolean;
  /** 사람 지정 이름 — 탭 ① 에서 새 이름으로 담은 이름(mdm V27). 있으면 가안 대신 처음 값이다. */
  regLogical?: string | null;
  regPhys?: string | null;
  /** 사람 지정 이름이 있는 행 수. */
  regCnt?: number;
  unknownWords: string[];
  tokens?: TargetToken[] | null;
  /** 쓸 물리명(사람 지정, 없으면 가안)과 같은 물리명의 사전 컬럼 ID. */
  dictColId: number | null;
  dictStat: string | null;
  mapColId: number | null;
  mapColName: string | null;
  mapColPhys: string | null;
  mapStat: TargetRowMapStat;
  mappedCnt?: number;
  mapColCnt?: number;
  typeText: string | null;
}

export interface TargetSearchParams {
  keyword?: string;
  mapStat?: TargetMapStat;
  page: number;
  pageSize: number;
}

export interface TargetSearchResult {
  rows: TargetRow[];
  totalCount: number;
  page?: number;
  pageSize?: number;
  counts: Partial<Record<"ALL" | TargetMapStat, number>>;
}

/** `tokenSim` 후보 용어 하나. */
export interface SimCandidate {
  termId: number;
  termName: string;
  abbr: string | null;
  score: number;
}

/** `tokenSim` 낱말 하나. */
export interface SimToken {
  seq?: number;
  surface: string;
  status: string | null;
  termId?: number | null;
  termName?: string | null;
  abbr?: string | null;
  matchScore?: number | null;
  candidates: SimCandidate[];
}

export interface TokenSimResult {
  columnName?: string;
  cleanCmt?: string | null;
  tokens: SimToken[];
  encoderEnabled: boolean;
  model?: string | null;
  /** 지금 모델의 점수 기준. 없으면 KURE-v1 기준. */
  scoreGuide?: Partial<ScoreGuide> | null;
}

/** `mapSaveBatch` 항목 하나. */
export interface MapBatchItem {
  lgcColIds: number[];
  target: MapTarget;
  force?: boolean;
}

/** `mapSaveBatch` 항목 결과. `code` 는 서버가 아직 싣지 않는다(있으면 쓴다). */
export interface MapBatchItemResult {
  index: number;
  ok: boolean;
  colId: number | null;
  created: boolean;
  mapped: number;
  message: string | null;
  code?: string | null;
}

export interface MapBatchResult {
  results: MapBatchItemResult[];
  okCount: number;
  failCount: number;
}

export interface TargetRemoveResult {
  removed: number;
}

/** 사람이 [찾기]로 고른 사전 컬럼. */
export interface MapPick {
  colId: number;
  columnName: string;
  physName: string;
}

/** 행 하나의 화면 입력 — 행 `key` 로 둔다. 값이 없으면 서버 가안 그대로. */
export interface TargetDraft {
  logical?: string;
  phys?: string;
  pick?: MapPick | null;
  /** 추천을 적용해 이름을 바꿨는가(판정 글 「등록 가능(추천 적용)」). */
  sugApplied?: boolean;
}

/** 등록 판정 종류 — 판정 순서대로. */
export type GateKind = "lock" | "pick" | "dict" | "unk" | "new";

export interface Gate {
  kind: GateKind;
  label: string;
}

/** 추천 — 모든 모르는 낱말에 후보가 있을 때만 만든다. */
export interface MapSuggestion {
  logical: string;
  phys: string;
  /** 「추천 …」 글(예: `약제·수량 → ABS_AGNT_PRVS_QTY`). */
  text: string;
}

/** 행 결과 칸 — 마지막 일괄 등록 결과. */
export interface RowResult {
  ok: boolean;
  text: string;
  /** 같은 물리명·다른 논리명이라 강제 연결로 다시 보낼 수 있는가. */
  conflict?: boolean;
}

/** 일괄 등록 보낼 항목과 빠지는 행. */
export interface BatchPlan {
  send: Array<{ key: string; columnName: string; item: MapBatchItem; kind: GateKind }>;
  skips: Array<{ key: string; columnName: string; why: string }>;
  link: number;
  create: number;
}
