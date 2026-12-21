/**
 * lgcColMng 순수 도우미 — 묶음 나누기, 올리기 머리 검사(XV-001)·결과 글, 조회조건 → params, 상태 배지, 반복 호출.
 * React 를 쓰지 않으므로 시험이 화면 없이 부른다(tests/dma/lgcColMng/helpers.test.ts).
 */
import { missingExcelHeaders } from "@dk-oasis/shared/utils";

import {
  CAND_STAT_LABEL,
  DICT_STAT_LABEL,
  PROC_STAT_LABEL,
  type BatchResult,
  type DictStat,
  type LegacyFilter,
  type ProcStat,
  type SearchParams,
  type SplitToken,
} from "./types";

/** 올리기 한 묶음의 행 수(설계 §13, 서버 상한 5,000). */
export const UPLOAD_CHUNK = 2000;
/** 컬럼 목록 한 쪽의 행 수(§3.2). */
export const PAGE_SIZE = 200;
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

/** G-005 — 최빈 타입. 갈리면 「여러 개」. */
export function typeCellText(typeText: string | null | undefined, typeCnt: number | null | undefined): string {
  return (typeCnt ?? 0) > 1 ? "여러 개" : (typeText ?? "");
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

/** 다듬기 끝 알림. */
export function cleanDoneMessage(processed: number, rows: number): string {
  return `설명 ${processed.toLocaleString()}종(${rows.toLocaleString()}행)을 다듬었습니다.`;
}

/** LLM 작업 진행 글(§9 유추 진행). 전체 = 처리 + 남음. */
export function jobProgressText(s: { processed?: number; remaining?: number; failed?: number; model?: string | null }): string {
  const done = s.processed ?? 0;
  const total = done + (s.remaining ?? 0);
  return `유추 중 ${done.toLocaleString()} / ${total.toLocaleString()} (실패 ${(s.failed ?? 0).toLocaleString()}) — 모델 ${s.model ?? "-"}`;
}

/** LLM 설정이 없을 때 알림(§9). */
export const LLM_OFF_MESSAGE = "LLM 설정이 없어 유추할 수 없습니다. KURE 후보와 직접 입력으로 진행하세요.";

/** 이름 확정 이후 상태(설명을 고치면 확인 창, §7.1). */
export function isNamedOrLater(stat: string | null | undefined): boolean {
  return stat === "NAMED" || stat === "RULED" || stat === "MIGRATED";
}
