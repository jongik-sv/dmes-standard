/**
 * 엑셀 작업 지시서 — AI 도우미가 목록을 엑셀로 내려받을 때 함께 주는 짧은 JSON.
 * 파일은 이 모듈(excel-work)이 만든다: 계산 열(수식)·필터(맞지 않는 행 숨김)·정렬·합계 행·피벗 표.
 * 설계: docs/superpowers/specs/2026-12-09-ai-excel-work-design.md
 */

/** 피벗 값 집계 방식. */
export type ExcelAggFunc = "sum" | "count" | "average" | "max" | "min";

/** 계산 열 — `expr` 의 `{열key}` 가 같은 행의 칸이 된다(예: `{csmQty} * {unitPrice}`). */
export interface ExcelWorkFormula {
  key: string;
  label: string;
  expr: string;
}

export type ExcelFilterOp = "=" | "<>" | ">" | ">=" | "<" | "<=";

/** 필터 — `values` 면 그 값들만 보이고, `op`·`value` 면 비교에 맞는 행만 보인다. 맞지 않는 행은 숨긴 행으로 쓴다. */
export type ExcelWorkFilter =
  | { column: string; values: readonly (string | number)[] }
  | { column: string; op: ExcelFilterOp; value: string | number };

export interface ExcelWorkSort {
  column: string;
  order?: "asc" | "desc";
}

export interface ExcelWorkPivotValue {
  column: string;
  func?: ExcelAggFunc;
  label?: string;
}

export interface ExcelWorkPivot {
  /** 피벗 시트 이름. 없으면 「피벗1」… */
  sheet?: string;
  rows: readonly string[];
  columns?: readonly string[];
  values: readonly ExcelWorkPivotValue[];
}

export interface ExcelWorkOrder {
  sheetName?: string;
  formulas?: readonly ExcelWorkFormula[];
  filters?: readonly ExcelWorkFilter[];
  sort?: readonly ExcelWorkSort[];
  /** 데이터 아래 합계 행(걸러진 행 제외) — true 면 모든 숫자 열, 열 배열이면 그 열만. */
  totalRow?: boolean | readonly string[];
  pivots?: readonly ExcelWorkPivot[];
}

/** 내보낼 열 — 그리드 열에서 얻는다. */
export interface ExcelWorkColumn {
  key: string;
  /** 엑셀 머리글(파일 안에서 겹치지 않는다). */
  header: string;
  hidden?: boolean;
  width?: number;
  /** 그리드가 숫자 열로 선언했다(`type: "number"`). */
  number?: boolean;
  /** 코드 → 화면 이름. 있으면 칸에 이름을 쓴다. */
  labels?: Readonly<Record<string, string>>;
}

export interface ExcelWorkSummary {
  fileName: string;
  /** 데이터 행 수(합계 행 뺌). */
  rows: number;
  /** 필터 뒤 보이는 행 수. */
  shownRows: number;
  formulas: number;
  filters: number;
  sorted: boolean;
  totalRow: boolean;
  pivots: { sheet: string; rowItems: number; columnItems: number }[];
}

export type ExcelWorkResult = { ok: true; summary: ExcelWorkSummary } | { ok: false; reason: string };

/** 지시서가 있을 때 한 번에 만들 수 있는 행 수. 넘으면 조건을 좁혀 다시 조회하라고 알린다. */
export const EXCEL_WORK_MAX_ROWS = 30_000;
export const EXCEL_WORK_LIMITS = {
  formulas: 5,
  filters: 5,
  sort: 3,
  pivots: 3,
  pivotAxisFields: 4,
  pivotValues: 4,
  pivotItems: 1_000,
} as const;
