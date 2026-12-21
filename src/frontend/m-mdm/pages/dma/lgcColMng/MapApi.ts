/**
 * 탭 ③ 등록 대상 서버 호출 — `POST /api/mdm/oasis/lgcColMng/{action}`(기능설계서 §6.4). 호출 도우미는 api.ts 와 같다.
 * 사전 컬럼 찾기(`dictSearch`)·맵핑 해제(`mapCancel`)도 이 탭 파일만으로 서도록 여기 둔다(탭 ① 의 api.ts 와 같은 action).
 */
import { callOasisAt, type OasisCallOptions } from "@dk-oasis/shared/http";

import { MDM_OASIS_BASE, mdmFieldLabel, plainError } from "@/oasis-screen";

import type { ColumnInfo } from "@/layout/types";

import { SERVICE_ID } from "./api";
import type { DictColRow, MapCancelResult, MapBatchItem, MapBatchResult, TargetRemoveResult, TargetSearchParams, TargetSearchResult, TokenSimResult } from "./MapTypes";

const OASIS: OasisCallOptions = { merge: "result", fieldLabel: mdmFieldLabel(), errorFactory: plainError };

function call<T>(action: string, params: object): Promise<T> {
  return callOasisAt<T>(MDM_OASIS_BASE, SERVICE_ID, action, params, undefined, OASIS);
}

/** 등록 대상 목록 한 쪽. */
export async function targetSearch(params: TargetSearchParams): Promise<TargetSearchResult> {
  const res = await call<Partial<TargetSearchResult>>("targetSearch", params);
  return { rows: res.rows ?? [], totalCount: res.totalCount ?? 0, page: res.page, pageSize: res.pageSize, counts: res.counts ?? {} };
}

/** 분해 낱말 의미 유사도. `cleanCmt` 는 묶음 설명(`descKey`)을 보낸다. */
export async function tokenSim(columnName: string, cleanCmt: string | null): Promise<TokenSimResult> {
  const res = await call<Partial<TokenSimResult>>("tokenSim", { columnName, cleanCmt });
  return { ...res, tokens: res.tokens ?? [], encoderEnabled: res.encoderEnabled === true };
}

/** 맵핑 여러 건 — 항목마다 따로 저장한다. 실패 항목은 `message` 로 온다. */
export async function mapSaveBatch(items: MapBatchItem[]): Promise<MapBatchResult> {
  const res = await call<Partial<MapBatchResult>>("mapSaveBatch", { items });
  return { results: res.results ?? [], okCount: res.okCount ?? 0, failCount: res.failCount ?? 0 };
}

/** 등록 대상에서 뺀다(맵핑은 남는다). */
export function targetRemove(lgcColIds: number[]): Promise<TargetRemoveResult> {
  return call<TargetRemoveResult>("targetRemove", { lgcColIds });
}

/** 사전 컬럼 찾기 한 번에 받을 최대 행 수. */
export const MAP_DICT_LIMIT = 200;

/** 컬럼 사전 검색(읽기) — 논리명·물리명 부분 일치, 물리명이 같은 컬럼이 맨 앞. */
export async function mapDictSearch(keyword: string, limit: number = MAP_DICT_LIMIT): Promise<DictColRow[]> {
  const res = await call<{ rows?: DictColRow[] }>("dictSearch", { keyword, limit });
  return res.rows ?? [];
}

/** 사전 검색 팝업(`ColumnPickModal`) 한 행 — 팝업 열 모양에 colId 를 덧붙인다. */
export type MapPickRow = ColumnInfo & { colId: number };

/** `dictSearch` 행 → `ColumnPickModal` 행. 논리명은 표시명 칸에 보인다. */
export function toMapPickRow(r: DictColRow): MapPickRow {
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

/** 맵핑 해제 — 고른 행의 초안 맵핑을 지운다. */
export function mapCancelIds(lgcColIds: number[]): Promise<MapCancelResult> {
  return call<MapCancelResult>("mapCancel", { lgcColIds });
}
