/**
 * `=`·`<>` 패턴(코드 변수가 아닌 STRING 의 EQ·NE 값, D-165) — 06 「EvalEx 생성 규칙」, TSK-03-03 design §6.11 과 같은 토큰화(design §6.5).
 * 서버 생성기(Java)와 이 모듈이 같은 규칙을 따로 구현하고, 정합성 코퍼스가 둘을 묶는다.
 */
export const ANY_SEQ = Symbol("ANY_SEQ");
export const ANY_ONE = Symbol("ANY_ONE");
export type PatternToken = string | typeof ANY_SEQ | typeof ANY_ONE;

/** 접은 뒤 `%` 개수 상한(03-03 `MAX_PATTERN_WILDCARDS`). */
export const MAX_PATTERN_WILDCARDS = 3;

export type PatternShape =
  | { kind: "exact"; lit: string }
  | { kind: "any" }
  | { kind: "prefix"; lit: string }
  | { kind: "suffix"; lit: string }
  | { kind: "infix"; lit: string }
  | { kind: "regex"; tokens: PatternToken[] };

/** 저장 시 검사가 막는 패턴(홀로 선 `\`, 접은 뒤 `%` 가 3 개 초과). */
export class PatternRejected extends Error {}

/**
 * 토큰화: `\%`·`\_`·`\\` 는 글자, 그 밖의 `\x` 와 끝의 `\` 는 거부. 인접 글자는 하나로 합치고 연속 `%` 는 하나로 접는다.
 */
export function tokenize(p: string): PatternToken[] {
  const out: PatternToken[] = [];
  let lit = "";
  const flush = () => {
    if (lit) out.push(lit);
    lit = "";
  };
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "\\") {
      const n = p[i + 1];
      if (n !== "%" && n !== "_" && n !== "\\") throw new PatternRejected(`홀로 선 \\ 는 쓸 수 없다: ${p}`);
      lit += n;
      i++;
    } else if (c === "%") {
      flush();
      if (out[out.length - 1] !== ANY_SEQ) out.push(ANY_SEQ);
    } else if (c === "_") {
      flush();
      out.push(ANY_ONE);
    } else {
      lit += c;
    }
  }
  flush();
  return out;
}

/** 모양 판정. `%`·`_` 가 없으면 `\` 도 글자인 정확 일치다(Oracle `=`). 있으면 `LIKE … ESCAPE '\'` 다. 거부 대상이면 {@link PatternRejected}. */
export function classify(p: string): PatternShape {
  if (!p.includes("%") && !p.includes("_")) return { kind: "exact", lit: p };
  const t = tokenize(p);
  if (t.length === 1 && t[0] === ANY_SEQ) return { kind: "any" };
  if (t.filter((x) => x === ANY_SEQ).length > MAX_PATTERN_WILDCARDS) {
    throw new PatternRejected(`% 가 ${MAX_PATTERN_WILDCARDS} 개를 넘는다: ${p}`);
  }
  const isLit = (x: PatternToken | undefined): x is string => typeof x === "string";
  if (t.every(isLit)) return { kind: "exact", lit: t.length ? (t[0] as string) : "" };
  if (t.length === 2 && isLit(t[0]) && t[1] === ANY_SEQ) return { kind: "prefix", lit: t[0] };
  if (t.length === 2 && t[0] === ANY_SEQ && isLit(t[1])) return { kind: "suffix", lit: t[1] };
  if (t.length === 3 && t[0] === ANY_SEQ && isLit(t[1]) && t[2] === ANY_SEQ) return { kind: "infix", lit: t[1] };
  return { kind: "regex", tokens: t };
}

/** 글자 수형 — `lit` 으로 시작하고 글자 수(코드 포인트)가 `len` 범위인 값. */
export interface LengthShape {
  lit: string;
  len: [number, number];
}

/** 앞 글자(없어도 된다) 뒤가 `_`·`%` 뿐인 패턴을 글자 수 범위로 푼다(`M_____` → M 으로 시작하는 6글자, D-166). 아니면 undefined. */
export function lengthShape(tokens: PatternToken[]): LengthShape | undefined {
  const head = tokens[0];
  const lit = typeof head === "string" ? head : "";
  const rest = lit ? tokens.slice(1) : tokens;
  if (rest.some((x) => typeof x === "string")) return undefined;
  const min = [...lit].length + rest.filter((x) => x === ANY_ONE).length;
  return { lit, len: [min, rest.includes(ANY_SEQ) ? Infinity : min] };
}

/**
 * 접두 구간의 위 끝 — `[A, succ(A))`. 마지막 코드유닛이 대리쌍 범위(0xD800–0xDFFF)이거나 0xD7FF·0xFFFF 면 못 푼다.
 */
export function succ(a: string): string | undefined {
  if (a === "") return undefined;
  const u = a.charCodeAt(a.length - 1);
  if ((u >= 0xd7ff && u <= 0xdfff) || u === 0xffff) return undefined;
  return a.slice(0, -1) + String.fromCharCode(u + 1);
}
