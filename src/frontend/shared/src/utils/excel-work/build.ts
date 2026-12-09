/**
 * 지시서 검사와 표 만들기 — 그리드 행을 파일에 쓸 값(코드는 이름, 숫자 열은 숫자)으로 바꾸고,
 * 계산 열을 붙이고, 정렬·필터(숨긴 행)·피벗 집계까지 해 둔다. 파일 글(XML)은 writer.ts 가 쓴다.
 */
import { compareItems, computePivot, distinctItems, type PivotResult, type PivotSpec } from "./pivot";
import { evaluate, FormulaError, formulaRefs, parseFormula, type CellValue, type FormulaNode, type FormulaValue } from "./formula";
import {
  EXCEL_WORK_LIMITS as L,
  EXCEL_WORK_MAX_ROWS,
  type ExcelAggFunc,
  type ExcelFilterOp,
  type ExcelWorkColumn,
  type ExcelWorkOrder,
} from "./types";

export type TableValue = CellValue | FormulaError;

export interface TableColumn {
  key: string;
  header: string;
  hidden?: boolean;
  width: number;
  number: boolean;
  formula?: FormulaNode;
  /** 수식의 {ref} → 열 번호. */
  refs?: Map<string, number>;
}

export type TableFilter =
  | { col: number; kind: "values"; texts: string[]; blank: boolean }
  | { col: number; kind: "op"; op: ExcelFilterOp; value: string | number };

export interface TablePivot {
  sheet: string;
  name: string;
  spec: PivotSpec;
  result: PivotResult;
}

export interface Table {
  sheetName: string;
  cols: TableColumn[];
  rows: TableValue[][];
  hidden: boolean[];
  filters: TableFilter[];
  totalRow: boolean;
  /** 합계를 낼 열(숫자 열). */
  totalCols: Set<number>;
  sorted: boolean;
  pivots: TablePivot[];
}

export class OrderError extends Error {}
const fail = (msg: string): never => {
  throw new OrderError(msg);
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const FUNCS: readonly ExcelAggFunc[] = ["sum", "count", "average", "max", "min"];
const FUNC_NAME: Record<ExcelAggFunc, string> = { sum: "합계", count: "개수", average: "평균", max: "최대", min: "최소" };
const OPS: readonly ExcelFilterOp[] = ["=", "<>", ">", ">=", "<", "<="];

/** 엑셀 시트 이름 — 못 쓰는 글자는 _, 31자까지, 겹치면 (2)… */
export function sheetNameOf(want: string, used: Set<string>): string {
  let base = want.replace(/[[\]:*?/\\]/g, "_").replace(/^'+|'+$/g, "").trim().slice(0, 31) || "Sheet";
  if (base.toLowerCase() === "history") base = "History_";
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) {
    const tail = ` (${n})`;
    name = base.slice(0, 31 - tail.length) + tail;
  }
  used.add(name.toLowerCase());
  return name;
}

/** 칸에 쓸 값 — 코드는 이름, 숫자 열의 숫자 모양 글은 숫자, 날짜는 글. */
function cellOf(v: unknown, col: ExcelWorkColumn, numeric: boolean): CellValue {
  if (v === null || v === undefined) return null;
  if (col.labels && (typeof v === "string" || typeof v === "number") && Object.prototype.hasOwnProperty.call(col.labels, String(v))) {
    return col.labels[String(v)];
  }
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "string") {
    if (numeric && v.trim() !== "") {
      const n = Number(v.replace(/,/g, "").trim());
      if (Number.isFinite(n)) return n;
    }
    return v;
  }
  return String(v);
}

const textOf = (v: TableValue): string => (v === null ? "" : v instanceof FormulaError ? v.code : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v));

function matches(v: TableValue, f: TableFilter): boolean {
  if (f.kind === "values") {
    if (v === null || v === "") return f.blank;
    const t = textOf(v).trim().toLowerCase();
    return f.texts.some((x) => x === t || (typeof v === "number" && x !== "" && Number(x) === v));
  }
  const target = f.value;
  if (typeof v === "number" && target !== "" && Number.isFinite(Number(target))) {
    const d = v - Number(target);
    return f.op === "=" ? d === 0 : f.op === "<>" ? d !== 0 : f.op === ">" ? d > 0 : f.op === ">=" ? d >= 0 : f.op === "<" ? d < 0 : d <= 0;
  }
  const a = textOf(v).toLowerCase();
  const b = String(target).toLowerCase();
  const c = a < b ? -1 : a > b ? 1 : 0;
  return f.op === "=" ? c === 0 : f.op === "<>" ? c !== 0 : f.op === ">" ? c > 0 : f.op === ">=" ? c >= 0 : f.op === "<" ? c < 0 : c <= 0;
}

function arrayOf(v: unknown, name: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) fail(`${name} 는 배열로 적으세요.`);
  const list = v as unknown[];
  if (list.length > max) fail(`${name} 는 ${max}개까지입니다.`);
  return list;
}

/** 지시서를 검사하고 표를 만든다. 틀리면 OrderError(무엇이 틀렸는지). */
export function buildTable(rawOrder: unknown, columns: readonly ExcelWorkColumn[], rawRows: readonly Record<string, unknown>[], defaultSheet: string): Table {
  if (!isRecord(rawOrder)) fail("엑셀 작업 지시서는 {formulas, filters, sort, totalRow, pivots} 모양의 객체로 적으세요.");
  const order = rawOrder as ExcelWorkOrder & Record<string, unknown>;
  const allowed = ["sheetName", "formulas", "filters", "sort", "totalRow", "pivots"];
  const unknown = Object.keys(order).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) fail(`모르는 항목입니다: ${unknown.join(", ")}. 쓸 수 있는 항목: ${allowed.join(", ")}.`);
  if (rawRows.length === 0) fail("내보낼 행이 없습니다. 먼저 조회하세요.");
  if (rawRows.length > EXCEL_WORK_MAX_ROWS) fail(`행이 ${rawRows.length.toLocaleString()}건이라 엑셀 작업은 ${EXCEL_WORK_MAX_ROWS.toLocaleString()}건까지만 됩니다. 조건을 좁혀 다시 조회하세요.`);

  const used = new Set<string>();
  const sheetName = sheetNameOf(typeof order.sheetName === "string" && order.sheetName.trim() ? order.sheetName : defaultSheet, used);

  // 숫자 열 — 선언했거나, 빈칸이 아닌 값이 모두 JS 숫자인 열(숫자 모양 글 「0012」 는 글로 본다).
  const numeric = columns.map((c) => {
    if (c.number) return true;
    let seen = false;
    for (const r of rawRows) {
      const v = r[c.key];
      if (v === null || v === undefined || v === "") continue;
      if (typeof v !== "number") return false;
      seen = true;
    }
    return seen && !c.labels;
  });
  const cols: TableColumn[] = columns.map((c, i) => ({ key: c.key, header: c.header, hidden: c.hidden, width: c.width ?? 12, number: numeric[i] }));
  const rows: TableValue[][] = rawRows.map((r) => columns.map((c, i) => cellOf(r[c.key], c, numeric[i])));

  const headers = new Set(cols.map((c) => c.header));
  const find = (name: unknown, what: string): number => {
    if (typeof name !== "string" || !name.trim()) fail(`${what}: 열 key 를 글로 적으세요.`);
    const n = (name as string).trim();
    let i = cols.findIndex((c) => c.key === n);
    if (i < 0) i = cols.findIndex((c) => c.header === n);
    if (i < 0) i = cols.findIndex((c) => c.key.toLowerCase() === n.toLowerCase());
    if (i < 0) fail(`${what}: 없는 열입니다: ${n}. 쓸 수 있는 열: ${cols.slice(0, 40).map((c) => c.key).join(", ")}.`);
    return i;
  };

  // 계산 열
  const formulas = arrayOf(order.formulas, "formulas", L.formulas);
  for (const raw of formulas) {
    if (!isRecord(raw)) fail("formulas 의 항목은 {key, label, expr} 로 적으세요.");
    const f = raw as Record<string, unknown>;
    const key = typeof f.key === "string" ? f.key.trim() : "";
    const label = typeof f.label === "string" ? f.label.trim().slice(0, 50) : "";
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) fail(`계산 열 key 는 영문·숫자·_ 로 적으세요: ${String(f.key)}.`);
    if (cols.some((c) => c.key.toLowerCase() === key.toLowerCase())) fail(`이미 있는 열 key 입니다: ${key}.`);
    if (!label) fail(`계산 열 ${key} 의 label(엑셀 머리글)을 적으세요.`);
    if (typeof f.expr !== "string") fail(`계산 열 ${key} 의 expr(수식)를 적으세요.`);
    let node: FormulaNode;
    try {
      node = parseFormula(f.expr as string);
    } catch (e) {
      return fail(`계산 열 ${key} 수식이 틀렸습니다: ${(e as Error).message}`);
    }
    const refIdx = new Map<string, number>();
    for (const ref of formulaRefs(node)) refIdx.set(ref, find(ref, `계산 열 ${key}`));
    let header = label;
    for (let n = 2; headers.has(header); n += 1) header = `${label}(${n})`;
    headers.add(header);
    const at = cols.length;
    const values: FormulaValue[] = rows.map((r) => evaluate(node, (k) => {
      const v = r[refIdx.get(k)!];
      return v instanceof FormulaError ? null : v;
    }));
    // 참조 칸이 오류값이면 그 칸도 오류(엑셀과 같다).
    rows.forEach((r, ri) => {
      const errRef = [...refIdx.values()].map((i) => r[i]).find((v) => v instanceof FormulaError);
      r[at] = errRef ?? values[ri];
    });
    const nonEmpty = rows.map((r) => r[at]).filter((v) => v !== null && v !== "");
    cols.push({ key, header, width: Math.min(50, Math.max(8, [...label].length * 2 + 2)), number: nonEmpty.length > 0 && nonEmpty.every((v) => typeof v === "number"), formula: node, refs: refIdx });
  }

  // 정렬
  const sorts = arrayOf(order.sort, "sort", L.sort).map((raw) => {
    if (!isRecord(raw)) fail("sort 의 항목은 {column, order} 로 적으세요.");
    const s = raw as Record<string, unknown>;
    const dir = s.order === undefined ? "asc" : s.order;
    if (dir !== "asc" && dir !== "desc") fail('sort 의 order 는 "asc" 또는 "desc" 입니다.');
    return { col: find(s.column, "sort"), desc: dir === "desc" };
  });
  if (sorts.length > 0) {
    const cmp = (a: TableValue, b: TableValue) => compareItems(a instanceof FormulaError ? null : a, b instanceof FormulaError ? null : b);
    rows.sort((a, b) => {
      for (const s of sorts) {
        const blankA = a[s.col] === null || a[s.col] === "";
        const blankB = b[s.col] === null || b[s.col] === "";
        if (blankA !== blankB) return blankA ? 1 : -1; // 빈칸은 늘 끝
        const c = cmp(a[s.col], b[s.col]);
        if (c !== 0) return s.desc ? -c : c;
      }
      return 0;
    });
  }

  // 필터
  const filterCols = new Set<number>();
  const filters: TableFilter[] = arrayOf(order.filters, "filters", L.filters).map((raw) => {
    if (!isRecord(raw)) fail("filters 의 항목은 {column, values} 또는 {column, op, value} 로 적으세요.");
    const f = raw as Record<string, unknown>;
    const col = find(f.column, "filters");
    if (filterCols.has(col)) fail(`한 열에는 필터를 하나만 겁니다: ${cols[col].key}.`);
    filterCols.add(col);
    if (f.values !== undefined) {
      if (!Array.isArray(f.values) || f.values.length === 0 || f.values.length > 200) fail("filters 의 values 는 값 1~200개 배열입니다.");
      const labels = columns[col]?.labels;
      const texts = new Set<string>();
      let blank = false;
      for (const x of f.values as unknown[]) {
        if (typeof x !== "string" && typeof x !== "number") fail("filters 의 values 는 글이나 숫자입니다.");
        const s = String(x).trim();
        if (s === "") blank = true;
        else {
          texts.add(s.toLowerCase());
          // 코드로 적어도 이름 칸에 맞게.
          if (labels && Object.prototype.hasOwnProperty.call(labels, s)) texts.add(labels[s].trim().toLowerCase());
        }
      }
      return { col, kind: "values", texts: [...texts], blank };
    }
    if (!OPS.includes(f.op as ExcelFilterOp)) fail(`filters 의 op 는 ${OPS.join(" ")} 중 하나입니다.`);
    if (typeof f.value !== "string" && typeof f.value !== "number") fail("filters 의 value 는 글이나 숫자입니다.");
    const labels = columns[col]?.labels;
    const value = typeof f.value === "string" && labels && Object.prototype.hasOwnProperty.call(labels, f.value) ? labels[f.value] : (f.value as string | number);
    return { col, kind: "op", op: f.op as ExcelFilterOp, value };
  });
  const hidden = rows.map((r) => !filters.every((f) => matches(r[f.col], f)));

  const totalCols = new Set<number>();
  if (Array.isArray(order.totalRow)) {
    if (order.totalRow.length === 0) fail("totalRow 에 합계를 낼 열을 적으세요(모든 숫자 열이면 true).");
    for (const c of order.totalRow) {
      const i = find(c, "totalRow");
      if (!cols[i].number) fail(`totalRow: ${cols[i].key} 는 숫자 열이 아니라 합계를 낼 수 없습니다.`);
      totalCols.add(i);
    }
  } else if (order.totalRow === true) {
    cols.forEach((c, i) => c.number && totalCols.add(i));
  } else if (order.totalRow !== undefined && order.totalRow !== false) {
    fail("totalRow 는 true, false, 또는 합계를 낼 열 배열입니다.");
  }

  // 피벗
  const pivotNames = new Set<string>();
  const pivots: TablePivot[] = arrayOf(order.pivots, "pivots", L.pivots).map((raw, pi) => {
    if (!isRecord(raw)) fail("pivots 의 항목은 {rows, columns, values} 로 적으세요.");
    const p = raw as Record<string, unknown>;
    const what = `피벗 ${pi + 1}`;
    const rowF = arrayOf(p.rows, `${what} rows`, L.pivotAxisFields).map((c) => find(c, `${what} rows`));
    const colF = arrayOf(p.columns, `${what} columns`, L.pivotAxisFields).map((c) => find(c, `${what} columns`));
    if (rowF.length === 0) fail(`${what}: rows 에 열을 하나 이상 적으세요.`);
    const axis = [...rowF, ...colF];
    if (axis.length > L.pivotAxisFields) fail(`${what}: rows 와 columns 는 합쳐 ${L.pivotAxisFields}개까지입니다.`);
    if (new Set(axis).size !== axis.length) fail(`${what}: 같은 열을 rows·columns 에 두 번 쓸 수 없습니다.`);
    const valsRaw = arrayOf(p.values, `${what} values`, L.pivotValues);
    if (valsRaw.length === 0) fail(`${what}: values 에 집계할 열을 하나 이상 적으세요.`);
    const names = new Set<string>([...cols.map((c) => c.header.toLowerCase())]);
    const values = valsRaw.map((vr) => {
      const v = isRecord(vr) ? vr : typeof vr === "string" ? { column: vr } : fail(`${what}: values 의 항목은 {column, func} 로 적으세요.`);
      const field = find((v as Record<string, unknown>).column, `${what} values`);
      const func = ((v as Record<string, unknown>).func ?? "sum") as ExcelAggFunc;
      if (!FUNCS.includes(func)) fail(`${what}: func 는 ${FUNCS.join(", ")} 중 하나입니다.`);
      if (func !== "count" && !cols[field].number) fail(`${what}: ${cols[field].key} 는 숫자 열이 아니라 ${func} 를 할 수 없습니다. count 를 쓰세요.`);
      const want = typeof (v as Record<string, unknown>).label === "string" && ((v as Record<string, unknown>).label as string).trim() ? ((v as Record<string, unknown>).label as string).trim().slice(0, 50) : `${cols[field].header} ${FUNC_NAME[func]}`;
      // 값 이름은 원본 열 이름과도, 서로도 겹치면 안 된다(엑셀이 받지 않는다).
      let name = want;
      for (let n = 2; names.has(name.toLowerCase()); n += 1) name = `${want}(${n})`;
      names.add(name.toLowerCase());
      return { field, func, name };
    });
    const items = new Map<number, CellValue[]>();
    const plain = rows.map((r) => r.map((v) => (v instanceof FormulaError ? null : v)));
    for (const f of axis) {
      const list = distinctItems(plain, f, L.pivotItems);
      if (!list) fail(`${what}: ${cols[f].key} 의 서로 다른 값이 ${L.pivotItems.toLocaleString()}개를 넘어 피벗 축으로 쓸 수 없습니다.`);
      items.set(f, list as CellValue[]);
    }
    const spec: PivotSpec = { rows: rowF, columns: colF, values };
    const sheetWant = typeof p.sheet === "string" && p.sheet.trim() ? p.sheet : `피벗${pi + 1}`;
    const sheet = sheetNameOf(sheetWant, used);
    let name = `피벗${pi + 1}`;
    while (pivotNames.has(name)) name += "_";
    pivotNames.add(name);
    return { sheet, name, spec, result: computePivot(plain, spec, items) };
  });

  return { sheetName, cols, rows, hidden, filters, totalRow: totalCols.size > 0, totalCols, sorted: sorts.length > 0, pivots };
}
