/**
 * 분해 토큰 조합(TSK-04-04 design.md §6.16, 불변 규칙 I1). FE 는 분해 규칙을 따로 구현하지 않는다 — 토큰을 고친 뒤의
 * 재계산(추천 도메인·중복·표시명)은 compare 재호출로 서버에 맡긴다. 여기서는 화면 표시와 선검사만 한다.
 */
import type { NameToken, PickedTerm } from "./types";

/** 미등록·약어 없는 자리. 글자 그대로 `***` 다. */
export const PLACEHOLDER = "***";

function isResolved(token: NameToken): boolean {
  return (
    token.status !== "UNKNOWN" &&
    token.status !== "NO_ABBR" &&
    token.termId != null
  );
}

// ── 용어 뒤 숫자·{N}(2026-12-21) ─────────────────────────────────────────
// 서버는 숫자를 따로 토큰으로 두지 않고 앞 용어 토큰에 붙여 준다(셀{N} → CEL{N}, 끝에 띄어 쓴 순번 두께 1 → THK_1).
// 용어 등록·새 도메인처럼 용어만 필요한 자리에서는 숫자를 뗀다 — {N} 은 용어 사전에 넣지 않는다.

/** 이름·약어 끝에서 토큰의 숫자를 뗀 말. 숫자가 없으면 그대로. */
export function bareText(text: string, number: string | null | undefined): string {
  return number && text.endsWith(number) ? text.slice(0, -number.length).replace(/[\s_]+$/, "") : text;
}

/** 토큰의 숫자를 뗀 입력 글자. */
export function bareSurface(t: Pick<NameToken, "surface" | "number">): string {
  return bareText(t.surface, t.number);
}

/** 입력 글자에서 숫자 쪽 — 「셀1」 은 `1`, 순번 「두께 1」 은 ` 1`, 숫자가 없으면 빈 글자. */
function numberTail(t: Pick<NameToken, "surface" | "number">): string {
  return t.surface.slice(bareSurface(t).length);
}

/** 팝업에서 고른 용어(숫자 없음)에 그 토큰의 숫자를 다시 붙인다. */
export function withTokenNumber(term: PickedTerm, t: Pick<NameToken, "surface" | "number">): PickedTerm {
  const tail = numberTail(t);
  if (!tail) return term;
  const abbr = term.engAbbr?.trim();
  return { ...term, termName: `${term.termName}${tail}`, engAbbr: abbr ? `${abbr}${tail.replace(/^\s+/, "_")}` : term.engAbbr };
}

export function composePhysName(tokens: NameToken[]): string {
  return tokens.map((t) => (isResolved(t) ? t.abbr : PLACEHOLDER)).join("_");
}

/**
 * 토큰이 논리명에 쓰는 낱말(D-170). 서버가 준 word 가 먼저다. 없으면 별칭(상태 SYNONYM)·미등록은 입력한 말, 그 밖은 대표 용어 이름이다.
 * 물리명은 어느 쪽이든 고른 용어의 약어다 — 같은 용어를 익숙한 말로 불러도 물리명은 하나다.
 */
export function tokenWord(t: NameToken): string {
  if (t.word) return t.word;
  if (t.status === "SYNONYM" || t.termId == null || !t.termName) return t.surface;
  return t.termName;
}

/** 빈칸을 뗀 낱말 — 띄어 쓴 합성어(「작업자 사번」)와 그 대표 이름(작업자사번)을 같은 말로 본다(D-172 결정 13). */
function compact(word: string): string {
  return word.replace(/\s+/g, "");
}

/** 띄어 쓴 덩어리 여러 개를 합성어 하나로 찾은 토큰인가 — 입력 글자(surface)에 빈칸이 있다(D-172 결정 13). */
export function isSpacedCompound(t: Pick<NameToken, "surface" | "termId" | "number">): boolean {
  return t.termId != null && /\s/.test(bareSurface(t).trim());
}

/** 낱말이 고른 용어의 대표 이름과 같은가(빈칸 무시) — 「작업자 사번」 = 작업자사번. */
export function isMainWord(word: string, termName: string | null | undefined): boolean {
  return !!termName && compact(word) === compact(termName);
}

export function composeLogicalName(tokens: NameToken[]): string {
  return tokens.map(tokenWord).join(" ");
}

export function hasPlaceholder(tokens: NameToken[]): boolean {
  return tokens.some((t) => !isResolved(t));
}

/**
 * seq 자리를 용어로 바꾼다(새 배열). word 는 논리명에 쓸 낱말(대표 용어 이름 또는 그 별칭, 없으면 대표 용어 이름)이다.
 * 약어가 없는 용어면 NO_ABBR, 동음이의어 자리는 AMBIGUOUS 를 유지하고, 그 밖은 낱말이 대표 이름이면 MATCHED·아니면 SYNONYM 이다.
 */
export function replaceToken(
  tokens: NameToken[],
  seq: number,
  term: PickedTerm,
  word?: string,
): NameToken[] {
  return tokens.map((t) => {
    if (t.seq !== seq) return t;
    const abbr =
      term.engAbbr && term.engAbbr.trim() !== "" ? term.engAbbr : null;
    const w = word ?? term.termName;
    return {
      ...t,
      // 띄어 쓴 합성어(「작업자 사번」)는 대표 이름과 빈칸만 달라 별칭이 아니다(D-172).
      status: !abbr ? "NO_ABBR" : t.status === "AMBIGUOUS" ? "AMBIGUOUS" : isMainWord(w, term.termName) ? "MATCHED" : "SYNONYM",
      word: w,
      termId: term.termId,
      termName: term.termName,
      senseNo: term.senseNo,
      engAbbr: abbr,
      abbr: abbr ?? PLACEHOLDER,
    };
  });
}

// ── 토큰 합치기·나누기(I3c) ──────────────────────────────────────────────
// 분해 규칙은 서버에 둔다. 화면은 입력 글자만 고쳐(따옴표로 묶거나 띄어 써서) 다시 [분해] 한다 — 사람이 고친 입력이 칸에 남아
// 따옴표 쓰는 법도 함께 보인다. 따옴표("…"·'…'·「…」)로 묶은 구간은 서버가 나누지 않는다.

/** 중괄호는 숫자 자리 {N} 의 글자다. */
const WORD = /[가-힣A-Za-z0-9{}]/;
const QUOTE_OPEN = `"'「`;
const QUOTE_CLOSE = `"'」`;
const isWord = (c: string | undefined) => c !== undefined && WORD.test(c);

/** 토큰마다 입력 안의 자리 [start, end). 토큰 글자를 차례로 찾지 못하면 null. 따옴표 안 구분자(공백 등)는 건너뛴다. */
export function locateTokens(input: string, tokens: readonly Pick<NameToken, "surface">[]): { start: number; end: number }[] | null {
  const out: { start: number; end: number }[] = [];
  let i = 0;
  for (const t of tokens) {
    if (!t.surface) return null;
    while (i < input.length && !isWord(input[i])) i += 1;
    const start = i;
    for (const ch of t.surface) {
      // 띄어 쓴 합성어 토큰(「작업자 사번」)의 빈칸 — 입력의 구분자는 아래에서 건너뛴다.
      if (!isWord(ch)) continue;
      while (i < input.length && i > start && !isWord(input[i])) i += 1;
      if (i >= input.length || input[i].toUpperCase() !== ch.toUpperCase()) return null;
      i += 1;
    }
    out.push({ start, end: i });
  }
  return out;
}

/** 토큰을 감싼 따옴표 쌍(사이 공백 허용)이 있으면 그 바깥 자리. 없으면 그대로. */
function quotedRange(input: string, start: number, end: number): { start: number; end: number } {
  let l = start - 1;
  while (l >= 0 && input[l] === " ") l -= 1;
  let r = end;
  while (r < input.length && input[r] === " ") r += 1;
  const q = l >= 0 ? QUOTE_OPEN.indexOf(input[l]) : -1;
  return q >= 0 && input[r] === QUOTE_CLOSE[q] ? { start: l, end: r + 1 } : { start, end };
}

/** [start, end) 를 text 로 바꾼다. 앞뒤 글자와 붙지 않게 띄운다. */
function splice(input: string, start: number, end: number, text: string): string {
  const before = input.slice(0, start);
  const after = input.slice(end);
  const lead = before && !before.endsWith(" ") ? " " : "";
  const tail = after && !after.startsWith(" ") ? " " : "";
  return `${before}${lead}${text}${tail}${after}`.trim();
}

/** 두 글자 이상이면 따옴표로 묶는다 — 다시 분해해도 사전이 나누거나 붙이지 못하게. */
const pin = (s: string) => (s.length >= 2 ? `"${s}"` : s);
/** 토큰을 묶고 숫자는 따옴표 밖에 둔다 — `"압연롤"{N}`. */
const pinToken = (t: Pick<NameToken, "surface" | "number">) => `${pin(bareSurface(t))}${numberTail(t)}`;

/** 입력 자리를 못 찾았을 때 — 토큰을 띄어 써서 입력을 다시 만든다(미등록 두 글자 이상은 묶어 그대로 남게). */
function rebuild(tokens: readonly NameToken[], replace: (i: number) => string | null): string {
  return tokens
    .map((t, i) => replace(i) ?? (t.status === "UNKNOWN" ? pinToken(t) : t.surface))
    .filter((s) => s !== "")
    .join(" ");
}

/**
 * 이어진 토큰 from~to(배열 자리, 둘 다 포함)를 한 토큰으로 — 입력에서 그 구간을 따옴표로 묶는다.
 * 예: 「근 접 조도」, 0~1 → 「"근접" 조도」. 한 개 이하면 null.
 */
export function mergeTokensInInput(input: string, tokens: readonly NameToken[], from: number, to: number): string | null {
  if (from < 0 || to >= tokens.length || to <= from) return null;
  // 띄어 쓴 합성어 토큰(「작업자 사번」)도 다른 토큰처럼 빈칸 없이 붙인다.
  const last = tokens[to];
  const merged = `"${tokens.slice(from, to).map((t) => compact(t.surface)).join("")}${compact(bareSurface(last))}"${numberTail(last)}`;
  const loc = locateTokens(input, tokens);
  if (!loc) return rebuild(tokens, (i) => (i === from ? merged : i > from && i <= to ? "" : null));
  const start = quotedRange(input, loc[from].start, loc[from].end).start;
  const end = quotedRange(input, loc[to].start, loc[to].end).end;
  return splice(input, start, end, merged);
}

/**
 * 토큰 하나를 at 글자 뒤에서 둘로 — 입력에서 그 토큰을 띄어 쓰고, 두 글자 이상인 쪽은 따옴표로 묶는다.
 * 예: 「"근접" 조도」, 0, 1 → 「근 접 조도」. 나눌 수 없으면 null.
 */
export function splitTokenInInput(input: string, tokens: readonly NameToken[], index: number, at: number): string | null {
  const t = tokens[index];
  const word = t ? bareSurface(t) : "";
  if (!t || at < 1 || at >= word.length) return null;
  // 띄어 쓴 합성어 토큰(「작업자 사번」)을 빈칸 앞뒤에서 나누면 조각 끝의 빈칸은 뗀다.
  const text = `${pin(word.slice(0, at).trim())} ${pin(word.slice(at).trim())}${numberTail(t)}`;
  const loc = locateTokens(input, tokens);
  if (!loc) return rebuild(tokens, (i) => (i === index ? text : null));
  const r = quotedRange(input, loc[index].start, loc[index].end);
  return splice(input, r.start, r.end, text);
}

/**
 * 토큰으로 다시 분해할 입력을 만든다 — 용어가 정해진 자리는 용어 이름, 미등록 두 글자 이상은 따옴표로 묶어
 * [합치기]·[나누기] 로 정한 경계가 다시 분해해도 유지되게 한다. 예: `"근접" "조도센서"` 에서 근접을 등록한 뒤 → `근접 "조도센서"`.
 */
export function inputFromTokens(tokens: readonly NameToken[]): string {
  return tokens
    .map((t) => (t.termId != null && t.termName ? tokenWord(t) : t.status === "UNKNOWN" ? pinToken(t) : t.surface))
    .join(" ");
}

// ── 사용할 말(D-170) ─────────────────────────────────────────────────────

/** 「사용할 말」 후보 한 건. value 는 `{termId}|{낱말}` 이다. */
export interface WordOption {
  value: string;
  termId: number;
  word: string;
  /** 대표 용어 이름인지. */
  main: boolean;
  label: string;
}

/** 선택 칸 값 — `{termId}|{낱말}`. 용어가 없으면 빈 글자. */
export function wordValue(t: NameToken): string {
  return t.termId != null ? `${t.termId}|${tokenWord(t)}` : "";
}

/** 선택 칸 값을 용어 ID·낱말로 푼다. 낱말에 | 가 있어도 첫 | 에서만 자른다. */
export function parseWordValue(value: string): { termId: number; word: string } | null {
  const i = value.indexOf("|");
  if (i <= 0) return null;
  const termId = Number(value.slice(0, i));
  return Number.isFinite(termId) ? { termId, word: value.slice(i + 1) } : null;
}

/**
 * 토큰이 고를 수 있는 낱말 — 후보 용어마다 대표 이름과 그 별칭. 후보 용어가 둘 이상이면(동음이의어) 어느 용어인지
 * 이름·약어를 붙인다. 같은 용어·같은 낱말은 한 번만.
 * 띄어 쓴 덩어리를 합성어로 찾은 토큰(「작업자 사번」, D-172 결정 13)은 입력한 말을 그 용어의 별칭처럼 대표 이름 다음에 둔다 —
 * 서버가 입력한 말을 논리명 낱말로 주므로 선택 칸의 지금 값이 목록에 있어야 한다.
 */
export function wordOptions(t: NameToken): WordOption[] {
  const out: WordOption[] = [];
  const seen = new Set<string>();
  const multi = new Set(t.candidates.map((c) => c.termId)).size > 1;
  const spaced = isSpacedCompound(t) ? t.surface.trim() : null;
  for (const c of t.candidates) {
    const termLabel = `${c.termName}${c.senseNo > 1 ? ` (${c.senseNo})` : ""}${c.engAbbr ? ` ${c.engAbbr}` : ""}`;
    const words: [string, boolean][] = [
      [c.termName, true],
      ...(spaced && c.termId === t.termId ? [[spaced, false] as [string, boolean]] : []),
      ...(c.synonyms ?? []).map((w): [string, boolean] => [w, false]),
    ];
    for (const [word, main] of words) {
      const value = `${c.termId}|${word}`;
      if (!word || seen.has(value)) continue;
      seen.add(value);
      const label = multi ? `${word} — ${termLabel}` : main ? `${word} (대표)` : word;
      out.push({ value, termId: c.termId, word, main, label });
    }
  }
  return out;
}

/** 같은 용어가 두 번 이상 들어간 대표 용어 이름(D-170 결정 3 — 경고만, 저장은 막지 않는다). 예: 부재료 유형 구분 → 구분. */
export function repeatedTerms(tokens: readonly NameToken[]): string[] {
  const count = new Map<number, { name: string; n: number }>();
  for (const t of tokens) {
    if (t.termId == null || !t.termName || t.status === "UNKNOWN") continue;
    const cur = count.get(t.termId);
    count.set(t.termId, { name: bareText(t.termName, t.number), n: (cur?.n ?? 0) + 1 });
  }
  return [...count.values()].filter((x) => x.n > 1).map((x) => x.name);
}

/** 고른 순번(seq)들이 이어진 두 개 이상이면 배열 자리 [from, to], 아니면 null. */
export function contiguousRange(tokens: readonly NameToken[], seqs: readonly number[]): [number, number] | null {
  if (seqs.length < 2) return null;
  const idx = seqs.map((s) => tokens.findIndex((t) => t.seq === s)).sort((a, b) => a - b);
  if (idx[0] < 0) return null;
  for (let k = 1; k < idx.length; k += 1) if (idx[k] !== idx[k - 1] + 1) return null;
  return [idx[0], idx[idx.length - 1]];
}

/**
 * 분해 토큰 표의 열 폭(`columnSizing="fit"` — `width` 는 비율, 칸이 좁으면 `minWidth`(없으면 `width`)까지 줄고 그 합이
 * 표 폭보다 넓으면 가로 스크롤이 생긴다. Local-Rules §30).
 */
export const TOKEN_COLUMN_SIZES = {
  // 최소 폭 합 498px + 체크 칸(TOKEN_CHECK_COLUMN_WIDTH) 50px = 548px — 1280 폭에서 이 표가 받는 565px(e2e 실측)에서
  // 세로 스크롤바 몫 17px 을 뺀 548px 안에 든다. 체크 칸은 [합치기]·[나누기] 가 쓴다.
  seq: { width: 50, minWidth: 40 },
  // 토큰·매칭·약어는 말줄임돼도 셀 툴팁(값)으로 다 볼 수 있어 줄인다.
  surface: { width: 120, minWidth: 80 },
  // 사용할 말 — 고른 낱말과(대표 이름과 다르면) 대표 용어를 함께 그린다. 칸을 눌러 낱말을 고른다(D-170).
  WORD: { width: 140, minWidth: 94 },
  ABBR_TEXT: { width: 90, minWidth: 64 },
  // 처리 칸은 버튼·긴 안내 문구(「약어 없음 — 용어 관리에서 약어 등록」)를 그리고 툴팁이 없어(tooltip:false) 덜 줄인다.
  ACTION: { width: 240, minWidth: 220 },
} as const satisfies Record<string, { width: number; minWidth?: number }>;

/** 분해 토큰 표의 체크 칸 폭(ag-grid 선택 열 기본 폭) — 최소 폭 합 계산에 넣는다. */
export const TOKEN_CHECK_COLUMN_WIDTH = 50;
