/**
 * lgcColMng 순수 도우미 — 묶음 나누기, 올리기 머리 검사(XV-001~003), 조회조건 → params, 상태 배지, 반복 호출.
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
  type TypeRow,
  type UploadRow,
} from "./types";

/** 올리기 한 묶음의 행 수(설계 §13). */
export const UPLOAD_CHUNK = 2000;
/** 컬럼 목록 한 쪽의 행 수(§3.2). */
export const PAGE_SIZE = 200;
/** `clean`·`split` 한 번 호출의 묶음 크기(설계 §7.2). */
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

// ── 올리기 머리 검사·행 만들기 ─────────────────────────────────────────────

export const LEGACY_REQUIRED = ["OWNER", "TABLE_NAME", "COLUMN_NAME"] as const;
export const TYPE_REQUIRED = ["OWNER", "TABLE_NAME", "COLUMN_NAME", "DATA_TYPE"] as const;

/** XV-001 — 컬럼 목록 엑셀 머리 검사. 통과하면 null. */
export function checkLegacyHeader(header: readonly string[]): string | null {
  return missingExcelHeaders(header, LEGACY_REQUIRED).length > 0
    ? "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다."
    : null;
}

/** 타입 파일 머리 검사(설계 §13). 통과하면 null. */
export function checkTypeHeader(header: readonly string[]): string | null {
  return missingExcelHeaders(header, TYPE_REQUIRED).length > 0
    ? "타입 파일 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME, DATA_TYPE 이 있어야 합니다."
    : null;
}

/** 칸 값을 앞뒤 공백 없는 글로. null·undefined 는 "". */
export function cellText(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

/** 머리 이름(대문자) → 파일 머리 이름. 파일 머리의 대소문자가 달라도 찾는다. */
function headerPicker(header: readonly string[]) {
  const byUpper = new Map<string, string>();
  for (const h of header) {
    const key = h.trim().toUpperCase();
    if (!byUpper.has(key)) byUpper.set(key, h);
  }
  return (row: Record<string, unknown>, name: string) => {
    const real = byUpper.get(name);
    return real === undefined ? "" : cellText(row[real]);
  };
}

/** 키 거르기 결과. */
export interface KeyedRows<T> {
  rows: T[];
  /** XV-002 — 키 칸에 빈 값이 있어 건너뛴 행 수. */
  blankCnt: number;
  /** XV-003 — 파일 안에서 키가 겹친 행 수(뒤 행을 썼다). */
  dupCnt: number;
}

/**
 * OWNER·TABLE_NAME·COLUMN_NAME 키로 거른다. 빈 키 행은 빼고(XV-002), 같은 키가 또 나오면 뒤 행을 쓴다(XV-003).
 * 키는 대소문자를 무시해 비교한다. 순서는 키가 처음 나온 자리다. 묶음으로 나누기 전에 파일 전체로 부른다.
 */
function keyed<T>(
  header: readonly string[],
  rows: readonly Record<string, unknown>[],
  make: (pick: (name: string) => string) => T,
): KeyedRows<T> {
  const pickOf = headerPicker(header);
  const out = new Map<string, T>();
  let blankCnt = 0;
  let dupCnt = 0;
  for (const row of rows) {
    const pick = (name: string) => pickOf(row, name);
    const owner = pick("OWNER");
    const table = pick("TABLE_NAME");
    const column = pick("COLUMN_NAME");
    if (owner === "" || table === "" || column === "") {
      blankCnt += 1;
      continue;
    }
    const key = `${owner}\u0000${table}\u0000${column}`.toUpperCase();
    if (out.has(key)) dupCnt += 1;
    out.set(key, make(pick));
  }
  return { rows: [...out.values()], blankCnt, dupCnt };
}

/** 컬럼 목록 엑셀 행 → `upload` 행(XV-002·003 적용). 설명이 없으면 "". */
export function toUploadRows(header: readonly string[], rows: readonly Record<string, unknown>[]): KeyedRows<UploadRow> {
  return keyed(header, rows, (pick) => ({
    owner: pick("OWNER"),
    tableName: pick("TABLE_NAME"),
    columnName: pick("COLUMN_NAME"),
    comments: pick("COMMENTS"),
  }));
}

/** 타입 파일 행 → `uploadType` 행(XV-002·003 적용). 없는 칸은 "". */
export function toTypeRows(header: readonly string[], rows: readonly Record<string, unknown>[]): KeyedRows<TypeRow> {
  return keyed(header, rows, (pick) => ({
    owner: pick("OWNER"),
    tableName: pick("TABLE_NAME"),
    columnName: pick("COLUMN_NAME"),
    dataType: pick("DATA_TYPE"),
    nullable: pick("NULLABLE"),
    pkSeq: pick("PK_SEQ"),
  }));
}

/** 건너뛴 행 알림(XV-002·003). 없으면 빈 배열. */
export function skippedNotes(r: { blankCnt: number; dupCnt: number }): string[] {
  const notes: string[] = [];
  if (r.blankCnt > 0) notes.push(`빈 값이 있는 행 ${r.blankCnt.toLocaleString()}개는 건너뛰었습니다.`);
  if (r.dupCnt > 0) notes.push(`같은 키 행 ${r.dupCnt.toLocaleString()}개는 뒤 행을 썼습니다.`);
  return notes;
}

/** 올리기 끝 알림(§9). */
export function uploadDoneMessage(readCnt: number, r: { newCnt?: number; chgCnt?: number; delCnt?: number }): string {
  const n = (v: number | undefined) => (v ?? 0).toLocaleString();
  return `${readCnt.toLocaleString()}행을 읽었습니다. 새로 ${n(r.newCnt)} · 바뀜 ${n(r.chgCnt)} · 원본에 없음 ${n(r.delCnt)}`;
}

// ── 조회조건 → params ──────────────────────────────────────────────────────

/** A-FILTER → `search` params. 빈 조건은 빼고, 글은 앞뒤 공백을 뺀다. page 는 0부터. */
export function toSearchParams(f: LegacyFilter, page: number, size: number = PAGE_SIZE): SearchParams {
  const p: SearchParams = { page, size };
  if (f.srcSys) p.srcSys = f.srcSys;
  const tblGroup = f.tblGroup.trim();
  if (tblGroup) p.tblGroup = tblGroup;
  const tableName = f.tableName.trim();
  if (tableName) p.tableName = tableName;
  const keyword = f.keyword.trim();
  if (keyword) p.keyword = keyword;
  if (f.splitResult) p.splitResult = f.splitResult;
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

/** 용어 분해 칩 색(D-003). 등록 용어 파랑, 유추·확인 값이 있는 용어 대상 주황, 유추 전 회색(약어 `***`). */
export function tokenChip(t: SplitToken): BadgeSpec & { abbr: string } {
  if (t.kind === "TERM") return { label: t.text, tone: "primary", abbr: t.abbr ?? "" };
  const inferred = t.abbr != null && t.abbr !== "" && t.candStat !== "NEW";
  return inferred
    ? { label: t.text, tone: "warning", abbr: t.abbr! }
    : { label: t.text, tone: "neutral", abbr: "***" };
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
export function tableCntText(tableCnt: number | null | undefined, cmtCnt: number | null | undefined): string {
  const base = String(tableCnt ?? 0);
  return (cmtCnt ?? 0) > 1 ? `${base} · 설명 ${cmtCnt}개` : base;
}

/** G-006 — 새 물리명. 갈리면 「여러 개(n)」. */
export function propPhysText(propPhys: string | null | undefined, physCnt: number | null | undefined): string {
  return (physCnt ?? 0) > 1 ? `여러 개(${physCnt})` : (propPhys ?? "");
}

/** T-008 — 확인 표시. */
export function tableChecks(r: { cmtDiff?: boolean; typeDiff?: boolean; exclCand?: boolean }): string {
  const marks: string[] = [];
  if (r.cmtDiff) marks.push("설명 다름");
  if (r.typeDiff) marks.push("타입 다름");
  if (r.exclCand) marks.push("제외 후보");
  return marks.join(" · ");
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

/** split 누계(§9 분해 끝 알림). */
export interface SplitTally {
  termWaitRows: number;
  splitRows: number;
  newCands: number;
}

/** split 응답 하나를 누계에 더한다. */
export function addSplitTally(acc: SplitTally, r: BatchResult): SplitTally {
  return {
    termWaitRows: acc.termWaitRows + (r.termWaitRows ?? 0),
    splitRows: acc.splitRows + (r.splitRows ?? 0),
    newCands: acc.newCands + (r.newCands ?? 0),
  };
}

/** 분해 끝 알림(§9). */
export function splitDoneMessage(processed: number, t: SplitTally): string {
  return `설명 ${processed.toLocaleString()}종을 분해했습니다. 용어 대기 ${t.termWaitRows.toLocaleString()}행 · 분해 끝 ${t.splitRows.toLocaleString()}행 · 새 용어 대상 ${t.newCands.toLocaleString()}개`;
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
