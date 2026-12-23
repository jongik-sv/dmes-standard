/**
 * 탭 ② 용어 대상·내용 유추 서버 호출 — `POST /api/mdm/oasis/lgcColMng/{action}`(기능설계서 §6.2, 설계 §8·§9.2).
 * 호출 도우미는 api.ts·MapApi.ts 와 같다(MDM 응답 해제, data.result 펼침). 빈 칸은 여기서 기본값으로 채워 화면이 `undefined` 를 다루지 않게 한다.
 * `inferStatus`·`inferStop` 은 탭 ① 의 같은 이름 함수(api.ts, jobId 를 받는 옛 모양)와 달리 인자가 없는 계약 모양이다.
 */
import { callOasisAt, type OasisCallOptions } from "@dk-oasis/shared/http";

import { MDM_OASIS_BASE, mdmFieldLabel, plainError } from "@/oasis-screen";

import { SERVICE_ID } from "./api";
import { normalizeCandRow, normalizeCandView } from "./CandHelpers";
import type {
  CandAlignPart,
  CandAlignResult,
  CandCollectResult,
  CandDeleteResult,
  CandFixPayload,
  CandRegisterResult,
  CandSearchParams,
  CandSearchResult,
  CandView,
  CompoundSuggest,
  InferFixAction,
  InferModel,
  InferStartResult,
  InferStatus,
  RenamePreview,
  RenameResult,
  SplitPartPreview,
  TermLookupRow,
  WordCutResult,
} from "./CandTypes";

const OASIS: OasisCallOptions = { merge: "result", fieldLabel: mdmFieldLabel(), errorFactory: plainError };

function call<T>(action: string, params: object): Promise<T> {
  return callOasisAt<T>(MDM_OASIS_BASE, SERVICE_ID, action, params, undefined, OASIS);
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** 용어 대상 목록 한 쪽. */
export async function candSearch(params: CandSearchParams): Promise<CandSearchResult> {
  const res = await call<Partial<CandSearchResult>>("candSearch", params);
  return { rows: (res.rows ?? []).map(normalizeCandRow), totalCount: num(res.totalCount), counts: res.counts ?? {}, progress: res.progress ?? {}, keywordInfo: res.keywordInfo ?? null, terms: res.terms ?? [] };
}

/** 용어 대상 상세(KURE 후보·참고사항·검사 포함). */
export async function candView(candId: number): Promise<CandView> {
  return normalizeCandView(await call<CandView>("candView", { candId }));
}

/** 확인 저장(B-102). accept=true 면 유추 값을 그대로 확정한다(B-103). */
export function candSave(candId: number, fix: CandFixPayload, accept = false): Promise<unknown> {
  return call("candSave", accept ? { candId, fix, accept: true } : { candId, fix });
}

/** 사람 옛 약어 저장(2026-12-22) — 목록 「옛 약어」·유추 약어 단서 첫째. 빈 글이면 지워 계산 값으로 돌아간다. */
export function candOldAbbr(candIds: number[], oldAbbr: string | null): Promise<{ changed?: number; skipped?: number; oldAbbr?: string | null }> {
  const v = oldAbbr?.trim().toUpperCase() ?? "";
  return call("candHint", { candIds, target: "oldAbbr", oldAbbr: v === "" ? null : v });
}

/** 직접 맞추기 저장(2026-12-23) — 행의 설명 낱말마다 기존 컬럼명 조각을 정한다. 빈 목록이면 지우고 자동으로 돌아간다. sameRows 면 컬럼명·설명이 같은 행 모두. */
export function candAlign(candId: number, lgcColIds: readonly number[], parts: readonly CandAlignPart[], sameRows: boolean): Promise<CandAlignResult> {
  return call("candHint", { candId, target: "align", lgcColIds: [...lgcColIds], align: parts.map((p) => ({ surface: p.surface, at: [...p.at] })), sameRows });
}

/** 사람 힌트 저장(B-110) — 다음 유추에 넣는다. 빈 글이면 지운다. */
export function candHint(candIds: number[], hint: string | null): Promise<{ changed?: number; skipped?: number }> {
  const h = hint?.trim() ?? "";
  return call("candHint", { candIds, hint: h === "" ? null : h });
}

/** 사전 용어 찾기 — 용어명·약어·영문명·별칭·동의어(대소문자 무시). 검색어가 비면 서버를 부르지 않는다. */
export async function termLookup(keyword: string, limit: number): Promise<TermLookupRow[]> {
  const k = keyword.trim();
  if (k === "") return [];
  const res = await call<{ rows?: TermLookupRow[] }>("termLookup", { keyword: k, limit });
  return (res.rows ?? []).filter((r) => r != null && typeof r.termId === "number");
}

/** 덩어리 나누기 미리 보기 — 조각이 없으면 서버 제안 조각. 쓰지 않는다. */
export async function candSplitPreview(candId: number, parts?: string[]): Promise<SplitPartPreview[]> {
  const res = await call<{ parts?: SplitPartPreview[] }>("candSplit", parts && parts.length > 0 ? { candId, parts, dryRun: true } : { candId, dryRun: true });
  return (res.parts ?? []).filter((p) => p != null && typeof p.part === "string");
}

/** 덩어리 나누기 저장(B-111) — 덩어리는 나눔, 사전에 없는 조각은 용어 대상으로 걸린 행에 잇는다. */
export function candSplit(candId: number, parts: string[]): Promise<{ newCands?: number; linked?: number; resplit?: number }> {
  return call("candSplit", { candId, parts });
}

/** 낱말 바꾸기 미리 보기 — 덩어리마다 지금 자름·바꾼 뒤 자름. 쓰지 않는다. 낱말 검사가 걸리면 `problem`. */
export async function candRenamePreview(candId: number, newWords: string[]): Promise<RenamePreview> {
  const res = await call<Partial<RenamePreview>>("candRename", { candId, newWords, dryRun: true });
  return {
    problem: typeof res.problem === "string" && res.problem !== "" ? res.problem : null,
    newWords: res.newWords ?? [],
    chunks: (res.chunks ?? []).filter((c) => c != null && typeof c.chunk === "string").map((c) => ({
      chunk: c.chunk,
      rows: num(c.rows),
      before: c.before ?? [],
      after: c.after ?? [],
      afterUnknown: c.afterUnknown ?? [],
    })),
    carryTo: typeof res.carryTo === "string" && res.carryTo !== "" ? res.carryTo : null,
    carryNote: typeof res.carryNote === "string" && res.carryNote !== "" ? res.carryNote : null,
    oldRemove: res.oldRemove === true,
  };
}

/** 낱말 바꾸기(B-112) — 새 낱말 대상을 만들고 그 낱말이 든 걸린 행을 다시 자른다. */
export function candRename(candId: number, newWords: string[]): Promise<RenameResult> {
  return call("candRename", { candId, newWords });
}

/** 낱말로 자르기(B-113) — 모든 다듬은 설명에서 낱말을 잘라 낸다. dryRun 이면 행 수·설명 미리 보기만. */
/** 합치기·자르기 취소 — 사람이 넣은 낱말을 빼고 걸린 행을 다시 분해한다(`wordCut` + `undo`). */
export async function wordUncut(word: string): Promise<{ word: string; resplit: number; removed?: boolean }> {
  const res = await call<{ word?: string; resplit?: number; removed?: boolean }>("wordCut", { word, undo: true });
  return { word: res.word ?? word, resplit: res.resplit ?? 0, removed: res.removed ?? false };
}

export async function wordCut(word: string, dryRun: boolean): Promise<WordCutResult> {
  const res = await call<Partial<WordCutResult>>("wordCut", dryRun ? { word, dryRun: true } : { word });
  return {
    word: res.word ?? word,
    term: res.term === true,
    candId: res.candId ?? null,
    rows: num(res.rows),
    resplit: num(res.resplit),
    newCands: num(res.newCands),
    orphansRemoved: num(res.orphansRemoved),
    sample: (res.sample ?? []).filter((m) => m != null && typeof m.cleanCmt === "string").map((m) => ({
      cleanCmt: m.cleanCmt,
      before: m.before ?? [],
      after: m.after ?? [],
      afterPhys: m.afterPhys ?? null,
    })),
  };
}

/** 보류(B-105). */
export function candHold(candIds: number[], memo: string): Promise<unknown> {
  return call("candHold", { candIds, memo });
}

/** 반려 — 용어 아님(B-105). */
export function candReject(candIds: number[]): Promise<unknown> {
  return call("candReject", { candIds });
}

/** 보류·반려 되돌리기. */
export function candRelease(candIds: number[]): Promise<unknown> {
  return call("candRelease", { candIds });
}

/** 용어 대상 삭제 — 걸린 행이 없고 등록 끝·나눔이 아닌 대상만 서버가 지우고, 나머지는 까닭과 함께 건너뛴다. */
export async function candDelete(candIds: number[]): Promise<CandDeleteResult> {
  const res = await call<Partial<CandDeleteResult>>("candDelete", { candIds });
  return { deleted: res.deleted ?? [], skipped: res.skipped ?? [] };
}

/** 확인함 등록(B-104). 항목마다 따로 등록하고 결과를 돌려준다. */
export async function candRegister(candIds: number[], force = false): Promise<CandRegisterResult> {
  const res = await call<Partial<CandRegisterResult>>("candRegister", force ? { candIds, force } : { candIds });
  return { results: res.results ?? [], okCount: num(res.okCount), failCount: num(res.failCount) };
}

/** KURE 행 [별칭으로 등록](GB-101) — 확인 창 없이 그 용어의 별칭에 바로 넣는다. */
export function candAliasQuick(candId: number, termId: number): Promise<Record<string, unknown>> {
  return call("candAliasQuick", { candId, termId });
}

/** KURE 확인함 대상 행 [별칭으로 등록] — 사전은 그대로, 낱말 대상을 그 대상 별칭(확인함)으로 둔다. 등록은 대표를 먼저 한다. */
export function candAliasToCand(candId: number, repCandId: number): Promise<Record<string, unknown>> {
  return call("candAliasQuick", { candId, repCandId });
}

/** [등록 취소](GB-102) — 별칭에서 그 낱말을 빼고 대상을 되돌린다. */
export function candAliasCancel(candId: number): Promise<Record<string, unknown>> {
  return call("candAliasCancel", { candId });
}

/** 모르는 낱말 모으기 한 번 — 분해 결과에서 용어 대상을 채운다. done 까지 화면이 반복한다. restart 는 첫 호출만. */
export function candCollect(restart: boolean, chunkSize: number): Promise<CandCollectResult> {
  return call<CandCollectResult>("candCollect", { chunkSize, restart });
}

/** 낱말을 용어 대상에 직접 넣는다(탭 ① 에서 넘어온 낱말이 아직 대상이 아닐 때). */
export function candAdd(words: string[]): Promise<Record<string, unknown>> {
  return call("candAdd", { words });
}

/**
 * 유추 시작(B-101) — 고른 대상 또는 유추 전 전체. 곧바로 작업 ID 를 돌려준다. `modelId` 가 있으면 그 모델로 유추한다(없으면 기본 모델).
 * `fixAction` 이 있으면(합성어) 서버가 그 조치로 유추하고 구성 용어를 사전·확인함 대상에서 찾는다.
 * `hint` 가 있으면 서버가 고른 대상마다 사람 힌트로 먼저 저장한다(비면 기존 힌트 그대로, 전체 실행에는 넣지 않는다).
 */
export function inferStart(target: { candIds: number[] } | { all: true }, modelId?: string | null, hint?: string | null, fixAction?: InferFixAction): Promise<InferStartResult> {
  const h = hint?.trim() ?? "";
  return call<InferStartResult>("inferStart", { ...target, ...(modelId ? { modelId } : {}), ...(h !== "" && "candIds" in target ? { hint: h } : {}), ...(fixAction ? { fixAction } : {}) });
}

function inferModels(v: unknown): InferModel[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((m): m is Record<string, unknown> => m != null && typeof m === "object" && typeof (m as Record<string, unknown>).id === "string")
    .map((m) => ({
      id: String(m.id),
      label: typeof m.label === "string" && m.label !== "" ? m.label : String(m.id),
      model: typeof m.model === "string" ? m.model : String(m.id),
      isDefault: m.isDefault === true,
    }));
}

/** 유추 작업 상태 — 화면이 2초마다 부른다. */
export async function inferStatus(): Promise<InferStatus> {
  const r = await call<Partial<InferStatus>>("inferStatus", {});
  return {
    enabled: r.enabled === true,
    model: r.model ?? null,
    modelId: r.modelId ?? null,
    models: inferModels(r.models),
    defaultModel: r.defaultModel ?? null,
    running: r.running === true,
    jobId: r.jobId ?? null,
    done: num(r.done),
    left: num(r.left),
    failed: num(r.failed),
    current: r.current ?? null,
  };
}

/** 유추 멈춤 — 남은 낱말을 넣지 않는다. */
export function inferStop(): Promise<unknown> {
  return call("inferStop", {});
}

/** 참고 사전 한 묶음(B-106). 첫 묶음(first)에 서버가 같은 출처의 옛 행을 지운다. 행 열쇠는 시트 머리 글자 그대로(서버가 한글 머리도 받는다). */
export function refUploadChunk(params: { srcName: string; rows: Record<string, unknown>[]; first: boolean; last: boolean }): Promise<{ loaded?: number; skipped?: number }> {
  return call("refUpload", params);
}

/** 추천 합성어 찾기(B-107). */
export async function compoundSuggest(minRatio: number): Promise<CompoundSuggest[]> {
  // 결과가 목록 그대로(data.result = [...])여도 받도록 data 를 함께 편다. `{ rows }` 모양도 받는다.
  const res = await callOasisAt<{ rows?: CompoundSuggest[]; result?: unknown }>(MDM_OASIS_BASE, SERVICE_ID, "compoundSuggest", { minRatio }, undefined, {
    ...OASIS,
    merge: "data+result",
  });
  if (Array.isArray(res.rows)) return res.rows;
  return Array.isArray(res.result) ? (res.result as CompoundSuggest[]) : [];
}

/** 합성어 직접 추가(B-107) — 용어명과 약어 묶음만 넣으면 구성 용어는 서버가 사전에서 찾는다. */
export function compoundAdd(termName: string, abbrGroup: string): Promise<Record<string, unknown>> {
  return call("compoundAdd", { termName, abbrGroup });
}
