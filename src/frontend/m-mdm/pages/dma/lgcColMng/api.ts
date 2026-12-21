/**
 * lgcColMng(기존 컬럼 관리) OASIS BFF 호출 — `POST /api/mdm/oasis/lgcColMng/{action}`.
 *
 * 호출 도우미는 columnMng 와 같다(`callOasisAt` + MDM 응답 해제). action 이름은 기능설계서 §6.2 와 같다.
 * 요청·응답 모양은 BE 와 맞추기 전 가정이다(types.ts 머리 주석). 배열은 params 에 싣지 않고 grid 로 보낸다(columnMng/api.ts saveColumn 주석).
 * 이번 단계는 탭 ① 기존 컬럼의 action 만 부른다. 탭 ②·③ 의 action 은 다음 단계에서 더한다.
 */
import { callOasisAt, type OasisCallOptions } from "@dk-oasis/shared/http";

import { MDM_OASIS_BASE, mdmFieldLabel, plainError } from "@/oasis-screen";

import { BATCH_SIZE } from "./helpers";
import type {
  BatchResult,
  ChangeResult,
  IdRow,
  JobStartResult,
  JobStatusResult,
  SearchParams,
  SearchResult,
  TableFilter,
  TablesResult,
  TypeRow,
  UploadParams,
  UploadResult,
  UploadRow,
  UploadTypeParams,
  UploadTypeResult,
  ViewResult,
} from "./types";

export const SERVICE_ID = "lgcColMng";

const OASIS: OasisCallOptions = { merge: "result", fieldLabel: mdmFieldLabel(), errorFactory: plainError };

type Rows = Record<string, unknown>[];

function call<T>(action: string, params: object, grids?: Record<string, { rows: Rows }>): Promise<T> {
  return callOasisAt<T>(MDM_OASIS_BASE, SERVICE_ID, action, params, grids, OASIS);
}

const idGrid = (ids: readonly number[]) => ({ ids: { rows: ids.map((lgcColId): IdRow => ({ lgcColId })) as unknown as Rows } });

/** 컬럼 목록 한 쪽(A-LIST). */
export function searchLegacy(params: SearchParams): Promise<SearchResult> {
  return call<SearchResult>("search", params);
}

/** 고른 컬럼을 쓰는 테이블(A-TBL). */
export function loadTables(columnName: string, filter: TableFilter): Promise<TablesResult> {
  return call<TablesResult>("tables", { columnName, filter });
}

/** 컬럼 상세(A-DETAIL). */
export function viewLegacy(columnName: string): Promise<ViewResult> {
  return call<ViewResult>("view", { columnName });
}

/** 컬럼 목록 엑셀 한 묶음(B-001). */
export function uploadChunk(params: UploadParams, rows: UploadRow[]): Promise<UploadResult> {
  return call<UploadResult>("upload", params, { rows: { rows: rows as unknown as Rows } });
}

/** 타입 파일 한 묶음(B-002). */
export function uploadTypeChunk(params: UploadTypeParams, rows: TypeRow[]): Promise<UploadTypeResult> {
  return call<UploadTypeResult>("uploadType", params, { rows: { rows: rows as unknown as Rows } });
}

/** 설명 다듬기 한 묶음(B-003). done 까지 화면이 반복한다. */
export function cleanBatch(batchSize: number = BATCH_SIZE): Promise<BatchResult> {
  return call<BatchResult>("clean", { batchSize });
}

/** 용어 대조(분해) 한 묶음(B-005). done 까지 화면이 반복한다. */
export function splitBatch(batchSize: number = BATCH_SIZE): Promise<BatchResult> {
  return call<BatchResult>("split", { batchSize });
}

/** 다듬은 설명 고치기(D-002). 고친 뒤 서버가 다시 분해한다. */
export function editClean(lgcColIds: readonly number[], cleanCmt: string): Promise<Record<string, unknown>> {
  return call<Record<string, unknown>>("editClean", { cleanCmt }, idGrid(lgcColIds));
}

/** 보류·제외·되돌리기(B-006). */
export function changeStat(
  action: "hold" | "exclude" | "release",
  lgcColIds: readonly number[],
  reason: string,
): Promise<ChangeResult> {
  return call<ChangeResult>(action, { reason }, idGrid(lgcColIds));
}

/** 경계 제안 작업 시작(B-004). ASSUMED: 탭 ① 은 대상 전체(all=true). */
export function boundaryStart(): Promise<JobStartResult> {
  return call<JobStartResult>("boundaryStart", { all: true });
}

/** LLM 작업 상태(B-004·B-101). */
export function inferStatus(jobId: string): Promise<JobStatusResult> {
  return call<JobStatusResult>("inferStatus", { jobId });
}

/** LLM 작업 멈춤. */
export function inferStop(jobId: string): Promise<JobStatusResult> {
  return call<JobStatusResult>("inferStop", { jobId });
}
