/**
 * 엑셀 작업 지시서로 xlsx 를 만든다 — AI 도우미의 `screen.gridMenu(gridId, "excel", 지시서)` 가 쓴다.
 * 지시서 없는 엑셀 출력은 이 모듈을 쓰지 않는다(libExcel.exportToExcel 그대로).
 */
import { buildTable, OrderError } from "./build";
import { workbookEntries } from "./writer";
import { zipFiles } from "./zip";
import type { ExcelWorkColumn, ExcelWorkResult } from "./types";

export * from "./types";
export { FORMULA_FUNCTIONS } from "./formula";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export interface ExcelWorkInput {
  order: unknown;
  columns: readonly ExcelWorkColumn[];
  rows: readonly Record<string, unknown>[];
  fileName: string;
  /** 데이터 시트 기본 이름. */
  sheetName?: string;
}

/** 파일 바이트와 요약. 지시서가 틀리면 `{ok:false, reason}`. */
export async function buildExcelWork(input: ExcelWorkInput): Promise<{ ok: true; bytes: Uint8Array; result: ExcelWorkResult & { ok: true } } | { ok: false; reason: string }> {
  let table;
  try {
    table = buildTable(input.order, input.columns, input.rows, input.sheetName || "Sheet1");
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, reason: e.message };
    throw e;
  }
  const bytes = await zipFiles(workbookEntries(table));
  const shownRows = table.hidden.filter((h) => !h).length;
  return {
    ok: true,
    bytes,
    result: {
      ok: true,
      summary: {
        fileName: input.fileName,
        rows: table.rows.length,
        shownRows,
        formulas: table.cols.filter((c) => c.formula).length,
        filters: table.filters.length,
        sorted: table.sorted,
        totalRow: table.totalRow,
        pivots: table.pivots.map((p) => ({ sheet: p.sheet, rowItems: p.result.rowTuples.length, columnItems: p.result.colTuples.length })),
      },
    },
  };
}

/** 브라우저에서 내려받게 한다. */
export function downloadBytes(bytes: Uint8Array, fileName: string): void {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: XLSX_MIME }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** 만들고 내려받는다. */
export async function exportExcelWork(input: ExcelWorkInput): Promise<ExcelWorkResult> {
  const built = await buildExcelWork(input);
  if (!built.ok) return built;
  downloadBytes(built.bytes, input.fileName);
  return built.result;
}
