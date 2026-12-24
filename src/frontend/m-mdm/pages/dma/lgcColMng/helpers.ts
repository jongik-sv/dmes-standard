/**
 * lgcColMng 순수 도우미 — 묶음 나누기, 올리기 머리 검사(XV-001)·결과 글, 조회조건 → params, 상태 배지, 반복 호출.
 * React 를 쓰지 않으므로 시험이 화면 없이 부른다(tests/dma/lgcColMng/helpers.test.ts).
 */
import type { SearchFoldCondition } from "@dk-oasis/shared/layout";
import { missingExcelHeaders } from "@dk-oasis/shared/utils";

import {
  CAND_STAT_LABEL,
  DICT_STAT_LABEL,
  MAP_FILTER_OPTIONS,
  MAP_PHYS_CONFLICT_CODE,
  MAP_STAT_LABEL,
  PROC_STAT_LABEL,
  REG_TARGET_OPTIONS,
  SPLIT_FILTER_OPTIONS,
  type BatchResult,
  type DictStat,
  type LegacyFilter,
  type MapCancelParams,
  type MapEntry,
  type MapSaveParams,
  type MapStat,
  type MapSuggest,
  type MapTarget,
  type ProcStat,
  type SearchParams,
  type SplitToken,
} from "./types";

/** 올리기 한 묶음의 행 수(설계 §13, 서버 상한 5,000). */
export const UPLOAD_CHUNK = 2000;
/** 컬럼 목록 한 쪽의 행 수(§3.2). */
export const PAGE_SIZE = 200;
/** 「기존 컬럼」 목록 한 쪽 행 수 고르기 — 서버 상한(MAX_PAGE_SIZE 1000)까지 */
export const LEGACY_PAGE_SIZE_OPTIONS = [100, 200, 500, 1000];
/** `clean`·`split` 한 번 호출의 설명 종류 수(설계 §7.2, 서버 최대 2,000). */
export const BATCH_SIZE = 500;
/** LLM 작업 상태 조회 간격(§6.1 B-101). */
export const JOB_POLL_MS = 2000;

// ── 묶음 나누기 ────────────────────────────────────────────────────────────

/** 행을 `size` 개씩 나눈다. 빈 목록은 빈 배열. */
export function chunkRows<T>(rows: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error(`묶음 크기는 1 이상의 정수여야 합니다(받은 값: ${size}).`);
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

// ── 원천 시스템 ─────────────────────────────────────────────────────────

/** 조회 조건 「원천 시스템」 콤보 — 올라온 시스템. 고른 값이 목록에 없어도 빠지지 않게 끝에 둔다. */
export function srcSysOptions(systems: readonly string[], selected = ""): { value: string; label: string }[] {
  const all = selected && !systems.includes(selected) ? [...systems, selected] : systems;
  return [{ value: "", label: "전체" }, ...all.map((s) => ({ value: s, label: s }))];
}

/** 올릴 때 적은 시스템 이름 검사 — 서버 `LgcColRules.srcSysName` 과 같다. 통과(빈 값 포함)하면 null. */
export function checkSrcSysName(name: string): string | null {
  const n = name.trim().toUpperCase();
  return n === "" || /^[0-9A-Z가-힣_-]{1,10}$/.test(n) ? null : "한글·영문·숫자·_·- 로 10자까지 입력하세요.";
}

// ── 올리기 머리 검사·결과 글 ───────────────────────────────────────────────

export const LEGACY_REQUIRED = ["OWNER", "TABLE_NAME", "COLUMN_NAME"] as const;
export const TYPE_REQUIRED = ["OWNER", "TABLE_NAME", "COLUMN_NAME", "DATA_TYPE"] as const;

/**
 * XV-001 — 컬럼 목록 엑셀 머리 검사. 통과하면 null. 서버도 같은 문구로 다시 본다.
 * 빈 키(XV-002)·중복(XV-003)은 서버가 묶음을 넘어서 센다. 화면은 행을 거르지 않고 그대로 보낸다.
 */
export function checkLegacyHeader(header: readonly string[]): string | null {
  return missingExcelHeaders(header, LEGACY_REQUIRED).length > 0
    ? "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다."
    : null;
}

/** 타입 파일 머리 검사(설계 §13, 서버 문구와 같다). 통과하면 null. */
export function checkTypeHeader(header: readonly string[]): string | null {
  return missingExcelHeaders(header, TYPE_REQUIRED).length > 0
    ? "타입 파일 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME, DATA_TYPE 이 있어야 합니다."
    : null;
}

const num = (v: number | null | undefined) => (v ?? 0).toLocaleString();

/** 건너뛴 행 알림(XV-002·003) — 서버 회차 누계로. 없으면 빈 배열. */
export function skippedNotes(r: { skipCnt?: number | null; dupCnt?: number | null }): string[] {
  const notes: string[] = [];
  if ((r.skipCnt ?? 0) > 0) notes.push(`빈 값이 있는 행 ${num(r.skipCnt)}개는 건너뛰었습니다.`);
  if ((r.dupCnt ?? 0) > 0) notes.push(`같은 키 행 ${num(r.dupCnt)}개는 뒤 행을 썼습니다.`);
  return notes;
}

/** 올리기 끝 알림(§9) — 마지막 묶음 응답(회차 누계)으로. */
export function uploadDoneMessage(r: { rowCnt?: number; newCnt?: number; chgCnt?: number; delCnt?: number }): string {
  return `${num(r.rowCnt)}행을 읽었습니다. 새로 ${num(r.newCnt)} · 바뀜 ${num(r.chgCnt)} · 원본에 없음 ${num(r.delCnt)}`;
}

/** 타입 파일 끝 알림 — 회차 누계(chgCnt = 채운 행, missCnt = 못 찾은 행)와 덮지 않은 직접 입력 행. */
export function typeDoneMessage(r: { rowCnt?: number; chgCnt?: number; missCnt?: number }, keptManual: number): string {
  const kept = keptManual > 0 ? ` · 직접 입력이라 그대로 둠 ${num(keptManual)}` : "";
  return `${num(r.rowCnt)}행을 읽었습니다. 타입 채움 ${num(r.chgCnt)} · 기존 컬럼에 없음 ${num(r.missCnt)}${kept}`;
}

/** 머리(A-HEAD)의 회차 한 줄. 없으면 null. */
export function loadLine(kind: string, load: { loadId: number; fileName?: string | null; loadedAt?: string | null; rowCnt?: number } | null): string | null {
  if (!load) return null;
  const at = load.loadedAt ? ` · ${load.loadedAt.replace("T", " ").slice(0, 16)}` : "";
  return `${kind} 회차 ${load.loadId} · ${load.fileName ?? "-"} · ${num(load.rowCnt)}행${at}`;
}

/**
 * 머리(A-HEAD)의 적재 줄. 회차는 파일 하나의 행 수라 전체로 읽히지 않게 「최근 적재」 로 시작한다. 회차가 없으면 「적재 회차 없음」.
 */
export function loadHeadText(lines: readonly (string | null)[]): string {
  const shown = lines.filter((l): l is string => !!l);
  return shown.length > 0 ? `최근 적재: ${shown.join("  /  ")}` : "적재 회차 없음";
}

/**
 * 머리(A-HEAD)의 조회 결과 건수 — `search` 의 rowStateCounts.ALL(테이블·컬럼 행)과 stateCounts.ALL(컬럼명 수).
 * 둘 다 조회 조건을 따르므로 「조회 결과」 라 부른다. 행 수를 모르면 null.
 */
export function resultCountText(rowAll: number | null | undefined, groupAll: number | null | undefined): string | null {
  if (rowAll == null) return null;
  const groups = groupAll == null ? "" : ` · 컬럼명 ${num(groupAll)}종`;
  return `조회 결과 ${num(rowAll)}행${groups}`;
}

// ── 조회조건 → params ──────────────────────────────────────────────────────

/** 접힌 조회조건 요약 — 값이 있는 조회 칸만 칸 순서대로. 상태는 상태 탭에 늘 보이므로 넣지 않는다. */
export function filledConditions(f: LegacyFilter): SearchFoldCondition[] {
  const labelOf = (options: readonly { value: string; label: string }[], v: string) => options.find((o) => o.value === v)?.label ?? v;
  return [
    { label: "원천 시스템", value: f.srcSys },
    { label: "테이블 묶음", value: f.tblGrp },
    { label: "테이블명", value: f.tableName.trim() },
    { label: "컬럼명·설명", value: f.keyword.trim() },
    { label: "분해 결과", value: f.splitFilter && labelOf(SPLIT_FILTER_OPTIONS, f.splitFilter) },
    { label: "등록 대상", value: f.regTarget && labelOf(REG_TARGET_OPTIONS, f.regTarget) },
    { label: "맵핑", value: f.mapStat && labelOf(MAP_FILTER_OPTIONS, f.mapStat) },
  ].filter((c) => c.value !== "");
}

/** A-FILTER → `search` params. 빈 조건은 빼고 글은 앞뒤 공백을 뺀다. 화면 쪽 번호(0부터)를 서버 쪽 번호(1부터)로 바꾼다. */
export function toSearchParams(f: LegacyFilter, uiPage: number, pageSize: number = PAGE_SIZE): SearchParams {
  const p: SearchParams = { page: uiPage + 1, pageSize };
  if (f.srcSys) p.srcSys = f.srcSys;
  const tblGrp = f.tblGrp.trim();
  if (tblGrp) p.tblGrp = tblGrp;
  const tableName = f.tableName.trim();
  if (tableName) p.tableName = tableName;
  const keyword = f.keyword.trim();
  if (keyword) p.keyword = keyword;
  if (f.splitFilter) p.splitFilter = f.splitFilter;
  if (f.status) p.procStat = f.status;
  if (f.regTarget) p.regTarget = f.regTarget;
  if (f.mapStat) p.mapStat = f.mapStat;
  return p;
}

// ── 배지 ───────────────────────────────────────────────────────────────────

/** 배지 색 이름. shared `Badge` 의 tone 과 같다. GridBadge 는 `badgeColors` 로 바꾼다. */
export type Tone = "neutral" | "primary" | "success" | "warning" | "danger";

export interface BadgeSpec {
  label: string;
  tone: Tone;
}

const PROC_STAT_TONE: Record<ProcStat, Tone> = {
  NEW: "neutral",
  TERM_WAIT: "warning",
  SPLIT: "primary",
  NAMED: "success",
  RULED: "success",
  MIGRATED: "success",
  HOLD: "warning",
  EXCLUDED: "neutral",
};

/** 기존 컬럼 상태 배지(G-001·T-007). 모르는 코드는 코드 그대로 회색. */
export function procStatBadge(stat: string | null | undefined): BadgeSpec {
  if (!stat) return { label: "", tone: "neutral" };
  const known = stat in PROC_STAT_LABEL ? (stat as ProcStat) : null;
  return known ? { label: PROC_STAT_LABEL[known], tone: PROC_STAT_TONE[known] } : { label: stat, tone: "neutral" };
}

/** 사전 대응 배지(G-007·G-304). */
export function dictStatBadge(stat: DictStat | string | null | undefined): BadgeSpec | null {
  if (!stat) return null;
  if (stat === "EXISTS") return { label: DICT_STAT_LABEL.EXISTS, tone: "success" };
  if (stat === "NEW") return { label: DICT_STAT_LABEL.NEW, tone: "primary" };
  if (stat === "BLOCKED") return { label: DICT_STAT_LABEL.BLOCKED, tone: "danger" };
  return { label: stat, tone: "neutral" };
}

/**
 * 용어 분해 칩(D-003). 등록 용어(MATCHED·SYNONYM) 파랑, 용어 대상(CANDIDATE) 주황, 모르는 낱말·약어 없음 회색 `***`.
 * 숫자 토큰은 회색으로 글자만 보인다. `toCand` 면 눌러서 용어 대상 탭으로 옮길 수 있다.
 */
export function tokenChip(t: Pick<SplitToken, "surface" | "status" | "abbr" | "numeric">): BadgeSpec & { abbr: string; toCand: boolean } {
  if (t.numeric) return { label: t.surface, tone: "neutral", abbr: "", toCand: false };
  if (t.status === "MATCHED" || t.status === "SYNONYM") return { label: t.surface, tone: "primary", abbr: t.abbr ?? "", toCand: false };
  if (t.status === "CANDIDATE") return { label: t.surface, tone: "warning", abbr: t.abbr || "***", toCand: true };
  return { label: t.surface, tone: "neutral", abbr: t.abbr || "***", toCand: t.status === "UNKNOWN" };
}

/** 분해 토큰 중 등록되지 않은 낱말 수(숫자 토큰 제외) — 등록 용어(MATCHED·SYNONYM)가 아닌 것. */
export function unregisteredCount(tokens: readonly Pick<SplitToken, "status" | "numeric">[]): number {
  return tokens.filter((t) => !t.numeric && t.status !== "MATCHED" && t.status !== "SYNONYM").length;
}

/**
 * 상세의 컬럼 등록 가능 여부 줄(시안 1). 분해 결과가 없으면 null.
 * 미등록 낱말이 있거나 사전 대응이 「등록 불가」 면 불가, 아니면 가능.
 */
export function registerGate(
  tokens: readonly Pick<SplitToken, "status" | "numeric">[] | null | undefined,
  dictStat: string | null | undefined,
): BadgeSpec | null {
  if (!tokens || tokens.length === 0) return null;
  const n = unregisteredCount(tokens);
  if (n > 0) return { label: `컬럼 등록 불가 — 미등록 용어 ${n}개`, tone: "warning" };
  if (dictStat === "BLOCKED") return { label: "컬럼 등록 불가 — 사전 대응 막힘", tone: "warning" };
  return { label: "컬럼 등록 가능", tone: "success" };
}

/** 「용어 대상·내용 유추로」 가 열 낱말 — 용어 대상 탭으로 옮길 수 있는 첫 토큰. 없으면 빈 글. */
export function firstCandWord(tokens: readonly Pick<SplitToken, "surface" | "status" | "abbr" | "numeric">[] | null | undefined): string {
  const t = (tokens ?? []).find((x) => tokenChip(x).toCand);
  return t?.surface ?? "";
}

/** 용어 대상 상태 이름. */
export function candStatLabel(stat: string | null | undefined): string {
  return stat && stat in CAND_STAT_LABEL ? CAND_STAT_LABEL[stat as keyof typeof CAND_STAT_LABEL] : (stat ?? "");
}

/** GridBadge 색 — 화면 표준 배지 색 표(screen-patterns §배지 색). neutral 은 muted. */
export function badgeColors(tone: Tone): { bg?: string; color?: string; muted?: boolean } {
  if (tone === "neutral") return { muted: true };
  return { bg: `var(--color-${tone}-soft)`, color: `var(--color-${tone})` };
}

// ── 목록 칸 글 ─────────────────────────────────────────────────────────────

/** G-003 — 「3」, 설명이 갈리면 「3 · 설명 2개」. */
export function tableCntText(tableCnt: number | null | undefined, descCnt: number | null | undefined): string {
  const base = String(tableCnt ?? 0);
  return (descCnt ?? 0) > 1 ? `${base} · 설명 ${descCnt}개` : base;
}

/** G-005 — 최빈 타입. 테이블마다 갈려도 가장 많은 타입 하나만 보인다(2026-12-21 사용자 결정). */
export function typeCellText(typeText: string | null | undefined, _typeCnt?: number | null): string {
  return typeText ?? "";
}

/** G-006 — 새 물리명. 갈리면 「여러 개(n)」. */
export function propPhysText(propPhys: string | null | undefined, physCnt: number | null | undefined): string {
  return (physCnt ?? 0) > 1 ? `여러 개(${physCnt})` : (propPhys ?? "");
}

/** T-005 — PK 순서. 「PK3」, 아니면 빈칸. */
export function pkText(pkSeq: number | null | undefined): string {
  return pkSeq != null && pkSeq > 0 ? `PK${pkSeq}` : "";
}

/** 관련 테이블 행을 원천 시스템별로 센다. 빈 값은 「기타」. */
export function countBySrcSys(rows: readonly { srcSys?: string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = r.srcSys || "기타";
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

const SRC_ORDER = ["MES", "APS", "DMES"];

/** 관련 테이블 머리의 원천 시스템별 수 — 「(MES 158 · APS 57)」. 시안 1 처럼 MES·APS 는 0 이어도 보이고, 그 밖은 있을 때만. */
export function srcSysBreakdownText(counts: Record<string, number> | null | undefined): string {
  if (!counts) return "";
  const keys = [...SRC_ORDER.filter((k) => k !== "DMES" || (counts[k] ?? 0) > 0), ...Object.keys(counts).filter((k) => !SRC_ORDER.includes(k)).sort()];
  return `(${keys.map((k) => `${k} ${num(counts[k])}`).join(" · ")})`;
}

/** T-008 — 확인 표시. */
export function tableChecks(r: { descDiff?: boolean; typeDiff?: boolean; exclCand?: boolean }): string {
  const marks: string[] = [];
  if (r.descDiff) marks.push("설명 다름");
  if (r.typeDiff) marks.push("타입 다름");
  if (r.exclCand) marks.push("제외 후보");
  return marks.join(" · ");
}

/** 관련 테이블 필터 단추 글 — 건수가 있으면 「설명 다름 2」. */
export function tableFilterOptions(
  filters: readonly { value: string; label: string }[],
  counts: Partial<Record<string, number>> | null | undefined,
): { value: string; label: string }[] {
  return filters.map((f) => (counts?.[f.value] == null ? f : { value: f.value, label: `${f.label} ${counts[f.value]}` }));
}

// ── 반복 호출 ──────────────────────────────────────────────────────────────

export interface BatchProgress {
  /** 지금까지 처리한 수. */
  processed: number;
  /** 서버가 알린 남은 수. */
  remaining: number;
}

/**
 * `done` 이 올 때까지 `step` 을 부른다(`clean`·`split`). 부를 때마다 누계를 `onStep` 으로 알린다.
 * `shouldStop()` 이 참이면 다음 호출 전에 멈춘다. done 이 아닌데 처리 0건이면 같은 자리를 도는 것이므로 오류로 멈춘다.
 */
export async function runUntilDone(
  step: () => Promise<BatchResult>,
  onStep: (p: BatchProgress) => void,
  shouldStop: () => boolean = () => false,
): Promise<BatchProgress & { stopped: boolean }> {
  let processed = 0;
  let remaining = 0;
  for (;;) {
    if (shouldStop()) return { processed, remaining, stopped: true };
    const r = await step();
    const n = r.processed ?? 0;
    processed += n;
    remaining = r.remaining ?? 0;
    onStep({ processed, remaining });
    if (r.done) return { processed, remaining, stopped: false };
    if (n === 0) throw new Error(`서버가 더 처리하지 않습니다(남은 ${remaining.toLocaleString()}건). 잠시 뒤 다시 실행하세요.`);
  }
}

/** 진행률(0~100). 전체가 0 이면 100. */
export function percent(done: number, total: number): number {
  if (total <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

/**
 * 행을 `size` 개씩 차례로 보낸다. `send` 는 묶음과 (순번, 마지막 여부)를 받는다. 보낸 행 수를 `onProgress` 로 알린다.
 * 마지막 묶음의 응답을 돌려준다. 행이 없으면 보내지 않고 null.
 */
export async function sendInChunks<R, Res>(
  rows: readonly R[],
  size: number,
  send: (chunk: R[], info: { seq: number; last: boolean }) => Promise<Res>,
  onProgress: (sent: number, total: number) => void = () => {},
): Promise<Res | null> {
  const chunks = chunkRows(rows, size);
  let sent = 0;
  let res: Res | null = null;
  for (let seq = 0; seq < chunks.length; seq += 1) {
    res = await send(chunks[seq], { seq, last: seq === chunks.length - 1 });
    sent += chunks[seq].length;
    onProgress(sent, rows.length);
  }
  return res;
}

/** split 누계(§9 분해 끝 알림). notCleaned 는 마지막 응답 값. */
export interface SplitTally {
  termWaitRows: number;
  splitRows: number;
  newCands: number;
  notCleaned: number;
}

export const EMPTY_TALLY: SplitTally = { termWaitRows: 0, splitRows: 0, newCands: 0, notCleaned: 0 };

/** split 응답 하나를 누계에 더한다. */
export function addSplitTally(acc: SplitTally, r: BatchResult): SplitTally {
  return {
    termWaitRows: acc.termWaitRows + (r.termWaitRows ?? 0),
    splitRows: acc.splitRows + (r.splitRows ?? 0),
    newCands: acc.newCands + (r.newCands ?? 0),
    notCleaned: r.notCleaned ?? acc.notCleaned,
  };
}

/** 분해 끝 알림(§9). 다듬기 전이라 건너뛴 설명이 있으면 한 줄 더. */
export function splitDoneMessage(processed: number, t: SplitTally): string {
  const main = `설명 ${processed.toLocaleString()}종을 분해했습니다. 용어 대기 ${t.termWaitRows.toLocaleString()}행 · 분해 끝 ${t.splitRows.toLocaleString()}행 · 새 용어 대상 ${t.newCands.toLocaleString()}개`;
  return t.notCleaned > 0 ? `${main}\n다듬기 전 설명 ${t.notCleaned.toLocaleString()}개는 건너뛰었습니다. 먼저 [설명 다듬기]를 실행하세요.` : main;
}

/** 체크 실행 용어 대조 끝 알림(2026-12-22) — 다시 분해한 행·건너뛴 행(상태별)·다듬기 전 행. */
export function checkedSplitMessage(columnCount: number, r: BatchResult): string {
  const lines = [
    `체크한 컬럼 ${columnCount.toLocaleString()}개(${(r.checkedRows ?? 0).toLocaleString()}행) 중 ${(r.processed ?? 0).toLocaleString()}행을 다시 분해했습니다. 용어 대기 ${(r.termWaitRows ?? 0).toLocaleString()}행 · 분해 끝 ${(r.splitRows ?? 0).toLocaleString()}행 · 새 용어 대상 ${(r.newCands ?? 0).toLocaleString()}개`,
  ];
  const parts = Object.entries(r.skipped ?? {})
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${PROC_STAT_LABEL[s as ProcStat] ?? s} ${n.toLocaleString()}`);
  if (parts.length > 0) lines.push(`건너뛴 행: ${parts.join(" · ")}(미처리·용어 대기·분해 끝 행만 다시 분해합니다)`);
  if ((r.notCleaned ?? 0) > 0) lines.push(`다듬기 전 ${(r.notCleaned ?? 0).toLocaleString()}행은 건너뛰었습니다. 먼저 [설명 다듬기]를 실행하세요.`);
  return lines.join("\n");
}

/** 전체 용어 대조 확인 글 — 체크한 행이 없을 때. */
export function splitAllConfirmText(rows: number): string {
  return `체크한 행이 없습니다. 전체 ${rows.toLocaleString()}행을 다시 분해할까요?`;
}

/** [용어 대조 실행] 단추 글 — 체크가 있으면 체크 수를 붙인다. */
export function splitButtonLabel(checked: number): string {
  return checked > 0 ? `용어 대조 실행 ${checked.toLocaleString()}` : "용어 대조 실행";
}

/** 다듬기 끝 알림. */
export function cleanDoneMessage(processed: number, rows: number): string {
  return `설명 ${processed.toLocaleString()}종(${rows.toLocaleString()}행)을 다듬었습니다.`;
}

/** 이름 확정 이후 상태(설명을 고치면 확인 창, §7.1). */
export function isNamedOrLater(stat: string | null | undefined): boolean {
  return stat === "NAMED" || stat === "RULED" || stat === "MIGRATED";
}

// ── 사람 맵핑(탭 ① 「선택한 컬럼」 의 「맵핑」) ─────────────────────────────────
// 맵핑은 테이블 행 하나마다 둔다. 같은 COLUMN_NAME 이라도 테이블마다 다른 사전 컬럼에 이을 수 있다(사람 강제 맵핑).

/** 맵핑 대상 행 — 관련 테이블에서 체크한 행, 또는 이 컬럼명 전체(제외·보류 행 빼고). */
export type MapScope = "checked" | "column";

export const MAP_SCOPE_OPTIONS: { value: MapScope; label: string }[] = [
  { value: "checked", label: "관련 테이블에서 체크한 행" },
  { value: "column", label: "이 컬럼명 전체" },
];

/** 직접 입력하는 새 이름. */
export interface MapDraft {
  logical: string;
  phys: string;
}

/** [사전 컬럼 찾기]로 고른 사전 컬럼. */
export interface MapPicked {
  colId: number;
  columnName: string;
  physName: string;
}

/** 모르는 낱말 자리 표시. 이름에 이 글자가 있으면 새 사전 컬럼을 만들 수 없다. */
export const PLACEHOLDER_MARK = "***";

export const PLACEHOLDER_WARNING = "이름에 모르는 낱말(***)이 있습니다. 미등록 용어를 먼저 등록해야 새 컬럼을 만들 수 있습니다. 사전에 있는 컬럼은 [사전 컬럼 찾기]로 골라 맵핑할 수 있습니다.";

export const PLACEHOLDER_HINT = "[사전 컬럼 찾기]로 사전에 있는 컬럼을 골라 맵핑할 수 있습니다.";

export function hasPlaceholder(...texts: (string | null | undefined)[]): boolean {
  return texts.some((t) => (t ?? "").includes(PLACEHOLDER_MARK));
}

/** 입력 칸에 먼저 채울 값(`view.suggest`). */
export function draftFromSuggest(s: MapSuggest | null | undefined): MapDraft {
  return { logical: s?.logical ?? "", phys: s?.phys ?? "" };
}

/** 입력 값이 제안 그대로이고 제안이 사전에 있는 컬럼을 가리키면 그 컬럼 ID. 고쳤으면 null(새 이름으로 보낸다). */
export function suggestedColId(draft: MapDraft, s: MapSuggest | null | undefined): number | null {
  if (s?.dictColId == null) return null;
  return draft.logical.trim() === (s.logical ?? "").trim() && draft.phys.trim() === (s.phys ?? "").trim() ? s.dictColId : null;
}

/** 보낼 대상. 고른 사전 컬럼이 이긴다. 직접 입력인데 논리명·물리명 중 하나라도 비면 null(대상 없음). */
export function mapTargetOf(picked: MapPicked | null, draft: MapDraft, s: MapSuggest | null | undefined): MapTarget | null {
  if (picked) return { colId: picked.colId };
  const logical = draft.logical.trim();
  const phys = draft.phys.trim();
  if (!logical || !phys) return null;
  const colId = suggestedColId(draft, s);
  return colId != null ? { colId } : { logical, phys };
}

/** 대상 이름 한 줄 — `코일 ID (COIL_ID)`. */
export function mapNameText(name: string | null | undefined, phys: string | null | undefined): string {
  const n = (name ?? "").trim();
  const p = (phys ?? "").trim();
  if (n && p) return `${n} (${p})`;
  return n || p;
}

/** 대상 사전 컬럼의 ID·이름(확인 창·바뀌는 맵핑 비교용). */
export function mapTargetInfo(picked: MapPicked | null, draft: MapDraft, s: MapSuggest | null | undefined): { colId: number | null; name: string; phys: string } {
  if (picked) return { colId: picked.colId, name: picked.columnName, phys: picked.physName };
  return { colId: suggestedColId(draft, s), name: draft.logical.trim(), phys: draft.phys.trim() };
}

/** 대상 행 고르는 params — 체크한 행이면 lgcColIds, 컬럼명 전체면 columnName. */
export function mapScopeParams(scope: MapScope, checkedIds: readonly number[], columnName: string): MapCancelParams {
  return scope === "checked" ? { lgcColIds: [...checkedIds] } : { columnName };
}

/** `mapSave` 요청. force 는 true 일 때만 싣는다. */
export function mapSaveParams(scope: MapScope, checkedIds: readonly number[], columnName: string, target: MapTarget, force = false): MapSaveParams {
  return { ...mapScopeParams(scope, checkedIds, columnName), target, ...(force ? { force: true } : {}) };
}

/** 컬럼명 전체로 맵핑할 때 대상이 되는 행인지 — 제외·보류 행은 서버가 뺀다. */
export function isMappable(row: { procStat?: string | null }): boolean {
  return row.procStat !== "EXCLUDED" && row.procStat !== "HOLD";
}

/** 맵핑 하나를 가리키는 행(관련 테이블 행 또는 view.maps). */
export interface MapRef {
  lgcColId: number;
  colId?: number | null;
  colName?: string | null;
  colPhys?: string | null;
  mapStat?: string | null;
}

/** 대상 행이 모두 확정 맵핑이면 true — 확정된 맵핑은 이 화면에서 바꾸지 않는다(서버도 막는다). 대상 행이 없으면 false. */
export function isMapLocked(rows: readonly MapRef[]): boolean {
  return rows.length > 0 && rows.every((r) => r.colId != null && r.mapStat === "CONFIRMED");
}

/** 대상 행의 지금 맵핑 — 체크한 행은 관련 테이블 행에서, 컬럼명 전체는 view.maps 에서(제외·보류 행 빼고). */
export function mapTargetRows<T extends MapRef>(scope: MapScope, checkedIds: readonly number[], tables: readonly T[], maps: readonly T[]): T[] {
  if (scope === "column") return maps.filter((m) => isMappable(m as { procStat?: string | null }));
  const ids = new Set(checkedIds);
  return tables.filter((t) => ids.has(t.lgcColId));
}

/**
 * 다시 맵핑할 때 바뀌는 맵핑 — 다른 사전 컬럼에 이어진 행을 옛 컬럼별로 묶은 줄(`코일 ID (COIL_ID) 3행 → 모코일 ID (MO_COIL_ID)`).
 * 새 대상의 colId 를 모르면(새로 만들 이름) 물리명으로 견준다. 같은 컬럼에 이어진 행·맵핑 없는 행은 빠진다.
 */
export function remapLines(rows: readonly MapRef[], target: { colId: number | null; name: string; phys: string }): string[] {
  const groups = new Map<number, { name: string; n: number }>();
  for (const r of rows) {
    if (r.colId == null) continue;
    const same = target.colId != null ? r.colId === target.colId : (r.colPhys ?? "") === target.phys;
    if (same) continue;
    const g = groups.get(r.colId);
    if (g) g.n += 1;
    else groups.set(r.colId, { name: mapNameText(r.colName, r.colPhys), n: 1 });
  }
  const to = mapNameText(target.name, target.phys);
  return [...groups.values()].map((g) => `${g.name} ${g.n.toLocaleString()}행 → ${to}`);
}

/** 지금 맵핑 묶음(사전 컬럼 하나). */
export interface MapGroup {
  colId: number;
  colName: string | null;
  colPhys: string | null;
  rowCnt: number;
  /** 묶음 안 행의 맵핑 상태. 섞였으면 MIXED. */
  stat: MapStat | "MIXED" | null;
}

/** view.maps 를 사전 컬럼별로 묶는다. 행 많은 순. 맵핑 없는 행(colId null)은 빼고 `unmappedCount` 로 센다. */
export function groupMaps(maps: readonly MapEntry[] | null | undefined): MapGroup[] {
  const groups = new Map<number, MapGroup>();
  for (const m of maps ?? []) {
    if (m.colId == null) continue;
    const g = groups.get(m.colId);
    if (!g) {
      groups.set(m.colId, { colId: m.colId, colName: m.colName, colPhys: m.colPhys, rowCnt: 1, stat: m.mapStat });
      continue;
    }
    g.rowCnt += 1;
    if (g.stat !== m.mapStat) g.stat = "MIXED";
  }
  return [...groups.values()].sort((a, b) => b.rowCnt - a.rowCnt);
}

/** view.maps 중 맵핑 없는 행 수(제외·보류 행 빼고). */
export function unmappedCount(maps: readonly MapEntry[] | null | undefined): number {
  return (maps ?? []).filter((m) => m.colId == null && isMappable(m)).length;
}

/** 지금 맵핑 한 줄 — `COIL_ID → 코일 ID (COIL_ID) · 12행`. */
export function mapGroupText(columnName: string, g: Pick<MapGroup, "colName" | "colPhys" | "rowCnt">): string {
  return `${columnName} → ${mapNameText(g.colName, g.colPhys)} · ${g.rowCnt.toLocaleString()}행`;
}

/** 맵핑 상태 배지 — 가안(주황)·확정(초록)·섞임. 없으면 null. */
export function mapStatBadge(stat: string | null | undefined): BadgeSpec | null {
  if (!stat) return null;
  if (stat === "DRAFT") return { label: MAP_STAT_LABEL.DRAFT, tone: "warning" };
  if (stat === "CONFIRMED") return { label: MAP_STAT_LABEL.CONFIRMED, tone: "success" };
  if (stat === "MIXED") return { label: "가안·확정", tone: "neutral" };
  return { label: stat, tone: "neutral" };
}

/** 받침에 맞는 목적격 조사. 한글이 아니면 「을(를)」. */
export function objJosa(word: string): string {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (!last || code < 0 || code > 11171) return "을(를)";
  return code % 28 === 0 ? "를" : "을";
}

/** 맵핑 등록 결과 알림. */
export function mapSaveMessage(res: { created?: boolean; mapped?: number }, name: string): string {
  const n = (res.mapped ?? 0).toLocaleString();
  return res.created ? `사전 컬럼 「${name}」${objJosa(name)} 새로 만들고 ${n}행을 맵핑했습니다` : `사전 컬럼 「${name}」에 ${n}행을 맵핑했습니다`;
}

/** 맵핑 해제 결과 알림. */
export function mapCancelMessage(res: { canceled?: number }): string {
  return `${(res.canceled ?? 0).toLocaleString()}행의 맵핑을 해제했습니다`;
}

/** 강제 맵핑 확인 문구. */
export function forceConfirmText(phys: string): string {
  return `같은 물리명 컬럼 「${phys}」에 강제로 맵핑할까요?`;
}

/**
 * `mapSave` 거부가 「같은 물리명에 다른 논리명 컬럼이 이미 있음」(MDM019) 인지 — 오류 코드로 본다.
 * 응답에 코드가 없을 때만 메시지 글자(「같은 물리명」, 또는 「물리명 … 사전에」)로 본다.
 */
export function isPhysConflict(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === MAP_PHYS_CONFLICT_CODE) return true;
  if (typeof code === "string" && code !== "") return false;
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return msg.includes("같은 물리명") || (msg.includes("물리명") && msg.includes("사전에"));
}
