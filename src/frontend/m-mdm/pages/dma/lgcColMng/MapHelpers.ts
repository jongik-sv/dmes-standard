/**
 * 탭 ③ 등록 대상(시안 3-B) 순수 도우미 — 등록 판정 순서·추천 적용·일괄 등록 계획·결과 글·모르는 낱말 표시.
 * React·서버 호출이 없어 시험(tests/dma/lgcColMng/mapHelpers.test.ts)으로 규칙을 고정한다.
 *
 * 등록 판정 순서(시안 「등록 판정 순서」 카드):
 *   1. 확정 — 맵핑이 확정된 묶음. 이 화면에서 바꾸지 않는다.
 *   2. 사람이 고름 — [찾기]로 고른 사전 컬럼. 분해 결과·상태와 관계없이 그 컬럼에 잇는다(`target.colId`).
 *   3. 사전에 있음 — 새 물리명과 같은 물리명의 사전 컬럼이 있다. `target.logical·phys` 로 보내 서버가 논리명을 견준다(다르면 MDM019 → 강제 연결 확인).
 *   4. 미등록 낱말 — 물리명에 `***` 가 남았다. 새 컬럼을 만들 수 없어 일괄 등록에서 빠진다.
 *   5. 등록 가능 — 새 컬럼을 만들고 잇는다.
 */
import { DEFAULT_SCORE_GUIDE } from "@/score-guide";

import type {
  BatchPlan,
  Gate,
  GateFilter,
  GateKind,
  MapBatchItemResult,
  MapPick,
  MapSuggestion,
  RowResult,
  SimToken,
  TargetDraft,
  TargetMapStat,
  TargetRow,
  TargetTab,
  TargetToken,
} from "./MapTypes";

/** 모르는 낱말 자리. */
export const PLACEHOLDER_MARK = "***";

/** 한 쪽 묶음 수 — 미등록 행마다 유사도를 부르므로 탭 ① 보다 작게 둔다. */
export const TARGET_PAGE_SIZE = 100;

/** 유사도 동시 호출 수. */
export const SIM_CONCURRENCY = 3;

/** 상태 탭 — 시안 순서. */
export const TARGET_TABS: ReadonlyArray<readonly [TargetTab, string]> = [
  ["ALL", "전체"],
  ["UNMAPPED", "맵핑 안 됨"],
  ["DRAFT", "가안"],
  ["CONFIRMED", "확정"],
  ["MIXED", "여러 개"],
];

/** 등록 판정 조건 — 시안 순서. */
export const GATE_FILTER_OPTIONS: Array<{ value: GateFilter; label: string }> = [
  { value: "", label: "전체" },
  { value: "READY", label: "등록 가능" },
  { value: "DICT", label: "사전에 있음" },
  { value: "UNKNOWN", label: "미등록 낱말" },
];

/** 상태 탭 → `targetSearch` 의 `mapStat`. 전체는 보내지 않는다. */
export function tabMapStat(tab: TargetTab): TargetMapStat | undefined {
  return tab === "ALL" ? undefined : tab;
}

/** 탭 라벨 — 「가안 12」. */
export function tabLabel(label: string, count: number | undefined): string {
  return `${label} ${(count ?? 0).toLocaleString()}`;
}

export function hasMark(...texts: (string | null | undefined)[]): boolean {
  return texts.some((t) => (t ?? "").includes(PLACEHOLDER_MARK));
}

/** 서버 처음 이름 — 사람 지정 이름(탭 ① 에서 담은 이름), 없으면 서버 가안. */
export function baseNames(row: TargetRow): { logical: string; phys: string } {
  if (row.regPhys) return { logical: row.regLogical ?? "", phys: row.regPhys };
  return { logical: row.propLogical ?? "", phys: row.propPhys ?? "" };
}

/** 사람 지정 이름으로 시작하는 행인가(「사람 지정 이름」 배지). */
export function hasRegName(row: TargetRow): boolean {
  return Boolean(row.regPhys);
}

/** 화면에 보이는 새 이름 — 고친 값, 없으면 사람 지정 이름, 없으면 서버 가안. */
export function effectiveNames(row: TargetRow, draft: TargetDraft | undefined): { logical: string; phys: string } {
  const base = baseNames(row);
  return { logical: draft?.logical ?? base.logical, phys: draft?.phys ?? base.phys };
}

/** 설명 칸 글 — 다듬은 설명, 없으면 묶음 설명·원문. */
export function descText(row: TargetRow): string {
  return row.cleanCmt ?? row.descKey ?? row.comments ?? "";
}

/** 사전 컬럼 칸에 보일 같은 물리명 사전 컬럼. columnName 은 모르면 null(서버가 `dictColId` 만 준다). */
export interface DictRef {
  colId: number;
  columnName: string | null;
  physName: string;
}

/** 물리명으로 찾은 사전 컬럼 — undefined = 아직 안 찾음, null = 사전에 없음. */
export type PhysLookup = (phys: string) => DictRef | null | undefined;

/** 고친 물리명이 서버 처음 이름과 달라 사전에서 따로 찾아야 하는가. */
export function physNeedsLookup(row: TargetRow, draft: TargetDraft | undefined): string | null {
  if (draft?.pick) return null;
  const { phys } = effectiveNames(row, draft);
  if (phys === "" || hasMark(phys) || phys === baseNames(row).phys) return null;
  return phys;
}

/** 새 물리명과 같은 물리명의 사전 컬럼. 물리명을 고치지 않았으면 서버 `dictColId`(쓸 이름으로 찾음), 고쳤으면 찾아 둔 값. */
export function sameDictOf(row: TargetRow, draft: TargetDraft | undefined, lookup?: PhysLookup): DictRef | null {
  const { phys } = effectiveNames(row, draft);
  if (phys === "" || hasMark(phys)) return null;
  if (phys === baseNames(row).phys) {
    return row.dictColId != null ? { colId: row.dictColId, columnName: null, physName: phys } : null;
  }
  return lookup?.(phys) ?? null;
}

/** 미등록 낱말 글 — 서버 `unknownWords`, 없으면 `***`. */
export function unknownText(row: TargetRow): string {
  return row.unknownWords.length > 0 ? row.unknownWords.join(", ") : PLACEHOLDER_MARK;
}

/** 등록 판정 — 판정 순서(머리 주석)대로 처음 맞는 것. */
export function gateOf(row: TargetRow, draft: TargetDraft | undefined, lookup?: PhysLookup): Gate {
  if (row.mapStat === "CONFIRMED") return { kind: "lock", label: "확정 — 변경 불가" };
  if (draft?.pick) return { kind: "pick", label: "사람이 고름 → 연결" };
  if (sameDictOf(row, draft, lookup)) return { kind: "dict", label: "사전에 있음 → 연결" };
  const { logical, phys } = effectiveNames(row, draft);
  if (hasMark(logical, phys)) return { kind: "unk", label: `미등록 낱말: ${unknownText(row)}` };
  if (logical.trim() === "" || phys.trim() === "") return { kind: "unk", label: "새 이름 없음 — 용어 대조 먼저" };
  return { kind: "new", label: draft?.sugApplied ? "등록 가능(추천 적용)" : "등록 가능 — 새 컬럼" };
}

/** 등록 판정 조건에 맞는가. */
export function matchesGateFilter(kind: GateKind, f: GateFilter): boolean {
  if (f === "READY") return kind === "new";
  if (f === "DICT") return kind === "dict";
  if (f === "UNKNOWN") return kind === "unk";
  return true;
}

/** 이름 칸을 고칠 수 있는가 — 확정·사람이 고른 행은 막는다(시안). */
export function namesEditable(gate: GateKind): boolean {
  return gate !== "lock" && gate !== "pick";
}

// ── 추천(tokenSim) ────────────────────────────────────────────────────────

function isNumericWord(s: string): boolean {
  return /^\d+$/.test(s.trim());
}

/** 물리명에서 `***` 자리인 낱말 — 용어 없음·약어 없음, 또는 약어가 `***`. 숫자만인 낱말은 뺀다. */
export function placeholderTokens(tokens: readonly SimToken[]): SimToken[] {
  return tokens.filter(
    (t) => !isNumericWord(t.surface ?? "") && (t.status === "UNKNOWN" || t.status === "NO_ABBR" || t.abbr === PLACEHOLDER_MARK),
  );
}

function countMarks(text: string): number {
  return text.split(PLACEHOLDER_MARK).length - 1;
}

/**
 * 추천 이름 — 모르는 낱말마다 1위 후보(유사도 ≥ minScore, 약어 있음)가 있을 때만 만든다. minScore 는 지금 모델의 같은 뜻 기준(wordSame)이다.
 * 물리명은 `***` 를 앞에서부터 후보 약어로, 논리명은 `***` 또는 그 낱말 글자를 앞에서부터 후보 용어명으로 바꾼다.
 * `***` 수와 모르는 낱말 수가 다르거나 논리명에서 낱말을 못 찾으면 추천하지 않는다(붙여 쓴 여러 낱말이 한 덩어리로 온 경우 등).
 */
export function suggestionOf(logical: string, phys: string, tokens: readonly SimToken[], minScore = DEFAULT_SCORE_GUIDE.wordSame): MapSuggestion | null {
  const ph = placeholderTokens(tokens);
  if (ph.length === 0 || countMarks(phys) !== ph.length) return null;
  const tops = ph.map((t) => t.candidates?.[0]);
  if (tops.some((c) => !c || !(c.score >= minScore) || !c.abbr || !c.termName)) return null;

  let newPhys = phys;
  for (const c of tops) newPhys = newPhys.replace(PLACEHOLDER_MARK, c!.abbr!);

  let newLogical = "";
  let rest = logical;
  for (let i = 0; i < ph.length; i += 1) {
    const surface = ph[i].surface ?? "";
    const a = rest.indexOf(PLACEHOLDER_MARK);
    const b = surface ? rest.indexOf(surface) : -1;
    const useMark = a >= 0 && (b < 0 || a <= b);
    const at = useMark ? a : b;
    if (at < 0) return null;
    const len = useMark ? PLACEHOLDER_MARK.length : surface.length;
    newLogical += rest.slice(0, at) + tops[i]!.termName;
    rest = rest.slice(at + len);
  }
  newLogical += rest;
  if (hasMark(newLogical, newPhys)) return null;
  return { logical: newLogical, phys: newPhys, text: `${tops.map((c) => c!.termName).join("·")} → ${newPhys}` };
}

/** [찾기] 검색어 기본값 — 첫 모르는 낱말, 없으면 설명. */
/**
 * 컬럼 사전 검색 팝업을 열 때 조회조건에 넣을 말(2026-12-21) — 새 물리명에 미등록 자리(***)가 없으면 그 물리명,
 * 있으면 기존 컬럼명. 사전 컬럼은 대개 물리명으로 찾는다.
 */
export function dictPickKeyword(phys: string | null | undefined, columnName: string | null | undefined): string {
  const p = (phys ?? "").trim();
  if (p && !p.includes("***")) return p;
  return (columnName ?? "").trim();
}

export function defaultFindKeyword(row: TargetRow): string {
  const tok = row.tokens?.find((t) => !t.numeric && (t.status === "UNKNOWN" || t.status === "CANDIDATE"));
  return row.unknownWords[0] ?? tok?.surface ?? descText(row);
}

// ── 일괄 등록 ─────────────────────────────────────────────────────────────

/**
 * 일괄 등록 계획 — 확정 행은 조용히 빼고(시안), 미등록 낱말 행은 까닭과 함께 뺀다.
 * 사람이 고른 행은 `{colId}`, 그 밖은 `{logical, phys}` 로 보낸다(같은 물리명 사전 컬럼이면 서버가 잇는다).
 */
export function planBatch(rows: readonly TargetRow[], drafts: Readonly<Record<string, TargetDraft>>, lookup?: PhysLookup): BatchPlan {
  const plan: BatchPlan = { send: [], skips: [], link: 0, create: 0 };
  for (const row of rows) {
    const draft = drafts[row.key];
    const gate = gateOf(row, draft, lookup);
    if (gate.kind === "lock") continue;
    if (row.lgcColIds.length === 0) {
      plan.skips.push({ key: row.key, columnName: row.columnName, why: "— 기존 컬럼 행 없음" });
      continue;
    }
    if (gate.kind === "unk") {
      const why = hasMark(...Object.values(effectiveNames(row, draft))) ? `— 미등록 낱말 ${unknownText(row)}` : "— 새 이름 없음";
      plan.skips.push({ key: row.key, columnName: row.columnName, why });
      continue;
    }
    const lgcColIds = [...row.lgcColIds];
    if (gate.kind === "pick") {
      plan.send.push({ key: row.key, columnName: row.columnName, kind: gate.kind, item: { lgcColIds, target: { colId: draft!.pick!.colId } } });
      plan.link += 1;
      continue;
    }
    const { logical, phys } = effectiveNames(row, draft);
    plan.send.push({ key: row.key, columnName: row.columnName, kind: gate.kind, item: { lgcColIds, target: { logical: logical.trim(), phys: phys.trim() } } });
    if (gate.kind === "dict") plan.link += 1;
    else plan.create += 1;
  }
  return plan;
}

/** 같은 물리명·다른 논리명 사전 컬럼이 있어 실패했는가(MDM019). 항목 결과에 코드가 없어 문구로도 본다. */
export function isMapConflict(r: { code?: string | null; message?: string | null }): boolean {
  if (r.code === "MDM019") return true;
  const msg = r.message ?? "";
  return msg.includes("강제 연결") || msg.includes("같은 물리명");
}

/** 항목 결과 → 결과 칸. 강제 연결은 이름으로 보낸 항목만 다시 보낼 수 있다. */
export function rowResultOf(r: MapBatchItemResult, byName: boolean): RowResult {
  if (r.ok) {
    const n = (r.mapped ?? 0).toLocaleString();
    return { ok: true, text: r.created ? `새 컬럼 만들고 ${n}행 맵핑` : `${n}행 맵핑(가안)` };
  }
  return { ok: false, text: r.message || "실패", conflict: byName && isMapConflict(r) };
}

/** 응답 `index` → 보낸 항목의 행 키로 결과 칸을 만든다. */
export function resultsByKey(sent: BatchPlan["send"], results: readonly MapBatchItemResult[]): Record<string, RowResult> {
  const out: Record<string, RowResult> = {};
  for (const r of results) {
    const s = sent[r.index];
    if (!s) continue;
    out[s.key] = rowResultOf(r, !("colId" in s.item.target));
  }
  return out;
}

/** 요약 띠 글. */
export function batchSummary(ok: number, fail: number, skip: number): string {
  const parts = [`성공 ${ok.toLocaleString()}행`];
  if (fail > 0) parts.push(`실패 ${fail.toLocaleString()}행`);
  parts.push(`빠짐 ${skip.toLocaleString()}행`);
  const tail = skip > 0 ? " — 빠진 행은 추천 적용·[찾기]·용어 등록 뒤 다시 등록" : "";
  return parts.join(" · ") + tail;
}

/** 서버 맵핑 상태 → 결과 칸 기본 글(일괄 등록 결과가 없을 때). */
export function mapStatText(stat: TargetRow["mapStat"]): string {
  if (stat === "DRAFT") return "가안 맵핑됨";
  if (stat === "CONFIRMED") return "확정";
  if (stat === "MIXED") return "여러 개";
  return "";
}

/** 행들의 기존 컬럼 ID(겹침 없이). */
export function idsOf(rows: readonly TargetRow[]): number[] {
  return [...new Set(rows.flatMap((r) => r.lgcColIds))];
}

/** 맵핑 해제 대상 — 맵핑이 있고 확정이 아닌 행(확정 행이 섞이면 서버가 호출 전체를 막는다). */
export function cancelableRows(rows: readonly TargetRow[]): TargetRow[] {
  return rows.filter((r) => r.mapStat === "DRAFT" || r.mapStat === "MIXED");
}

/** 사전 컬럼 칸 글 — 「코일 ID (COIL_ID)」, 논리명을 모르면 물리명만. */
export function dictRefText(d: { columnName: string | null; physName: string }): string {
  return d.columnName ? `${d.columnName} (${d.physName})` : d.physName;
}

/** 사람이 고른 사전 컬럼 → 사전 컬럼 칸 값. */
export function pickRef(p: MapPick): DictRef {
  return { colId: p.colId, columnName: p.columnName, physName: p.physName };
}

// ── 설명 칸 모르는 낱말 표시 ───────────────────────────────────────────────

export interface DescSegment {
  text: string;
  unknown: boolean;
}

function isUnknownToken(t: TargetToken): boolean {
  return !t.numeric && !isNumericWord(t.surface ?? "") && (t.status === "UNKNOWN" || t.status === "CANDIDATE");
}

/**
 * 설명 글을 조각으로 — 용어 사전에 없는 낱말(용어 없음·용어 대상)은 unknown=true.
 * `tokens` 가 있으면 앞에서부터 낱말 자리를 맞추고, 없으면 `unknownWords` 의 낱말이 나오는 곳을 모두 표시한다.
 */
export function descSegments(text: string, tokens: readonly TargetToken[] | null | undefined, unknownWords: readonly string[]): DescSegment[] {
  if (text === "") return [];
  const ranges: Array<[number, number]> = [];
  if (tokens && tokens.length > 0) {
    let cursor = 0;
    for (const t of tokens) {
      const s = t.surface ?? "";
      if (s === "") continue;
      const at = text.indexOf(s, cursor);
      if (at < 0) continue;
      if (isUnknownToken(t)) ranges.push([at, at + s.length]);
      cursor = at + s.length;
    }
  } else {
    for (const w of unknownWords) {
      if (!w) continue;
      for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + w.length)) ranges.push([at, at + w.length]);
    }
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  }
  const out: DescSegment[] = [];
  let pos = 0;
  for (const [s, e] of ranges) {
    if (s < pos) continue;
    if (s > pos) out.push({ text: text.slice(pos, s), unknown: false });
    out.push({ text: text.slice(s, e), unknown: true });
    pos = e;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), unknown: false });
  return out;
}

// ── 동시 호출 제한 ─────────────────────────────────────────────────────────

/** 일을 최대 n 개씩 돌린다. 하나가 실패해도 나머지는 돈다. */
export async function runLimited<T>(items: readonly T[], n: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      try {
        await work(item);
      } catch {
        // 한 행 실패는 그 행만 추천이 없다
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, lane));
}
