/**
 * lgcColMng(기존 컬럼 관리) OASIS BFF 호출 — `POST /api/mdm/oasis/lgcColMng/{action}`.
 *
 * 호출 도우미는 columnMng 와 같다(`callOasisAt` + MDM 응답 해제, data.result 펼침). action 이름은 기능설계서 §6.2 와 같다.
 * 이 서비스의 BE DTO 는 행 목록·ID 목록까지 모두 params 로 받는다(grid 를 쓰지 않는다, types.ts 머리 주석).
 * 이번 단계는 탭 ① 기존 컬럼의 action 만 부른다. 탭 ②·③ 의 action 은 다음 단계에서 더한다.
 */
import { callOasisAt, type OasisCallOptions } from "@dk-oasis/shared/http";

import { MDM_OASIS_BASE, mdmFieldLabel, plainError } from "@/oasis-screen";

import { BATCH_SIZE } from "./helpers";
import type {
  BatchResult,
  ChangeResult,
  EditCleanResult,
  JobStartResult,
  JobStatusResult,
  SearchParams,
  SearchResult,
  TableFilter,
  TablesResult,
  UploadParams,
  UploadResult,
  ViewResult,
} from "./types";

export const SERVICE_ID = "lgcColMng";

const OASIS: OasisCallOptions = { merge: "result", fieldLabel: mdmFieldLabel(), errorFactory: plainError };

function call<T>(action: string, params: object): Promise<T> {
  return callOasisAt<T>(MDM_OASIS_BASE, SERVICE_ID, action, params, undefined, OASIS);
}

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
export function uploadChunk(params: UploadParams): Promise<UploadResult> {
  return call<UploadResult>("upload", params);
}

/** 타입 파일 한 묶음(B-002). */
export function uploadTypeChunk(params: UploadParams): Promise<UploadResult> {
  return call<UploadResult>("uploadType", params);
}

/** 설명 다듬기 한 번(B-003). done 까지 화면이 반복한다. restart 는 첫 호출만. */
export function cleanBatch(restart: boolean, chunkSize: number = BATCH_SIZE): Promise<BatchResult> {
  return call<BatchResult>("clean", { chunkSize, restart });
}

/** 용어 대조(분해) 한 번(B-005). done 까지 화면이 반복한다. restart 는 첫 호출만. */
export function splitBatch(restart: boolean, chunkSize: number = BATCH_SIZE): Promise<BatchResult> {
  return call<BatchResult>("split", { chunkSize, restart });
}

/** 다듬은 설명 고치기(D-002). 서버가 고친 행을 바로 다시 분해한다. revert=true 면 자동 다듬기 값으로 되돌린다. */
export function editClean(ids: readonly number[], cleanCmt: string, revert = false): Promise<EditCleanResult> {
  return call<EditCleanResult>("editClean", { ids: [...ids], cleanCmt, revert });
}

/** 보류·제외·되돌리기(B-006). 보류 사유는 MEMO, 제외 사유는 EXCL_RSN 에 들어간다. */
export function changeStat(action: "hold" | "exclude" | "release", ids: readonly number[], reason: string): Promise<ChangeResult> {
  return call<ChangeResult>(action, { ids: [...ids], reason });
}

/** 경계 제안 작업 시작(B-004). ASSUMED — BE 미구현(P2). 탭 ① 은 대상 전체(all=true). */
export function boundaryStart(): Promise<JobStartResult> {
  return call<JobStartResult>("boundaryStart", { all: true });
}

/** LLM 작업 상태(B-004·B-101). ASSUMED — BE 미구현(P2). */
export function inferStatus(jobId: string): Promise<JobStatusResult> {
  return call<JobStatusResult>("inferStatus", { jobId });
}

/** LLM 작업 멈춤. ASSUMED — BE 미구현(P2). */
export function inferStop(jobId: string): Promise<JobStatusResult> {
  return call<JobStatusResult>("inferStop", { jobId });
}
