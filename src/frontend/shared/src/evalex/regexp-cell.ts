import { FallbackSignal } from "./errors";

/**
 * 조건 셀 `REGEXP`·`NOT_REGEXP` 의 정규식(D-167, 서버 `RegexpCells` 와 짝). 결과는 Oracle `REGEXP_LIKE(변수, 값)` 과 같다 — 값의 일부만
 * 맞아도 참이고 대소문자를 가린다. 서버 저장 검사가 세 쪽이 다르게 읽는 문법을 막으므로 여기서는 남은 차이만 옮긴다:
 * `.`·`$` 는 `\n` 만 줄 끝으로 보고, `\d` 는 모든 문자의 숫자다. JS 가 못 읽으면 서버 미리보기로 폴백한다.
 */
const cache = new Map<string, RegExp>();
const QUANTIFIER = /^\{\d+(,\d*)?\}/;
const SYNTAX = "^$\\.*+?()[]{}|/";

export function compileRegexpCell(p: string): RegExp {
  let r = cache.get(p);
  if (r) return r;
  try {
    r = new RegExp(toJs(p), "u");
  } catch {
    throw new FallbackSignal(`정규식을 화면에서 해석할 수 없다: ${p}`);
  }
  if (cache.size >= 1000) cache.clear();
  cache.set(p, r);
  return r;
}

function toJs(p: string): string {
  let out = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === "\\") {
      const n = p[++i] ?? "";
      if (n === "d") out += "\\p{Nd}";
      else if (n === "D") out += "\\P{Nd}";
      else out += SYNTAX.includes(n) ? `\\${n}` : n;
    } else if (c === "[") {
      const end = p.indexOf("]", i + 1);
      if (end < 0) return p; // 닫히지 않았다 — RegExp 가 거부한다.
      out += p.slice(i, end + 1);
      i = end;
    } else if (c === "{" && QUANTIFIER.test(p.slice(i))) {
      const q = (QUANTIFIER.exec(p.slice(i)) as RegExpExecArray)[0];
      out += q;
      i += q.length - 1;
    } else if (c === ".") out += "[^\\n]";
    else if (c === "$") out += "(?=\\n?$)";
    else if (c === "]" || c === "}") out += `\\${c}`;
    else out += c;
  }
  return out;
}
