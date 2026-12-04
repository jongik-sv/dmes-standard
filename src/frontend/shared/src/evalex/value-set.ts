import type { Dec } from "./decimal";

/**
 * 값 집합 대수(TSK-03-04 design §6.8). 값 공간은 `도메인 값 ∪ {NULL}` 이다(06:354).
 *
 * 영역: decimal(NUMBER, 연속), integer(일자 String·Boolean, 1 단위 이산), string(그 밖의 STRING, UTF-16 코드유닛 순서).
 * string 구간은 글자 수(코드 포인트) 범위를 더 가질 수 있다(패턴 `M_____`).
 * integer 영역은 만들 때 열린 끝을 닫힌 정수 끝으로 바꾸므로 비어 있는지 판정이 `lo <= hi` 한 줄이 된다.
 */
export type Coord = Dec | string;
export type Bound = { v: Coord; open: boolean } | null;
/** 글자 수 범위 [아래, 위]. 위 끝이 없으면 Infinity. */
export type LenRange = [number, number];
export interface Interval {
  lo: Bound;
  hi: Bound;
  /** string 만 — 글자 수가 이 범위인 값만 든다. 없으면 제한이 없다. */
  len?: LenRange | undefined;
}
export type ValueSet =
  | { kind: "exact"; intervals: Interval[]; hasNull: boolean }
  | { kind: "unknown"; hasNull: boolean };
export type ExactSet = Extract<ValueSet, { kind: "exact" }>;

export interface Domain {
  kind: "decimal" | "integer" | "string";
  min?: Dec;
  max?: Dec;
}

function cmp(a: Coord, b: Coord): number {
  if (typeof a === "string" || typeof b === "string") {
    const x = String(a);
    const y = String(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return a.cmp(b);
}

function nonEmpty(iv: Interval): boolean {
  if (iv.len) return hasStringOfLength(iv, iv.len);
  if (!iv.lo || !iv.hi) return true;
  const c = cmp(iv.lo.v, iv.hi.v);
  return c < 0 || (c === 0 && !iv.lo.open && !iv.hi.open);
}

/** 글자 수 범위 안의 값이 구간에 하나라도 있는가 — 아래 끝을 넘는 가장 작은 값을 위 끝과 견준다. */
function hasStringOfLength(iv: Interval, [min, max]: LenRange): boolean {
  if (min > max) return false;
  const s = firstString(iv.lo, min, max);
  if (s === undefined || !iv.hi) return s !== undefined;
  const c = cmp(s, iv.hi.v);
  return c < 0 || (c === 0 && !iv.hi.open);
}

/** 아래 끝 이상이고 글자 수가 범위 안인 가장 작은 값. 없으면 undefined. */
function firstString(lo: Bound, min: number, max: number): string | undefined {
  const pad = (s: string, len: number, to: number) => (len >= to ? s : s + "\0".repeat(to - len));
  if (!lo) return pad("", 0, min);
  const s = lo.v as string;
  const chars = [...s];
  const n = chars.length;
  if (lo.open ? n < max : n <= max) return pad(s, n, lo.open ? Math.max(min, n + 1) : min);
  for (let i = max - 1; i >= 0; i--) {
    const next = nextChar(chars[i].codePointAt(0) as number);
    if (next !== undefined) return pad(chars.slice(0, i).join("") + String.fromCodePoint(next), i + 1, min);
  }
  return undefined;
}

/** UTF-16 코드 유닛 순서의 다음 글자(대리쌍 글자는 U+D7FF 와 U+E000 사이에 온다). 없으면 undefined. */
function nextChar(cp: number): number | undefined {
  if (cp === 0xd7ff) return 0x10000;
  if (cp === 0x10ffff) return 0xe000;
  return cp === 0xffff ? undefined : cp + 1;
}

/** 두 아래 끝 가운데 큰 쪽(같으면 열림 우선). */
function maxLo(a: Bound, b: Bound): Bound {
  if (!a) return b;
  if (!b) return a;
  const c = cmp(a.v, b.v);
  if (c !== 0) return c > 0 ? a : b;
  return { v: a.v, open: a.open || b.open };
}

/** 두 위 끝 가운데 작은 쪽(같으면 열림 우선). */
function minHi(a: Bound, b: Bound): Bound {
  if (!a) return b;
  if (!b) return a;
  const c = cmp(a.v, b.v);
  if (c !== 0) return c < 0 ? a : b;
  return { v: a.v, open: a.open || b.open };
}

/** 정렬·병합·정수 끝 정규화. */
export function normalize(intervals: Interval[], domain: Domain): Interval[] {
  let list = intervals;
  if (domain.kind === "integer") {
    list = [];
    for (const iv of intervals) {
      let lo: Bound = iv.lo ? { v: (iv.lo.v as Dec)[iv.lo.open ? "floor" : "ceil"]().plus(iv.lo.open ? 1 : 0), open: false } : null;
      let hi: Bound = iv.hi ? { v: (iv.hi.v as Dec)[iv.hi.open ? "ceil" : "floor"]().minus(iv.hi.open ? 1 : 0), open: false } : null;
      if (domain.min && (!lo || (lo.v as Dec).lt(domain.min))) lo = { v: domain.min, open: false };
      if (domain.max && (!hi || (hi.v as Dec).gt(domain.max))) hi = { v: domain.max, open: false };
      list.push({ lo, hi });
    }
  }
  const sorted = list.filter(nonEmpty).sort((a, b) => {
    if (!a.lo) return b.lo ? -1 : 0;
    if (!b.lo) return 1;
    const c = cmp(a.lo.v, b.lo.v);
    if (c !== 0) return c;
    return Number(a.lo.open) - Number(b.lo.open);
  });
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && touches(last, iv, domain)) {
      last.hi = !last.hi || !iv.hi ? null : cmp(iv.hi.v, last.hi.v) > 0 || (cmp(iv.hi.v, last.hi.v) === 0 && !iv.hi.open) ? iv.hi : last.hi;
    } else {
      out.push({ ...iv });
    }
  }
  return out;
}

/** 앞 구간 a 와 뒤 구간 b(b.lo ≥ a.lo)가 겹치거나 맞닿는가. */
function touches(a: Interval, b: Interval, domain: Domain): boolean {
  if (a.len?.[0] !== b.len?.[0] || a.len?.[1] !== b.len?.[1]) return false;
  if (!a.hi || !b.lo) return true;
  const c = cmp(b.lo.v, a.hi.v);
  if (domain.kind === "integer") return (b.lo.v as Dec).lte((a.hi.v as Dec).plus(1));
  return c < 0 || (c === 0 && !(a.hi.open && b.lo.open));
}

export function full(domain: Domain, hasNull: boolean): ExactSet {
  return exact([{ lo: null, hi: null }], domain, hasNull);
}

export function exact(intervals: Interval[], domain: Domain, hasNull: boolean): ExactSet {
  return { kind: "exact", intervals: normalize(intervals, domain), hasNull };
}

export function point(v: Coord, domain: Domain): ExactSet {
  return exact([{ lo: { v, open: false }, hi: { v, open: false } }], domain, false);
}

export function intersect(a: ExactSet, b: ExactSet, domain: Domain): ExactSet {
  const out: Interval[] = [];
  for (const x of a.intervals) {
    for (const y of b.intervals) {
      const iv = intersectInterval(x, y);
      if (nonEmpty(iv)) out.push(iv);
    }
  }
  return exact(out, domain, a.hasNull && b.hasNull);
}

function intersectInterval(x: Interval, y: Interval): Interval {
  const len: LenRange | undefined = x.len && y.len ? [Math.max(x.len[0], y.len[0]), Math.min(x.len[1], y.len[1])] : (x.len ?? y.len);
  return { lo: maxLo(x.lo, y.lo), hi: minHi(x.hi, y.hi), len };
}

export function union(list: ExactSet[], domain: Domain): ExactSet {
  return exact(
    list.flatMap((s) => s.intervals),
    domain,
    list.some((s) => s.hasNull),
  );
}

/** 비NULL 여집합(NULL 은 싣지 않는다). 글자 수 범위가 있는 집합에는 쓰지 않는다({@link subtract}). */
export function complementNonNull(a: ExactSet, domain: Domain): ExactSet {
  const out: Interval[] = [];
  let lo: Bound = null;
  let first = true;
  for (const iv of a.intervals) {
    if (first) {
      first = false;
      if (iv.lo) out.push({ lo: null, hi: { v: iv.lo.v, open: !iv.lo.open } });
    } else if (iv.lo) {
      out.push({ lo, hi: { v: iv.lo.v, open: !iv.lo.open } });
    }
    lo = iv.hi ? { v: iv.hi.v, open: !iv.hi.open } : null;
    if (!iv.hi) return exact(out, domain, false);
  }
  if (first) return full(domain, false);
  out.push({ lo, hi: null });
  return exact(out, domain, false);
}

export function subtract(a: ExactSet, b: ExactSet, domain: Domain): ExactSet {
  if (b.intervals.some((iv) => iv.len)) return { kind: "exact", intervals: subtractLen(a.intervals, b.intervals, domain), hasNull: a.hasNull && !b.hasNull };
  const s = intersect(a, complementNonNull(b, domain), domain);
  return { kind: "exact", intervals: s.intervals, hasNull: a.hasNull && !b.hasNull };
}

/** 글자 수 범위가 있는 구간 빼기 — 구간마다 아래·위 남는 부분과, 겹치는 부분에서 글자 수가 벗어난 부분을 남긴다. */
function subtractLen(a: Interval[], b: Interval[], domain: Domain): Interval[] {
  let rest = a;
  for (const y of b) {
    const next: Interval[] = [];
    for (const x of rest) {
      if (y.lo) next.push({ ...x, hi: minHi(x.hi, { v: y.lo.v, open: !y.lo.open }) });
      if (y.hi) next.push({ ...x, lo: maxLo(x.lo, { v: y.hi.v, open: !y.hi.open }) });
      if (!y.len) continue;
      const { lo, hi } = intersectInterval(x, y);
      const [min, max] = x.len ?? [0, Infinity];
      if (y.len[0] > 0) next.push({ lo, hi, len: [min, Math.min(max, y.len[0] - 1)] });
      if (y.len[1] < Infinity) next.push({ lo, hi, len: [Math.max(min, y.len[1] + 1), max] });
    }
    rest = normalize(next, domain);
  }
  return rest;
}

export function isEmpty(a: ExactSet): boolean {
  return a.intervals.length === 0 && !a.hasNull;
}

/** a ⊆ b. */
export function isSubset(a: ExactSet, b: ExactSet, domain: Domain): boolean {
  return isEmpty(subtract(a, b, domain));
}

/** 격자 계산용 — 유한한 두 끝을 가진 구간인가. */
export function isBounded(iv: Interval): iv is { lo: { v: Coord; open: boolean }; hi: { v: Coord; open: boolean } } {
  return iv.lo !== null && iv.hi !== null;
}

