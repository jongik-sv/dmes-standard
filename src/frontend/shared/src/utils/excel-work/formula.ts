/**
 * 계산 열 수식 — `{열key}`·숫자·"글"·연산자·허용 함수만 받는다. 셀 주소·시트 참조·외부 호출은 받지 않는다.
 * 같은 행 칸 주소로 바꾼 엑셀 수식(`toExcel`)과, 파일에 함께 넣을 계산값(`evaluate`)을 만든다.
 * 계산값을 넣는 까닭: 다시 계산하지 않는 미리보기·뷰어에서도 값이 보이게(엑셀은 열 때 다시 계산한다).
 */

/** 허용 함수 — 여기 있는 것만 계산할 줄 안다. 밖으로 데이터를 보내는 함수(WEBSERVICE·HYPERLINK 등)는 넣지 않는다. */
export const FORMULA_FUNCTIONS = [
  "SUM", "AVERAGE", "MIN", "MAX", "ROUND", "ROUNDUP", "ROUNDDOWN", "INT", "MOD", "ABS",
  "IF", "IFERROR", "AND", "OR", "NOT", "LEN", "LEFT", "RIGHT", "MID", "TRIM", "UPPER", "LOWER", "VALUE",
] as const;
const FUNCTION_SET = new Set<string>(FORMULA_FUNCTIONS);

export type CellValue = number | string | boolean | null;
/** 엑셀 오류값. */
export class FormulaError {
  constructor(readonly code: "#VALUE!" | "#DIV/0!" | "#NUM!" | "#N/A") {}
}
export type FormulaValue = CellValue | FormulaError;

type Token =
  | { t: "num"; v: number; raw: string }
  | { t: "str"; v: string }
  | { t: "ref"; key: string }
  | { t: "fn"; name: string }
  | { t: "op"; v: string }
  | { t: "("; }
  | { t: ")" }
  | { t: "," };

export type FormulaNode =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "ref"; key: string }
  | { k: "call"; name: string; args: FormulaNode[] }
  | { k: "un"; op: "-" | "+"; a: FormulaNode }
  | { k: "pct"; a: FormulaNode }
  | { k: "bin"; op: string; a: FormulaNode; b: FormulaNode };

const OPS2 = ["<=", ">=", "<>"];
const OPS1 = ["+", "-", "*", "/", "^", "&", "=", "<", ">", "%"];

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === "{") {
      const end = src.indexOf("}", i);
      if (end < 0) throw new Error("{ 를 닫는 } 가 없습니다.");
      const key = src.slice(i + 1, end).trim();
      if (!key) throw new Error("{} 안에 열 key 를 적으세요.");
      out.push({ t: "ref", key });
      i = end + 1;
      continue;
    }
    if (ch === '"') {
      let s = "";
      let j = i + 1;
      for (;;) {
        if (j >= src.length) throw new Error('" 로 연 글을 닫지 않았습니다.');
        if (src[j] === '"') {
          if (src[j + 1] === '"') {
            s += '"';
            j += 2;
            continue;
          }
          break;
        }
        s += src[j];
        j += 1;
      }
      out.push({ t: "str", v: s });
      i = j + 1;
      continue;
    }
    const num = /^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      out.push({ t: "num", v: Number(num[0]), raw: num[0] });
      i += num[0].length;
      continue;
    }
    const word = /^[A-Za-z][A-Za-z0-9_.]*/.exec(src.slice(i));
    if (word) {
      const name = word[0].toUpperCase();
      let j = i + word[0].length;
      while (src[j] === " ") j += 1;
      if (name === "TRUE" || name === "FALSE") {
        out.push({ t: "fn", name });
        i += word[0].length;
        continue;
      }
      if (src[j] !== "(") throw new Error(`셀 주소·이름은 쓸 수 없습니다: ${word[0]}. 열은 {key} 로 적으세요.`);
      if (!FUNCTION_SET.has(name)) throw new Error(`쓸 수 없는 함수입니다: ${name}. 쓸 수 있는 함수: ${FORMULA_FUNCTIONS.join(", ")}.`);
      out.push({ t: "fn", name });
      i += word[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (OPS2.includes(two)) {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if (OPS1.includes(ch)) {
      out.push({ t: "op", v: ch });
      i += 1;
      continue;
    }
    if (ch === "(") {
      out.push({ t: "(" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      out.push({ t: ")" });
      i += 1;
      continue;
    }
    if (ch === ",") {
      out.push({ t: "," });
      i += 1;
      continue;
    }
    throw new Error(`수식에 쓸 수 없는 글자입니다: ${ch}`);
  }
  return out;
}

/** 엑셀 우선순위(낮은 것부터): 비교, &, 더하기·빼기, 곱하기·나누기, ^, 단항 -, %. */
export function parseFormula(expr: string): FormulaNode {
  const src = expr.trim().replace(/^=/, "");
  if (!src) throw new Error("수식이 비었습니다.");
  const tokens = tokenize(src);
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (...ops: string[]) => {
    const t = peek();
    return t?.t === "op" && ops.includes(t.v);
  };
  const take = () => tokens[p++];

  const binary = (next: () => FormulaNode, ops: string[]) => (): FormulaNode => {
    let a = next();
    while (isOp(...ops)) {
      const op = (take() as { v: string }).v;
      a = { k: "bin", op, a, b: next() };
    }
    return a;
  };
  const primary = (): FormulaNode => {
    const t = take();
    if (!t) throw new Error("수식이 중간에 끝났습니다.");
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.t === "ref") return { k: "ref", key: t.key };
    if (t.t === "(") {
      const e = compare();
      if (take()?.t !== ")") throw new Error("괄호를 닫지 않았습니다.");
      return e;
    }
    if (t.t === "fn") {
      if (t.name === "TRUE" || t.name === "FALSE") return { k: "call", name: t.name, args: [] };
      if (take()?.t !== "(") throw new Error(`${t.name} 뒤에 ( 가 없습니다.`);
      const args: FormulaNode[] = [];
      if (peek()?.t !== ")") {
        args.push(compare());
        while (peek()?.t === ",") {
          take();
          args.push(compare());
        }
      }
      if (take()?.t !== ")") throw new Error(`${t.name}( 를 닫지 않았습니다.`);
      return { k: "call", name: t.name, args };
    }
    throw new Error("수식의 모양이 맞지 않습니다.");
  };
  const postfix = (): FormulaNode => {
    let a = primary();
    while (isOp("%")) {
      take();
      a = { k: "pct", a };
    }
    return a;
  };
  const unary = (): FormulaNode => {
    if (isOp("-", "+")) {
      const op = (take() as { v: string }).v as "-" | "+";
      return { k: "un", op, a: unary() };
    }
    return postfix();
  };
  const power = binary(unary, ["^"]);
  const product = binary(power, ["*", "/"]);
  const sum = binary(product, ["+", "-"]);
  const concat = binary(sum, ["&"]);
  const compare = binary(concat, ["=", "<>", "<", ">", "<=", ">="]);
  const root = compare();
  if (p < tokens.length) throw new Error("수식 뒤에 남는 글이 있습니다.");
  return root;
}

/** 수식이 부르는 열 key. */
export function formulaRefs(node: FormulaNode, out: Set<string> = new Set()): Set<string> {
  if (node.k === "ref") out.add(node.key);
  else if (node.k === "call") node.args.forEach((a) => formulaRefs(a, out));
  else if (node.k === "un" || node.k === "pct") formulaRefs(node.a, out);
  else if (node.k === "bin") {
    formulaRefs(node.a, out);
    formulaRefs(node.b, out);
  }
  return out;
}

const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** 엑셀 수식 글(앞 `=` 없음). `{key}` 는 `addr(key)` 로 바꾼다. */
export function toExcel(node: FormulaNode, addr: (key: string) => string): string {
  switch (node.k) {
    case "num":
      return String(node.v);
    case "str":
      return quote(node.v);
    case "ref":
      return addr(node.key);
    case "call":
      return node.name === "TRUE" || node.name === "FALSE" ? node.name : `${node.name}(${node.args.map((a) => toExcel(a, addr)).join(",")})`;
    case "un":
      return `${node.op}${toExcel(node.a, addr)}`;
    case "pct":
      return `${toExcel(node.a, addr)}%`;
    case "bin":
      return `(${toExcel(node.a, addr)}${node.op}${toExcel(node.b, addr)})`;
  }
}

const isErr = (v: FormulaValue): v is FormulaError => v instanceof FormulaError;

/** 숫자로. 빈칸 = 0, 숫자 모양 글 = 숫자, 참/거짓 = 1/0, 그 밖 글 = #VALUE!. */
function toNum(v: FormulaValue): number | FormulaError {
  if (isErr(v)) return v;
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v.replace(/,/g, "").trim());
  return v.trim() !== "" && Number.isFinite(n) ? n : new FormulaError("#VALUE!");
}
function toText(v: FormulaValue): string | FormulaError {
  if (isErr(v)) return v;
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v);
}
function toBool(v: FormulaValue): boolean | FormulaError {
  if (isErr(v)) return v;
  if (typeof v === "boolean") return v;
  if (v === null || v === "") return false;
  if (typeof v === "number") return v !== 0;
  const u = v.toUpperCase();
  if (u === "TRUE") return true;
  if (u === "FALSE") return false;
  return new FormulaError("#VALUE!");
}
/** 반올림은 0 에서 먼 쪽으로(엑셀). */
function roundTo(x: number, digits: number, mode: "round" | "up" | "down"): number {
  const f = 10 ** Math.trunc(digits);
  const s = Math.abs(x) * f;
  const r = mode === "round" ? Math.round(s + 1e-9) : mode === "up" ? Math.ceil(s - 1e-9) : Math.floor(s + 1e-9);
  return (Math.sign(x) * r) / f;
}
/** 비교 — 숫자 < 글 < 참/거짓(엑셀 순서), 글은 대소문자 무시. */
function compareValues(a: CellValue, b: CellValue): number {
  const rank = (v: CellValue) => (typeof v === "number" || v === null ? 0 : typeof v === "string" ? 1 : 2);
  const na = a === null ? (typeof b === "string" ? "" : 0) : a;
  const nb = b === null ? (typeof a === "string" ? "" : 0) : b;
  const ra = rank(na);
  const rb = rank(nb);
  if (ra !== rb) return ra - rb;
  if (typeof na === "number" && typeof nb === "number") return na - nb;
  if (typeof na === "string" && typeof nb === "string") return na.toLowerCase() < nb.toLowerCase() ? -1 : na.toLowerCase() > nb.toLowerCase() ? 1 : 0;
  return Number(na) - Number(nb);
}

function numbersOf(args: FormulaValue[]): number[] | FormulaError {
  const out: number[] = [];
  for (const v of args) {
    if (isErr(v)) return v;
    if (typeof v === "number") out.push(v);
    else if (typeof v === "boolean") out.push(v ? 1 : 0);
    else if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) out.push(Number(v));
  }
  return out;
}

/** 한 행에서 계산한다. `get(key)` 는 그 행 칸의 값(파일에 쓰는 값과 같아야 한다). */
export function evaluate(node: FormulaNode, get: (key: string) => CellValue): FormulaValue {
  const ev = (n: FormulaNode): FormulaValue => evaluate(n, get);
  switch (node.k) {
    case "num":
      return node.v;
    case "str":
      return node.v;
    case "ref":
      return get(node.key);
    case "un": {
      const a = toNum(ev(node.a));
      return isErr(a) ? a : node.op === "-" ? -a : a;
    }
    case "pct": {
      const a = toNum(ev(node.a));
      return isErr(a) ? a : a / 100;
    }
    case "bin": {
      const av = ev(node.a);
      const bv = ev(node.b);
      if (isErr(av)) return av;
      if (isErr(bv)) return bv;
      if (node.op === "&") {
        return `${toText(av) as string}${toText(bv) as string}`;
      }
      if (["=", "<>", "<", ">", "<=", ">="].includes(node.op)) {
        const c = compareValues(av, bv);
        return node.op === "=" ? c === 0 : node.op === "<>" ? c !== 0 : node.op === "<" ? c < 0 : node.op === ">" ? c > 0 : node.op === "<=" ? c <= 0 : c >= 0;
      }
      const a = toNum(av);
      const b = toNum(bv);
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      switch (node.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          return b === 0 ? new FormulaError("#DIV/0!") : a / b;
        case "^": {
          const r = a ** b;
          return Number.isFinite(r) ? r : new FormulaError("#NUM!");
        }
      }
      return new FormulaError("#VALUE!");
    }
    case "call":
      return callFunction(node.name, node.args, ev);
  }
}

function callFunction(name: string, nodes: FormulaNode[], ev: (n: FormulaNode) => FormulaValue): FormulaValue {
  if (name === "TRUE") return true;
  if (name === "FALSE") return false;
  // IF·IFERROR 는 고른 쪽만 계산한다.
  if (name === "IF") {
    if (nodes.length < 2 || nodes.length > 3) return new FormulaError("#VALUE!");
    const c = toBool(ev(nodes[0]));
    if (isErr(c)) return c;
    return c ? ev(nodes[1]) : nodes.length === 3 ? ev(nodes[2]) : false;
  }
  if (name === "IFERROR") {
    if (nodes.length !== 2) return new FormulaError("#VALUE!");
    const v = ev(nodes[0]);
    return isErr(v) ? ev(nodes[1]) : v;
  }
  const args = nodes.map(ev);
  const err = args.find(isErr);
  const num = (i: number, dflt?: number): number | FormulaError => (args[i] === undefined && dflt !== undefined ? dflt : toNum(args[i] ?? null));
  const text = (i: number): string | FormulaError => toText(args[i] ?? null);
  switch (name) {
    case "SUM":
    case "AVERAGE":
    case "MIN":
    case "MAX": {
      const ns = numbersOf(args);
      if (ns instanceof FormulaError) return ns;
      if (name === "SUM") return ns.reduce((s, x) => s + x, 0);
      if (ns.length === 0) return name === "AVERAGE" ? new FormulaError("#DIV/0!") : 0;
      if (name === "AVERAGE") return ns.reduce((s, x) => s + x, 0) / ns.length;
      return name === "MIN" ? Math.min(...ns) : Math.max(...ns);
    }
    case "ROUND":
    case "ROUNDUP":
    case "ROUNDDOWN": {
      if (err) return err;
      const x = num(0);
      const d = num(1, 0);
      if (isErr(x)) return x;
      if (isErr(d)) return d;
      return roundTo(x, d, name === "ROUND" ? "round" : name === "ROUNDUP" ? "up" : "down");
    }
    case "INT": {
      const x = num(0);
      return isErr(x) ? x : Math.floor(x);
    }
    case "ABS": {
      const x = num(0);
      return isErr(x) ? x : Math.abs(x);
    }
    case "MOD": {
      const a = num(0);
      const b = num(1);
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      if (b === 0) return new FormulaError("#DIV/0!");
      return a - b * Math.floor(a / b);
    }
    case "AND":
    case "OR": {
      if (args.length === 0) return new FormulaError("#VALUE!");
      const bs = args.map(toBool);
      const e = bs.find(isErr);
      if (e) return e;
      return name === "AND" ? bs.every(Boolean) : bs.some(Boolean);
    }
    case "NOT": {
      const b = toBool(args[0] ?? null);
      return isErr(b) ? b : !b;
    }
    case "LEN": {
      const s = text(0);
      return isErr(s) ? s : [...s].length;
    }
    case "LEFT":
    case "RIGHT": {
      const s = text(0);
      const n = num(1, 1);
      if (isErr(s)) return s;
      if (isErr(n)) return n;
      if (n < 0) return new FormulaError("#VALUE!");
      const chars = [...s];
      return name === "LEFT" ? chars.slice(0, Math.floor(n)).join("") : chars.slice(Math.max(0, chars.length - Math.floor(n))).join("");
    }
    case "MID": {
      const s = text(0);
      const st = num(1);
      const n = num(2);
      if (isErr(s)) return s;
      if (isErr(st)) return st;
      if (isErr(n)) return n;
      if (st < 1 || n < 0) return new FormulaError("#VALUE!");
      return [...s].slice(Math.floor(st) - 1, Math.floor(st) - 1 + Math.floor(n)).join("");
    }
    case "TRIM": {
      const s = text(0);
      return isErr(s) ? s : s.trim().replace(/ {2,}/g, " ");
    }
    case "UPPER":
    case "LOWER": {
      const s = text(0);
      return isErr(s) ? s : name === "UPPER" ? s.toUpperCase() : s.toLowerCase();
    }
    case "VALUE": {
      const v = args[0] ?? null;
      if (typeof v === "number") return v;
      return toNum(typeof v === "string" && v.trim() === "" ? "x" : v);
    }
  }
  return new FormulaError("#VALUE!");
}
