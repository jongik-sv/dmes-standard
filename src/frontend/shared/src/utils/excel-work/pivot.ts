/**
 * 피벗 집계 — 파일에 미리 써 둘 결과와 피벗 정의(pivotCache·pivotTable)에 넣을 항목 목록을 만든다.
 * 엑셀은 열 때(refreshOnLoad) 다시 계산해 덮어쓰고, 다시 계산하지 않는 뷰어(GridCraft 등)는 미리 써 둔 결과를 보인다.
 * 피벗은 엑셀처럼 필터와 무관하게 모든 행을 집계한다.
 */
import type { ExcelAggFunc } from "./types";
import type { CellValue } from "./formula";

export interface PivotSpec {
  rows: number[];
  columns: number[];
  values: { field: number; func: ExcelAggFunc; name: string }[];
}

export interface PivotResult {
  /** 축 필드별 항목(정렬됨) — field index → 값 목록. */
  items: Map<number, CellValue[]>;
  rowTuples: CellValue[][];
  colTuples: CellValue[][];
  /** [행 튜플][열 튜플][값] — 열 필드가 없으면 열 튜플 하나([]). */
  cells: (number | null)[][][];
  /** 행 합계 열 [행 튜플][값] (열 필드가 있을 때만 의미). */
  rowTotals: (number | null)[][];
  /** 총합계 행 [열 튜플][값]. */
  colTotals: (number | null)[][];
  grand: (number | null)[];
}


/** 엑셀 기본 정렬 — 숫자, 글, 참/거짓, 빈칸 순. */
export function compareItems(a: CellValue, b: CellValue): number {
  const rank = (v: CellValue) => (v === null || v === "" ? 3 : typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2);
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") {
    // 엑셀처럼 대소문자 무시, 영문이 한글보다 앞.
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return Number(a) - Number(b);
}

const norm = (v: CellValue): CellValue => (v === "" ? null : v);
const keyOf = (t: CellValue[]) => JSON.stringify(t);

class Acc {
  sum = 0;
  n = 0;
  count = 0;
  min = Infinity;
  max = -Infinity;
  add(v: CellValue) {
    if (v === null || v === "") return;
    this.count += 1;
    if (typeof v === "number" && Number.isFinite(v)) {
      this.sum += v;
      this.n += 1;
      if (v < this.min) this.min = v;
      if (v > this.max) this.max = v;
    }
  }
  result(func: ExcelAggFunc): number | null {
    if (func === "count") return this.count;
    if (this.n === 0) return null;
    if (func === "sum") return this.sum;
    if (func === "average") return this.sum / this.n;
    return func === "min" ? this.min : this.max;
  }
}

/** 축 필드의 서로 다른 값. `limit` 를 넘으면 null. */
export function distinctItems(rows: readonly CellValue[][], field: number, limit: number): CellValue[] | null {
  const seen = new Map<string, CellValue>();
  for (const r of rows) {
    const v = norm(r[field] ?? null);
    const k = keyOf([v]);
    if (!seen.has(k)) {
      seen.set(k, v);
      if (seen.size > limit) return null;
    }
  }
  return [...seen.values()].sort(compareItems);
}

export function computePivot(rows: readonly CellValue[][], spec: PivotSpec, items: Map<number, CellValue[]>): PivotResult {
  const cmpTuple = (fields: number[]) => (a: CellValue[], b: CellValue[]) => {
    for (let i = 0; i < fields.length; i += 1) {
      const c = compareItems(a[i], b[i]);
      if (c !== 0) return c;
    }
    return 0;
  };
  const rowMap = new Map<string, CellValue[]>();
  const colMap = new Map<string, CellValue[]>();
  const accs = new Map<string, Acc[]>();
  const rowAcc = new Map<string, Acc[]>();
  const colAcc = new Map<string, Acc[]>();
  const grandAcc = spec.values.map(() => new Acc());
  const accFor = (m: Map<string, Acc[]>, k: string) => {
    let a = m.get(k);
    if (!a) {
      a = spec.values.map(() => new Acc());
      m.set(k, a);
    }
    return a;
  };
  for (const r of rows) {
    const rt = spec.rows.map((f) => norm(r[f] ?? null));
    const ct = spec.columns.map((f) => norm(r[f] ?? null));
    const rk = keyOf(rt);
    const ck = keyOf(ct);
    rowMap.set(rk, rt);
    colMap.set(ck, ct);
    const cell = accFor(accs, `${rk}|${ck}`);
    const rTot = accFor(rowAcc, rk);
    const cTot = accFor(colAcc, ck);
    spec.values.forEach((v, i) => {
      const x = r[v.field] ?? null;
      cell[i].add(x);
      rTot[i].add(x);
      cTot[i].add(x);
      grandAcc[i].add(x);
    });
  }
  const rowTuples = [...rowMap.values()].sort(cmpTuple(spec.rows));
  const colTuples = [...colMap.values()].sort(cmpTuple(spec.columns));
  const res = (a: Acc[] | undefined) => spec.values.map((v, i) => (a ? a[i].result(v.func) : null));
  return {
    items,
    rowTuples,
    colTuples,
    cells: rowTuples.map((rt) => colTuples.map((ct) => res(accs.get(`${keyOf(rt)}|${keyOf(ct)}`)))),
    rowTotals: rowTuples.map((rt) => res(rowAcc.get(keyOf(rt)))),
    colTotals: colTuples.map((ct) => res(colAcc.get(keyOf(ct)))),
    grand: res(grandAcc),
  };
}

/** 빈 항목의 이름(엑셀 한국어판과 같다). */
export const BLANK_ITEM = "(비어 있음)";
const itemText = (v: CellValue): CellValue => (v === null || v === "" ? BLANK_ITEM : v);

/**
 * 미리 채울 칸 — 표 형식(행 필드마다 열 하나). 열 필드가 있으면 머리줄이 둘(열 항목 / 값 이름), 값이 하나면 하나다.
 * 엑셀이 열면서 자기 배치로 다시 그린다.
 */
export function pivotGrid(p: PivotResult, spec: PivotSpec, headers: readonly string[]): CellValue[][] {
  const nv = spec.values.length;
  const hasCols = spec.columns.length > 0;
  const colLabel = (t: CellValue[]) => t.map((v) => String(itemText(v))).join(" / ");
  const out: CellValue[][] = [];
  const rowHead = spec.rows.map((f) => headers[f]);
  if (!hasCols) {
    out.push([...rowHead, ...spec.values.map((v) => v.name)]);
  } else if (nv === 1) {
    out.push([...rowHead, ...p.colTuples.map(colLabel), "총합계"]);
  } else {
    out.push([...spec.rows.map(() => null), ...p.colTuples.flatMap((t) => [colLabel(t), ...Array<CellValue>(nv - 1).fill(null)]), "총합계", ...Array<CellValue>(nv - 1).fill(null)]);
    out.push([...rowHead, ...p.colTuples.flatMap(() => spec.values.map((v) => v.name)), ...spec.values.map((v) => v.name)]);
  }
  p.rowTuples.forEach((rt, i) => {
    const line: CellValue[] = rt.map(itemText);
    p.colTuples.forEach((_ct, j) => line.push(...p.cells[i][j]));
    if (hasCols) line.push(...p.rowTotals[i]);
    out.push(line);
  });
  const total: CellValue[] = ["총합계", ...Array<CellValue>(Math.max(0, spec.rows.length - 1)).fill(null)];
  p.colTuples.forEach((_ct, j) => total.push(...p.colTotals[j]));
  if (hasCols) total.push(...p.grand);
  out.push(total);
  return out;
}
