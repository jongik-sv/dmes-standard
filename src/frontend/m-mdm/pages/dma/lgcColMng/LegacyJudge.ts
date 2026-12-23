/**
 * 탭 ① 「선택한 컬럼」 순수 도우미 — 낱말별 유사도(KURE) 표시, 등록 판정 이유, `***` 를 임베딩 추천으로 채우기,
 * 다듬은 설명 기본값, 용어 사전에 없는 낱말 표시, 목록 「맵핑」·「대상」 칸.
 * React 를 쓰지 않는다(tests/dma/lgcColMng/legacyJudge.test.ts).
 */
import { DEFAULT_SCORE_GUIDE, type ScoreGuide } from "@/score-guide";

import { PLACEHOLDER_MARK, candStatLabel, groupMaps, isMappable, isMapLocked, mapNameText, unmappedCount, type BadgeSpec, type Tone } from "./helpers";
import {
  MAP_STAT_LABEL,
  type CandWord,
  type DescGroup,
  type MapEntry,
  type MapSuggest,
  type MarkToken,
  type RegTarget,
  type SimToken,
  type SplitToken,
  type TokenSimResult,
} from "./types";

// ── 유사도 ─────────────────────────────────────────────────────────────────

export const ENCODER_OFF_MESSAGE = "임베딩 모델이 꺼져 있어 유사도를 표시하지 않습니다";
export const SIM_FAIL_MESSAGE = "낱말별 유사도를 불러오지 못했습니다";

export type SimTone = "strong" | "normal" | "dim";

/** 점수 → 진하게(같은 뜻 후보)·보통·흐리게. 기준은 모델마다 다르다(`tokenSim` 응답의 scoreGuide). */
export function simTone(score: number | null | undefined, guide: ScoreGuide = DEFAULT_SCORE_GUIDE): SimTone {
  if (score == null) return "normal";
  if (score >= guide.wordSame) return "strong";
  if (score < guide.wordNear) return "dim";
  return "normal";
}

export function fmtScore(score: number | null | undefined): string {
  return score == null ? "" : score.toFixed(2);
}

/** 등록 용어로 맞춘 토큰(MATCHED·SYNONYM). */
export function isRegisteredStatus(status: string | null | undefined): boolean {
  return status === "MATCHED" || status === "SYNONYM";
}

/** 숫자만 있는 낱말. */
function isNumericSurface(surface: string): boolean {
  return /^\d+$/.test(surface.trim());
}

/** 용어가 필요한데 등록되지 않은 낱말(숫자 제외). 등록 판정의 「미등록 낱말」. */
export function isUnregistered(t: { surface: string; status: string | null | undefined; numeric?: boolean | null }): boolean {
  return !(t.numeric ?? isNumericSurface(t.surface)) && !isRegisteredStatus(t.status);
}

/** 등록 전 용어 대상 상태 — 이미 대상이라 [용어 대상으로] 를 다시 누를 필요가 없다. */
const OPEN_CAND_STATS = new Set(["NEW", "INFERRED", "CONFIRMED", "HOLD"]);

/** 낱말 → 용어 대상 상태(대소문자 무시). */
export function candStatMap(words: readonly CandWord[] | null | undefined): ReadonlyMap<string, string> {
  return new Map((words ?? []).filter((w) => w.candStat).map((w) => [w.word.toUpperCase(), String(w.candStat)]));
}

/** 이미 용어 대상에 있는 낱말인가(반려·나눔·등록 끝은 아님). */
export function isOpenCand(stats: ReadonlyMap<string, string>, surface: string): boolean {
  return OPEN_CAND_STATS.has(stats.get(surface.toUpperCase()) ?? "");
}

/** 확인함 낱말인가 — 용어 사전 등록만 남았다. */
export function isConfirmedCand(stats: ReadonlyMap<string, string>, surface: string): boolean {
  return stats.get(surface.toUpperCase()) === "CONFIRMED";
}

/** 분해 토큰에 유사도 결과를 붙인다(seq 로, 없으면 같은 자리 surface 로). 유사도가 없으면 sim 은 null. */
export function mergeSim<T extends Pick<SplitToken, "seq" | "surface">>(tokens: readonly T[], sim: TokenSimResult | null | undefined): Array<T & { sim: SimToken | null }> {
  const list = sim?.tokens ?? [];
  return tokens.map((t, i) => {
    const hit = list.find((s) => s.seq === t.seq && s.surface === t.surface) ?? (list[i]?.surface === t.surface ? list[i] : undefined);
    return { ...t, sim: hit ?? null };
  });
}

/** 칩 끝의 점수 글 — 등록 낱말은 맞춘 용어 유사도, 미등록 낱말은 「→ 1위 이름 점수」. 없으면 빈 글. */
export function chipScoreText(t: Pick<SimToken, "status" | "matchScore" | "candidates" | "surface">): string {
  if (isRegisteredStatus(t.status)) return fmtScore(t.matchScore);
  const top = t.candidates?.[0];
  return top ? `→ ${top.termName} ${fmtScore(top.score)}` : "";
}

/** 후보 표 위 한 줄. `confirmed` = 확인함 낱말(용어 사전 등록 전). */
export function simHeadText(t: Pick<SimToken, "status" | "matchScore" | "termName">, confirmed = false): string {
  const score = t.matchScore == null ? "" : ` ${fmtScore(t.matchScore)}`;
  if (t.status === "MATCHED") return `등록된 용어와 일치${score} · 비슷한 다른 용어`;
  if (t.status === "SYNONYM") return `「${t.termName ?? ""}」의 별칭으로 일치${score}`;
  return `${confirmed ? "확인함(용어 사전 등록 전)" : "미등록 낱말"} · 비슷한 등록 용어 순위`;
}

export interface SimRow {
  rank: number;
  name: string;
  abbr: string;
  score: string;
  tone: SimTone;
  /** 같은 뜻 기준(wordSame) 이상이면 「같은 뜻 후보」. */
  tag: string;
}

/** 후보 표 행 — 서버가 준 상위 10개. */
export function simRows(t: Pick<SimToken, "candidates">, guide: ScoreGuide = DEFAULT_SCORE_GUIDE): SimRow[] {
  return (t.candidates ?? []).map((c, i) => ({
    rank: i + 1,
    name: c.termName,
    abbr: c.abbr ?? "",
    score: fmtScore(c.score),
    tone: simTone(c.score, guide),
    tag: c.score >= guide.wordSame ? "같은 뜻 후보" : "",
  }));
}

// ── `***` 를 임베딩 추천으로 채우기 ─────────────────────────────────────────

export interface FillPair {
  surface: string;
  termName: string;
  abbr: string;
  score: number;
}

export interface EmbeddingFill {
  logical: string;
  phys: string;
  pairs: FillPair[];
}

function countMark(text: string): number {
  return text.split(PLACEHOLDER_MARK).length - 1;
}

/** i 번째 `***` 를 i 번째 값으로 바꾼다. */
function replaceMarks(text: string, values: readonly string[]): string {
  let i = 0;
  return text.replace(/\*\*\*/g, (m) => (i < values.length ? values[i++] : m));
}

/**
 * 제안 이름의 `***` 를 미등록 낱말의 1위 후보로 바꾼 이름. 모든 미등록 낱말에 같은 뜻 기준(wordSame) 이상·약어 있는 1위 후보가 있고,
 * 물리명의 `***` 수가 미등록 낱말 수와 같을 때만 만든다. 논리명은 `***` 를 같은 차례로 바꾸고, `***` 가 없으면 낱말 글자를 바꾼다.
 */
export function embeddingFill(
  base: Pick<MapSuggest, "logical" | "phys"> | null | undefined,
  tokens: ReadonlyArray<{ surface: string; status: string | null | undefined; numeric?: boolean | null; sim: Pick<SimToken, "candidates"> | null }>,
  guide: ScoreGuide = DEFAULT_SCORE_GUIDE,
): EmbeddingFill | null {
  const logical = base?.logical ?? "";
  const phys = base?.phys ?? "";
  const unknown = tokens.filter(isUnregistered);
  if (unknown.length === 0 || countMark(phys) !== unknown.length) return null;
  const pairs: FillPair[] = [];
  for (const t of unknown) {
    const top = t.sim?.candidates?.[0];
    if (!top || top.score < guide.wordSame || !top.abbr) return null;
    pairs.push({ surface: t.surface, termName: top.termName, abbr: top.abbr, score: top.score });
  }
  let nextLogical: string;
  if (countMark(logical) === pairs.length) nextLogical = replaceMarks(logical, pairs.map((p) => p.termName));
  else if (logical && pairs.every((p) => logical.includes(p.surface))) nextLogical = pairs.reduce((acc, p) => acc.replace(p.surface, p.termName), logical);
  else return null;
  return { logical: nextLogical, phys: replaceMarks(phys, pairs.map((p) => p.abbr)), pairs };
}

/** 「약품 → 약제(0.81), 량 → 수량(0.84)」. */
export function fillPairsText(pairs: readonly FillPair[]): string {
  return pairs.map((p) => `${p.surface} → ${p.termName}(${fmtScore(p.score)})`).join(", ");
}

// ── 등록 판정 ───────────────────────────────────────────────────────────────

/** 판정 이유의 단추가 할 일. */
export type JudgeAction =
  /** 등록 전 낱말 — [용어 대상 탭에서 보기](words)·[용어 대상으로](addWords, 아직 대상이 아닌 낱말만. 비면 단추 없음). */
  | { kind: "cand"; words: string[]; addWords: string[] }
  | { kind: "fill"; logical: string; phys: string }
  | { kind: "pick"; colId: number; columnName: string; physName: string }
  | { kind: "dict" };

export interface JudgeReason {
  text: string;
  btn?: string;
  action?: JudgeAction;
}

export interface Judgement {
  ok: boolean;
  /** 확인함 낱말의 용어 사전 등록만 남음 — 막힘(주의 색)이 아니라 안내 색으로 보인다. */
  pending?: boolean;
  label: string;
  reasons: JudgeReason[];
}

/** 사전 컬럼 한 개(이름·물리명). */
export interface DictRef {
  colId: number;
  columnName: string;
  physName: string;
}

export interface JudgeInput {
  columnName: string;
  /** 대표 설명의 분해 토큰. 분해 전이면 빈 배열·null. */
  tokens: ReadonlyArray<Pick<SplitToken, "surface" | "status" | "termName"> & { abbr?: string | null; numeric?: boolean | null }> | null | undefined;
  /** 분해 낱말의 용어 대상 상태(`view.candWords`). */
  candWords?: readonly CandWord[] | null;
  dictStat?: string | null;
  suggest?: MapSuggest | null;
  /** 제안 물리명의 사전 컬럼(suggest.dictColId 가 있을 때 이름을 보이려고 찾은 값). */
  suggestDict?: DictRef | null;
  descs?: ReadonlyArray<Pick<DescGroup, "cleanCmt" | "comments" | "rowCnt">> | null;
  maps?: readonly MapEntry[] | null;
  /** 낱말별 유사도(없거나 실패면 null). */
  sim?: TokenSimResult | null;
  fill?: EmbeddingFill | null;
  /** 추천 이름(fill.phys)이 사전에 있으면 그 컬럼. */
  fillDict?: DictRef | null;
}

/** 붙여 쓴 여러 낱말일 수 있는 덩어리 — 한글 4글자 이상(엔진이 띄어 쓰지 않은 미등록 낱말을 쪼개지 않는다). */
export function looksJoined(surface: string): boolean {
  return /^[가-힣]{4,}$/.test(surface.trim());
}

/** 맵핑 상태 한 줄 — 「맵핑: 코일 ID 가안 200행 · 맵핑 안 됨 12행」, 모두 한 컬럼 가안이면 「2행 모두 가안으로 맵핑됨」. 맵핑이 없으면 null. */
export function mapSummaryText(maps: readonly MapEntry[] | null | undefined): string | null {
  const groups = groupMaps(maps);
  if (groups.length === 0) return null;
  const unmapped = unmappedCount(maps);
  if (groups.length === 1 && unmapped === 0 && (groups[0].stat === "DRAFT" || groups[0].stat === "CONFIRMED")) {
    return `${groups[0].rowCnt.toLocaleString()}행 모두 ${MAP_STAT_LABEL[groups[0].stat]}으로 맵핑됨`;
  }
  const parts = groups.map((g) => {
    const stat = g.stat === "DRAFT" || g.stat === "CONFIRMED" ? `${MAP_STAT_LABEL[g.stat]} ` : g.stat === "MIXED" ? "가안·확정 " : "";
    return `${g.colName || g.colPhys || ""} ${stat}${g.rowCnt.toLocaleString()}행`;
  });
  if (unmapped > 0) parts.push(`맵핑 안 됨 ${unmapped.toLocaleString()}행`);
  return `맵핑: ${parts.join(" · ")}`;
}

/** 설명 갈림 한 줄. 설명이 1종 이하면 null. */
export function descSplitText(descs: JudgeInput["descs"]): string | null {
  const list = (descs ?? []).filter((d) => (d.cleanCmt ?? d.comments ?? "").trim() !== "");
  if (list.length < 2) return null;
  const head = list.slice(0, 2).map((d) => `${d.cleanCmt ?? d.comments} ${d.rowCnt.toLocaleString()}`);
  const more = list.length > 2 ? " · …" : "";
  return `설명이 ${list.length}종으로 갈림(${head.join(" · ")}${more}). 뜻이 다르면 관련 테이블에서 행을 체크해 다른 사전 컬럼에 맵핑`;
}

/**
 * 등록 판정(시안 1-B) — 색 한 줄과 이유 줄. 이유마다 단추가 있으면 `action` 을 준다.
 * 화면이 `view`·`tokenSim`·`view.maps` 와 사전 찾기 결과로 만든다. 서버 판정이 아니라 보여 주는 안내다.
 */
export function registerJudgement(input: JudgeInput): Judgement {
  const tokens = input.tokens ?? [];
  const maps = input.maps ?? [];
  const reasons: JudgeReason[] = [];
  const mapRows = maps.filter((m) => isMappable(m));

  if (isMapLocked(mapRows)) {
    return { ok: true, label: "맵핑 확정됨 — 바꾸려면 변환 규칙에서 확정 해제", reasons: [{ text: "확정된 맵핑은 이 화면에서 바꾸지 않음" }] };
  }

  const pushCommon = () => {
    const desc = descSplitText(input.descs);
    if (desc) reasons.push({ text: desc });
    const summary = mapSummaryText(maps);
    if (summary) reasons.push({ text: summary });
  };

  if (tokens.length === 0) {
    reasons.push({ text: "분해 결과가 없음. [설명 다듬기]·[용어 대조 실행] 뒤 다시 확인" });
    reasons.push({ text: "사전에 맞는 컬럼이 이미 있으면 골라서 맵핑(사람 지정)", btn: "사전 컬럼 찾기", action: { kind: "dict" } });
    pushCommon();
    return { ok: false, label: "용어 대조 전 — 판정할 수 없음", reasons };
  }

  const simTokens = mergeSim(tokens.map((t, i) => ({ ...t, seq: (t as { seq?: number }).seq ?? i + 1 })), input.sim ?? null);
  const stats = candStatMap(input.candWords);
  const unregistered = simTokens.filter(isUnregistered);
  const confirmed = unregistered.filter((t) => isConfirmedCand(stats, t.surface));
  const unknown = unregistered.filter((t) => !isConfirmedCand(stats, t.surface));

  /** 확인함 낱말 줄 — 다시 올리거나 유추할 일이 아니라 용어 사전에 등록할 일만 남았다. */
  const pushConfirmed = () => {
    if (confirmed.length === 0) return;
    const names = confirmed.map((t) => `「${t.surface}」${t.abbr && !t.abbr.includes(PLACEHOLDER_MARK) ? `(${t.abbr})` : ""}`).join(", ");
    reasons.push({
      text: `확인함 낱말: ${names}. 용어 대상 탭 [확인함 일괄 등록]으로 용어 사전에 등록하면 새 컬럼을 만들 수 있음`,
      btn: "용어 대상 탭에서 보기",
      action: { kind: "cand", words: confirmed.map((t) => t.surface), addWords: [] },
    });
  };

  if (unknown.length === 0 && confirmed.length > 0) {
    pushConfirmed();
    pushCommon();
    return { ok: false, pending: true, label: `용어 사전 등록만 남음 — 확인함 낱말 ${confirmed.length}개`, reasons };
  }

  if (unknown.length > 0) {
    const words = unknown.map((t) => t.surface);
    const tops = unknown
      .map((t) => ({ surface: t.surface, top: t.sim?.candidates?.[0] }))
      .filter((x): x is { surface: string; top: NonNullable<typeof x.top> } => x.top != null);
    const listed = words.map((w) => `「${w}」${isOpenCand(stats, w) ? `(${candStatLabel(stats.get(w.toUpperCase()))})` : ""}`).join(", ");
    let first = `미등록 낱말: ${listed}`;
    if (!input.fill && tops.length > 0) {
      first +=
        tops.length === 1 && unknown.length === 1
          ? `. 임베딩 추천 1위 「${tops[0].top.termName}」(${fmtScore(tops[0].top.score)})`
          : `. 임베딩 추천 1위: ${tops.map((x) => `${x.surface} → ${x.top.termName}(${fmtScore(x.top.score)})`).join(", ")}`;
    } else {
      first += ". 이대로는 새 컬럼을 만들 수 없음";
    }
    reasons.push({ text: first, btn: "용어 대상 탭에서 보기", action: { kind: "cand", words, addWords: words.filter((w) => !isOpenCand(stats, w)) } });
    pushConfirmed();
    for (const w of words.filter(looksJoined)) {
      reasons.push({ text: `「${w}」은(는) 띄어 쓰지 않은 여러 낱말일 수 있음 — 아래 「다듬은 설명」을 띄어 써서 저장하면 다시 분해함` });
    }
    if (input.fill) {
      const pairs = fillPairsText(input.fill.pairs);
      if (input.fillDict) {
        reasons.push({
          text: `임베딩 추천: ${pairs}. 추천 이름 「${mapNameText(input.fillDict.columnName, input.fillDict.physName)}」은 사전에 이미 있음`,
          btn: "이 사전 컬럼에 맵핑",
          action: { kind: "pick", ...input.fillDict },
        });
      } else {
        reasons.push({
          text: `임베딩 추천: ${pairs}. 같은 뜻이면 추천으로 이름을 고쳐 바로 등록`,
          btn: "추천으로 이름 고치기",
          action: { kind: "fill", logical: input.fill.logical, phys: input.fill.phys },
        });
      }
    }
    if (!input.fillDict) {
      reasons.push({ text: "사전에 맞는 컬럼이 이미 있으면 골라서 맵핑(사람 지정)", btn: "사전 컬럼 찾기", action: { kind: "dict" } });
    }
    pushCommon();
    return { ok: false, label: `컬럼 등록 불가 — 미등록 낱말 ${unknown.length}개`, reasons };
  }

  let label: string;
  let ok = true;
  const phys = input.suggest?.phys ?? "";
  if (input.dictStat === "BLOCKED") {
    ok = false;
    label = "컬럼 등록 불가 — 사전 대응 막힘";
  } else if (input.suggest?.dictColId != null) {
    const name = input.suggestDict ? mapNameText(input.suggestDict.columnName, input.suggestDict.physName) : phys;
    label = `컬럼 등록 가능 — 사전에 「${name}」 있음`;
  } else {
    label = "컬럼 등록 가능 — 사전에 없어 새로 만듦";
  }
  for (const t of simTokens) {
    if (t.status === "SYNONYM" && t.termName && t.termName !== t.surface) {
      const score = t.sim?.matchScore != null ? `(유사도 ${fmtScore(t.sim.matchScore)})` : "";
      reasons.push({ text: `「${t.surface}」은(는) 「${t.termName}」의 별칭으로 분해${score}` });
    }
  }
  if (ok && phys && phys === input.columnName) reasons.push({ text: "기존 컬럼명과 새 물리명이 같음 — 이관 때 이름 변경 없음" });
  pushCommon();
  return { ok, label, reasons };
}

// ── 다듬은 설명 기본값 ─────────────────────────────────────────────────────

/**
 * 「다듬은 설명」 칸에 처음 넣을 글 — 사람이 고친 설명이면 그 글, 정방향 분해 토큰이 있으면 낱말을 한 칸씩 띄운 글(「탈지 약품 보급 량」),
 * 없으면(설명 없음·역분해·분해 전) 다듬은 설명.
 */
export function cleanDefault(rep: Pick<DescGroup, "cleanCmt" | "cleanEdited" | "split"> | null | undefined): string {
  if (!rep) return "";
  if (rep.cleanEdited) return rep.cleanCmt ?? "";
  const tokens = rep.split?.mode === "REVERSE" ? [] : (rep.split?.tokens ?? []);
  const spaced = tokens.map((t) => t.surface.trim()).filter(Boolean).join(" ");
  return spaced || (rep.cleanCmt ?? "");
}

// ── 용어 사전에 없는 낱말 표시 ─────────────────────────────────────────────

export const UNKNOWN_WORD_TIP = "용어 사전에 없음";

export interface MarkPart {
  text: string;
  unknown: boolean;
}

/** 표시할 낱말 — 모르는 낱말(UNKNOWN)·용어 대상(CANDIDATE), 숫자 제외. */
export function isMarkedToken(t: MarkToken): boolean {
  return !(t.numeric ?? isNumericSurface(t.surface)) && (t.status === "UNKNOWN" || t.status === "CANDIDATE");
}

/** 토큰을 한 칸씩 띄워 이은 글 조각. 낱말 사이 공백은 표시 없는 조각이다. */
export function markTokens(tokens: readonly MarkToken[]): MarkPart[] {
  const out: MarkPart[] = [];
  tokens.forEach((t, i) => {
    if (i > 0) out.push({ text: " ", unknown: false });
    out.push({ text: t.surface, unknown: isMarkedToken(t) });
  });
  return mergePlain(out);
}

function mergePlain(parts: MarkPart[]): MarkPart[] {
  const out: MarkPart[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && !last.unknown && !p.unknown) last.text += p.text;
    else out.push({ ...p });
  }
  return out;
}

/** 글 안에서 낱말이 나온 곳을 모두 표시한다(긴 낱말 먼저, 겹치지 않게). 낱말이 없으면 글 한 조각. */
export function markWords(text: string | null | undefined, words: readonly string[] | null | undefined): MarkPart[] {
  const src = text ?? "";
  if (!src) return [];
  const list = [...new Set((words ?? []).map((w) => w.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (list.length === 0) return [{ text: src, unknown: false }];
  const marked = new Array<boolean>(src.length).fill(false);
  for (const w of list) {
    let from = 0;
    for (;;) {
      const at = src.indexOf(w, from);
      if (at < 0) break;
      const free = marked.slice(at, at + w.length).every((m) => !m);
      if (free) marked.fill(true, at, at + w.length);
      from = at + (free ? w.length : 1);
    }
  }
  const out: MarkPart[] = [];
  for (let i = 0; i < src.length; i += 1) {
    const last = out[out.length - 1];
    if (last && last.unknown === marked[i]) last.text += src[i];
    else out.push({ text: src[i], unknown: marked[i] });
  }
  return out;
}

/** 토큰의 모르는 낱말(중복 없이). */
export function markedWordsOf(tokens: readonly MarkToken[] | null | undefined): string[] {
  return [...new Set((tokens ?? []).filter(isMarkedToken).map((t) => t.surface))];
}

/**
 * 목록 「설명(용어별 띄움)」 칸 조각 — 토큰이 오면 낱말을 띄워 잇고 모르는 낱말을 표시, 아니면 `text` 에서 `unknownWords` 를 찾아 표시.
 */
export function listDescParts(row: { tokens?: readonly MarkToken[] | null; unknownWords?: readonly string[] | null }, text: string | null | undefined): MarkPart[] {
  if (row.tokens && row.tokens.length > 0) return markTokens(row.tokens);
  return markWords(text, row.unknownWords);
}

/** 관련 테이블 행의 설명에 맞는 설명 묶음(다듬은 설명, 없으면 원문으로 맞춤)의 모르는 낱말. 묶음을 모르면 빈 배열. */
export function rowUnknownWords(
  row: { cleanCmt?: string | null; comments?: string | null },
  descs: ReadonlyArray<Pick<DescGroup, "cleanCmt" | "comments" | "split"> & { descKey?: string | null }> | null | undefined,
): string[] {
  const key = (row.cleanCmt ?? row.comments ?? "").trim();
  if (!key) return [];
  const d = (descs ?? []).find((x) => (x.descKey ?? x.cleanCmt ?? x.comments ?? "").trim() === key);
  return markedWordsOf(d?.split?.tokens);
}

// ── 목록 「맵핑」·「대상」 칸 ──────────────────────────────────────────────

/**
 * 목록 「맵핑」 칸 — 맵핑 없음 「맵핑 안 됨」, 사전 컬럼이 둘 이상 「여러 개」, 한 컬럼이면 「가안」, 묶음 상태가 규칙 확정·이관 끝이면 「확정」.
 * 행에 `mapStat` 이 오면(ASSUMED) 그 값을 쓴다. 일부 행만 맵핑했어도 한 컬럼이면 「가안」이고 툴팁에 행 수를 보인다.
 */
export function listMapCell(row: {
  mappedCnt?: number | null;
  mapColCnt?: number | null;
  mapStat?: string | null;
  groupStat?: string | null;
}): BadgeSpec & { muted: boolean } {
  const mapped = row.mappedCnt ?? 0;
  if (mapped === 0) return { label: "맵핑 안 됨", tone: "neutral", muted: true };
  if (row.mapStat === "MIXED" || (row.mapColCnt ?? 0) > 1) return { label: "여러 개", tone: "warning", muted: false };
  const confirmed = row.mapStat != null ? row.mapStat === "CONFIRMED" : row.groupStat === "RULED" || row.groupStat === "MIGRATED";
  return confirmed ? { label: MAP_STAT_LABEL.CONFIRMED, tone: "success", muted: false } : { label: MAP_STAT_LABEL.DRAFT, tone: "primary", muted: false };
}

/** 목록 「맵핑」 칸 툴팁 — 「코일 ID (COIL_ID) · 맵핑 2 / 3행」. */
export function listMapTip(row: { mappedCnt?: number | null; tableCnt?: number | null; mapColName?: string | null; mapColPhys?: string | null }): string {
  const mapped = row.mappedCnt ?? 0;
  if (mapped === 0) return "";
  const name = mapNameText(row.mapColName, row.mapColPhys);
  const cnt = `맵핑 ${mapped.toLocaleString()} / ${(row.tableCnt ?? 0).toLocaleString()}행`;
  return name ? `${name} · ${cnt}` : cnt;
}

/** 목록 「대상」 칸 — Y 「대상」, PART 「일부 대상」, 아니면 흐린 「대상 아님」. */
export function regTargetCell(t: RegTarget | string | null | undefined): BadgeSpec & { muted: boolean } {
  if (t === "Y") return { label: "대상", tone: "primary" as Tone, muted: false };
  if (t === "PART") return { label: "일부 대상", tone: "primary", muted: false };
  return { label: "대상 아님", tone: "neutral", muted: true };
}

/** 카드 머리의 등록 대상 표시. */
export function regTargetHeadText(t: RegTarget | string | null | undefined): string {
  if (t === "Y") return "등록 대상";
  if (t === "PART") return "일부 등록 대상";
  return "등록 대상 아님";
}

/** 컬럼 등록 대상 넣기·빼기 알림. */
export function targetMessage(kind: "add" | "remove", rows: number): string {
  const n = rows.toLocaleString();
  return kind === "add" ? `${n}행을 등록 대상에 담았습니다 — 「등록 대상」 탭에서 한 번에 처리` : `${n}행을 등록 대상에서 뺐습니다`;
}
