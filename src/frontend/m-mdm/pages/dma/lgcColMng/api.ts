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
import type { ColumnInfo } from "@/layout/types";

import type {
  BatchResult,
  CandAddParams,
  CandAddResult,
  ChangeResult,
  DictColRow,
  EditCleanResult,
  MapCancelParams,
  MapCancelResult,
  MapSaveParams,
  MapSaveResult,
  SearchParams,
  SearchResult,
  TableFilter,
  TablesResult,
  TargetAddResult,
  TargetParams,
  TargetRemoveResult,
  TokenSimResult,
  UploadParams,
  UploadResult,
  ViewResult,
  CleanSuggestResult,
} from "./types";

export const SERVICE_ID = "lgcColMng";

const OASIS: OasisCallOptions = { merge: "result", fieldLabel: mdmFieldLabel(), errorFactory: plainError };

function call<T>(action: string, params: object, options: OasisCallOptions = OASIS): Promise<T> {
  return callOasisAt<T>(MDM_OASIS_BASE, SERVICE_ID, action, params, undefined, options);
}

/** 서버 거부 코드를 남기는 오류 — 맵핑 저장은 코드로 「강제 맵핑」 확인을 띄울지 정한다(helpers `isPhysConflict`). */
export class LgcCallError extends Error {
  readonly code: string | null;
  constructor(message: string, code: string | null) {
    super(message);
    this.name = "LgcCallError";
    this.code = code;
  }
}

const OASIS_CODED: OasisCallOptions = { ...OASIS, errorFactory: (message, code) => new LgcCallError(message, code) };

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

/** 체크한 컬럼명의 행만 용어 대조(2026-12-22) — 한 번에 끝난다(done). 미처리·용어 대기·분해 끝 행만 바꾸고 나머지는 skipped 로 센다. */
export function splitChecked(columnNames: readonly string[]): Promise<BatchResult> {
  return call<BatchResult>("split", { columnNames: [...columnNames] });
}

/** 용어 대상에 걸린 행만 다시 분해(2026-12-23, [재분해]) — 지금 용어 사전·직접 맞춤으로 옛 약어 단서를 다시 계산한다. 한 번에 끝난다. */
export function splitCands(candIds: readonly number[]): Promise<BatchResult> {
  return call<BatchResult>("split", { candIds: [...candIds] });
}

/** 전체 용어 대조 확인 창 수 — 다시 분해할 미처리·용어 대기·분해 끝 행 수(쓰지 않음). */
export async function splitTargetRows(): Promise<number> {
  const res = await call<BatchResult>("split", { dryRun: true });
  return res.targetRows ?? 0;
}

/** 다듬은 설명 고치기(D-002). 서버가 고친 행을 바로 다시 분해한다. revert=true 면 자동 다듬기 값으로 되돌린다. */
export function editClean(ids: readonly number[], cleanCmt: string, revert = false): Promise<EditCleanResult> {
  return call<EditCleanResult>("editClean", { ids: [...ids], cleanCmt, revert });
}

/** 보류·제외·되돌리기(B-006). 보류 사유는 MEMO, 제외 사유는 EXCL_RSN 에 들어간다. */
/** 설명 띄어쓰기 제안(LLM) — 넣거나(`retry` = 실패 버리고 다시) 진행·결과를 받는다. */
export function cleanSuggest(text: string, retry = false): Promise<CleanSuggestResult> {
  return call<CleanSuggestResult>("cleanSuggest", retry ? { text, retry: true } : { text });
}

export function changeStat(action: "hold" | "exclude" | "release", ids: readonly number[], reason: string): Promise<ChangeResult> {
  return call<ChangeResult>(action, { ids: [...ids], reason });
}

// ── 사람 맵핑(CONTRACT(map), types.ts 머리 주석) ─────────────────────────────

/** 사전 컬럼 찾기 한 번에 받을 최대 행 수. */
export const DICT_SEARCH_LIMIT = 200;

/** 컬럼 사전 검색(읽기). 물리명·논리명 부분 일치. */
export async function dictSearch(keyword: string, limit: number = DICT_SEARCH_LIMIT): Promise<DictColRow[]> {
  const res = await call<{ rows?: DictColRow[] }>("dictSearch", { keyword, limit });
  return res.rows ?? [];
}

/** 사전 검색 팝업(`ColumnPickModal`) 한 행 — 팝업 열 모양에 colId 를 덧붙인다. */
export type DictPickRow = ColumnInfo & { colId: number };

/** `dictSearch` 행을 `ColumnPickModal` 행 모양으로 바꾼다. 논리명은 표시명 칸에 보인다. */
export function toPickRow(r: DictColRow): DictPickRow {
  return {
    colId: r.colId,
    PHYS_NAME: r.physName,
    COLUMN_NAME: r.columnName,
    DISPLAY_NAME: r.columnName,
    DOMAIN_ID: r.domainId ?? 0,
    DOMAIN_NAME: r.domainName,
    DATA_TYPE: r.dataType,
    LENGTH: r.length,
    SCALE: r.scale,
  };
}

/** 맵핑 등록. 거부되면 `LgcCallError`(code 포함)를 던진다. */
export function mapSave(params: MapSaveParams): Promise<MapSaveResult> {
  return call<MapSaveResult>("mapSave", params, OASIS_CODED);
}

/** 맵핑 해제. */
export function mapCancel(params: MapCancelParams): Promise<MapCancelResult> {
  return call<MapCancelResult>("mapCancel", params);
}

// ── 등록 대상·낱말 유사도 ─────────────────────────────────────────────────────

/** 컬럼 등록 대상에 넣는다(B-008). 컬럼명이면 그 컬럼명의 행 전부, ID 면 그 행. 넣은 행 수. */
export function targetAdd(params: TargetParams): Promise<TargetAddResult> {
  return call<TargetAddResult>("targetAdd", params);
}

/** 컬럼 등록 대상에서 뺀다. 뺀 행 수. */
export function targetRemove(params: TargetParams): Promise<TargetRemoveResult> {
  return call<TargetRemoveResult>("targetRemove", params);
}

/** 분해 낱말마다 용어 의미 유사도(KURE, 상위 5개). cleanCmt 가 비면 대표 설명. 인코더가 꺼져도 오류가 아니다(encoderEnabled=false). */
export function tokenSim(columnName: string, cleanCmt?: string | null): Promise<TokenSimResult> {
  return call<TokenSimResult>("tokenSim", cleanCmt ? { columnName, cleanCmt } : { columnName });
}

/** 낱말을 용어 대상으로 올린다(편집). ASSUMED — P2 BE(`candAdd {words, lgcColIds}`) 진행 중. */
export function candAdd(params: CandAddParams): Promise<CandAddResult> {
  return call<CandAddResult>("candAdd", params);
}
