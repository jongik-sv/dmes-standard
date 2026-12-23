/**
 * termMng 화면의 OASIS BFF 호출 래퍼 — `POST /api/mdm/oasis/termMng/{action}`(design.md §1.2).
 *   - search  — 목록 조회(§3)
 *   - save    — 등록/수정(§4, 불변 규칙 I6·I7·I8). `aliasOf` 를 주면 [별칭으로 등록](결정 8 — 그 용어에 별칭만 더함)
 *   - delete  — 삭제
 *   - compare — 유사어 추천 1차+2차 결합(A-RECO, D4, 불변 규칙 I18)
 *   - execute — 재인코딩 배치(관리자 전용, D6)
 */
import { callOasisAt, type OasisCallOptions } from "@dk-oasis/shared/http";

import { MDM_OASIS_BASE, mdmFieldLabel, plainError } from "@/oasis-screen";
import type { ScoreGuide } from "@/score-guide";

import { partsCsv } from "./compound";
import type { CompoundInfo, RecommendCandidate, SaveImpact, TermForm, TermRow } from "./types";

const SERVICE = "termMng";

export interface TermSearchPayload {
  list?: TermRow[];
  /** 조건에 맞는 전체 건수 — 상한으로 잘렸으면 list 길이보다 크다. */
  totalCount?: number;
  /** 상한(limit)으로 잘렸는지. */
  truncated?: boolean;
}

export interface TermSavePayload {
  termId?: number;
  /** 경고 코드 — ENG_ABBR_DUP(약어 중복)·SYNONYM_CLASH(동의어·별칭 겹침, 문장은 synonymWarnings)·ALIAS_EXISTS(이미 별칭). */
  warnings?: string[];
  /** 동의어 겹침 경고 문장(결정 4) — 저장은 됐고, 화면이 그대로 보인다. */
  synonymWarnings?: string[];
  /** 저장했는지. 거짓이면 아무것도 쓰지 않았고 impact 를 확인받아 다시 보내야 한다(D-172 결정 14). 없으면 저장한 것이다. */
  saved?: boolean;
  /** 약어 변경 영향 — saved=false 일 때만 온다. */
  impact?: SaveImpact | null;
}

export interface RecommendPayload {
  candidates?: RecommendCandidate[];
  stage2Enabled?: boolean;
  /** 지금 모델의 점수 기준. 없으면 KURE-v1 기준. */
  scoreGuide?: Partial<ScoreGuide> | null;
  /** 합성어 확인 — 요청에 withCompound 를 실었을 때만 온다(D-172). */
  compound?: CompoundInfo;
}

export interface ReencodeBatchPayload {
  enabled?: boolean;
  processed?: number;
  remaining?: number;
  done?: boolean;
}

/**
 * 성공은 data 전체 위에 `data.result` 를 덮고, 거부는 일반 Error 다. 거부 문구는 meta.message 뒤에 errors[] 를
 * `- 항목명: 메시지`(항목명을 모르면 메시지만, 서버 field 코드는 안 보임)로 붙이고, 기본 문구에 든 메시지는 뺀다.
 */
const OASIS: OasisCallOptions = { merge: "data+result", fieldLabel: mdmFieldLabel(), errorFactory: plainError };

/**
 * OASIS `CactusRequestConverter` 는 `params` 의 각 값을 `TypedObject`(타입 힌트 없음)로 감싸는데,
 * 그 단일 인자 생성자는 값이 `null` 이면 "The type cannot be determined because object is null" 로
 * 즉시 죽는다(실측 확인, TermSaveRequest.termId·RecommendRequest.termId 가 신규 등록 시 null 이다).
 * null/undefined 키는 아예 실어 보내지 않는다(공통 계약 기본값 `omit: "nullish"`) — 서버 DTO 필드는 미지정 시 자연히 null 로 남는다.
 * `signal` 은 그대로 fetch 에 넘긴다(유사어 추천 디바운스 취소).
 */
function callAction<T>(
  action: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  return callOasisAt<T>(MDM_OASIS_BASE, SERVICE, action, params, undefined, { ...OASIS, signal });
}

/** action=search — §3 S-001~S-003. `limit` 은 조건이 하나도 없을 때만 서버가 적용하는 행 수 상한이다(R1). 비우면 상한 없음. */
export async function searchTerms(
  keyword: string,
  systems: string,
  context: string,
  limit?: number,
): Promise<TermSearchPayload> {
  return callAction<TermSearchPayload>("search", { keyword, systems, context, limit });
}

/**
 * action=save — §4 D-001~D-011. synonyms/aliases/systems 는 콤마 구분 원본 문자열 그대로 보낸다.
 * 구성 용어(D-172)는 ID 를 순서대로 쉼표로 이어 `partIds` 로 보낸다("" 면 단일어) — 있으면 서버가 약어를 구성 용어 약어로 채운다.
 * `baseRev` 는 조회한 때의 값 지문 — 그사이 다른 화면이 이 용어를 바꿨으면 서버가 저장을 거절한다(2026-12-22).
 * `impactConfirmed` 는 약어 변경 영향 목록을 사람이 확인한 뒤 다시 보낼 때만 싣는다(결정 14).
 */
export async function saveTerm(form: TermForm, impactConfirmed = false): Promise<TermSavePayload> {
  return callAction<TermSavePayload>("save", {
    termId: form.termId,
    termName: form.termName,
    senseNo: form.senseNo === "" ? null : Number(form.senseNo),
    definition: form.definition,
    context: form.context,
    engName: form.engName,
    engAbbr: form.engAbbr,
    synonyms: form.synonyms,
    aliases: form.aliases,
    systems: form.systems,
    stdBasis: form.stdBasis,
    partIds: partsCsv(form.parts),
    impactConfirmed: impactConfirmed ? true : undefined,
    baseRev: form.termId != null ? form.rev : undefined,
  });
}

/**
 * [별칭으로 등록](결정 8) — 새 용어를 만들지 않고 `word` 를 용어 `targetTermId` 의 별칭 끝에 더한다(2026-12-21 — 별칭 = MES 안 같은 단어의 다른 말, 동의어 = 다른 시스템의 말). 같은 save 동작(권한)이다.
 * 서버가 대상 용어를 읽고 더해 저장한다(화면이 대상 용어 전체를 다시 보내지 않는다 — 정의 없는 표준 용어도 되고, 그 사이 다른 저장을 덮지 않는다).
 */
export async function addAliasTo(targetTermId: number, word: string): Promise<TermSavePayload> {
  return callAction<TermSavePayload>("save", { aliasOf: targetTermId, termName: word });
}

/** action=delete. */
export async function deleteTerm(termId: number): Promise<void> {
  await callAction<Record<string, unknown>>("delete", { termId });
}

/** 추천 개수(1~100). 비우면 서버 설정(기본 5)을 쓴다. */
export interface RecommendCounts {
  stage1TopN?: number;
  stage2TopN?: number;
}

/** 합성어 확인을 함께 받을 때(D-172) — 지금 입력한 영문 약어(옛 약어로 구성 후보를 찾는다)와 고른 구성 용어 ID(쉼표 구분). */
export interface RecommendCompound {
  engAbbr: string;
  partIds: string;
}

/**
 * action=compare(method=recommend) — A-RECO. 디바운스 취소를 위해 signal 을 그대로 전달한다.
 * 2차(의미) 질의는 「표기 (영문명)」으로 만든다(결정 7) — 정의는 보내지 않는다.
 * `compound` 를 주면 합성어 확인(구성 후보·자동 약어·같은 구성 합성어·문제)도 함께 받는다(D-172).
 */
export async function recommend(
  termId: number | null,
  termName: string,
  engName: string,
  signal?: AbortSignal,
  counts?: RecommendCounts,
  compound?: RecommendCompound,
): Promise<RecommendPayload> {
  return callAction<RecommendPayload>(
    "compare",
    {
      termId,
      termName,
      engName,
      stage1TopN: counts?.stage1TopN,
      stage2TopN: counts?.stage2TopN,
      ...(compound ? { withCompound: true, engAbbr: compound.engAbbr, partIds: compound.partIds } : {}),
    },
    signal,
  );
}

/** action=execute(method=reencodeBatch) — 관리자 전용, 청크 폴링(D6). */
export async function reencodeBatch(chunkSize = 500): Promise<ReencodeBatchPayload> {
  return callAction<ReencodeBatchPayload>("execute", { chunkSize });
}
