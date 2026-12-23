/**
 * 입력 칸 색(2026-12-18) — editable 칸에 cell-input 클래스가 저절로 붙는다. 행별 함수면 그 행만, 화면 규칙이 이긴다.
 */
import type { CellClassParams, ColDef } from "ag-grid-community";
import { describe, expect, it } from "vitest";

import { buildColumnDefs, type GridColumn } from "../../src/components/grid/AgDataGrid";
import { GRID_INPUT_CELL_CLASS } from "../../src/components/grid/column-defs";

const BASE = { columnSizing: "fit" as const, filter: false };
const rulesOf = (col: GridColumn) => (buildColumnDefs([col], BASE)[0] as ColDef).cellClassRules as Record<string, (p: CellClassParams) => boolean> | undefined;
const on = (col: GridColumn, data: Record<string, unknown>) => rulesOf(col)?.[GRID_INPUT_CELL_CLASS]?.({ data } as CellClassParams) ?? false;

describe("입력 칸 색 — editable 칸", () => {
  it("editable: true 칸은 모든 행에 붙고, 편집 안 되는 칸에는 없다", () => {
    expect(GRID_INPUT_CELL_CLASS).toBe("cell-input");
    expect(on({ key: "memo", header: "메모", editable: true }, {})).toBe(true);
    expect(rulesOf({ key: "id", header: "ID" })?.[GRID_INPUT_CELL_CLASS]).toBeUndefined();
    expect(rulesOf({ key: "id", header: "ID", editable: false })?.[GRID_INPUT_CELL_CLASS]).toBeUndefined();
  });

  it("행별 함수면 편집되는 행만", () => {
    const col: GridColumn = { key: "code", header: "코드", editable: (row) => row.isNew === true };
    expect(on(col, { isNew: true })).toBe(true);
    expect(on(col, { isNew: false })).toBe(false);
  });

  it("화면이 cellClassRules 에 같은 클래스를 주면 화면 규칙이 이긴다 — 다른 규칙은 그대로", () => {
    const col: GridColumn = { key: "v", header: "값", editable: true, cellClassRules: { [GRID_INPUT_CELL_CLASS]: () => false, "cell-warning": (r) => r.w === 1 } };
    expect(on(col, {})).toBe(false);
    expect(rulesOf(col)?.["cell-warning"]?.({ data: { w: 1 } } as CellClassParams)).toBe(true);
  });
});
