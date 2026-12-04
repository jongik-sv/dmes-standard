/**
 * 글자 → 칸 값 — ag-grid `setDataValue` 는 valueParser 를 부르지 않으므로, 칸에 글자를 쓰는 곳(범위 붙여넣기·화면 조작)이
 * 편집기와 같은 값 경로를 먼저 거치게 한다.
 */
import type { Column, GridApi, IRowNode } from "ag-grid-community";
import { SelectCellEditor } from "./cell-editors";
import { pasteCellText, resolveChoice } from "./grid-range-clipboard";

/** 고르기 목록 편집기(SelectCellEditor·agSelectCellEditor) 칸의 목록 — 편집을 열 때와 같은 cellEditorParams 로 그 행의 목록을 얻는다. 그 밖의 칸은 null. */
export function selectOptionsOf(api: GridApi, node: IRowNode, column: Column): { value: string; label?: string }[] | null {
  const colDef = column.getColDef();
  const editor = colDef.cellEditor;
  if (editor !== SelectCellEditor && editor !== "agSelectCellEditor") return null;
  const raw = colDef.cellEditorParams;
  const params = (typeof raw === "function" ? raw({ data: node.data, node, colDef, column, api, context: api.getGridOption("context") }) : raw) as
    | { options?: { value: string; label?: string }[]; values?: unknown[] }
    | undefined;
  if (params?.options) return params.options;
  if (params?.values) return params.values.map((v) => ({ value: String(v), label: colDef.refData?.[String(v)] }));
  return null;
}

/**
 * 칸에 쓸 글자를 값으로 읽는다(text=null 이면 지우기). 넣을 수 없는 값(목록 밖 값, 숫자 칸의 글자)이면 ok=false.
 * 열의 valueParser(데이터형 파서 포함)로 읽는다. 지우기는 ag-grid Delete 처럼 빈 글자를 읽은 값(없으면 null).
 */
export function readCellText(api: GridApi, node: IRowNode, column: Column, text: string | null): { ok: true; value: unknown } | { ok: false } {
  const colDef = column.getColDef();
  const oldValue = api.getCellValue({ rowNode: node, colKey: column });
  const parser = colDef.valueParser;
  const parse = (newValue: unknown) =>
    typeof parser === "function"
      ? parser({ node, data: node.data, oldValue, newValue, colDef, column, api, context: api.getGridOption("context") } as Parameters<typeof parser>[0])
      : newValue;
  let source = text == null ? null : pasteCellText(text, colDef.refData);
  if (source != null) {
    // 고르기 목록 칸은 목록 값(또는 라벨)만 받는다 — 편집기로 넣을 수 없는 값을 넣지 않는다.
    const options = selectOptionsOf(api, node, column);
    if (options) {
      const picked = resolveChoice(source, options);
      if (picked === undefined) return { ok: false };
      source = picked;
    }
  }
  const value: unknown = source == null ? (typeof parser === "function" ? (parse("") ?? null) : null) : parse(source);
  if (typeof value === "number" && Number.isNaN(value)) return { ok: false };
  return { ok: true, value };
}
