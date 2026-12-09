import { writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";

import { buildExcelWork, type ExcelWorkColumn } from "../../src/utils/excel-work";
import { buildTable } from "../../src/utils/excel-work/build";
import { evaluate, FormulaError, parseFormula, toExcel } from "../../src/utils/excel-work/formula";
import { workbookEntries } from "../../src/utils/excel-work/writer";

const COLS: ExcelWorkColumn[] = [
  { key: "procDt", header: "처리일" },
  { key: "kind", header: "품목구분" },
  { key: "unit", header: "단위", labels: { KG: "킬로그램", M: "미터" } },
  { key: "qty", header: "소모량", number: true },
  { key: "price", header: "단가" },
  { key: "code", header: "코드" },
];
const KINDS = ["PCM도료", "UV필름", "보호필름", "Primer"];
const ROWS = Array.from({ length: 20 }, (_, i) => ({
  procDt: `2026-11-${String((i % 10) + 1).padStart(2, "0")}`,
  kind: KINDS[i % 4],
  unit: i % 4 === 1 || i % 4 === 2 ? "M" : "KG",
  qty: String((i + 1) * 10), // 숫자 열인데 글로 온 값
  price: 100 * ((i % 3) + 1),
  code: `00${i % 3}`,
}));

const run = (order: unknown) => buildTable(order, COLS, ROWS, "소모실적");

async function readBack(order: unknown): Promise<{ wb: XLSX.WorkBook; files: Map<string, string> }> {
  const built = await buildExcelWork({ order, columns: COLS, rows: ROWS, fileName: "t.xlsx", sheetName: "소모실적" });
  if (!built.ok) throw new Error(built.reason);
  if (process.env.EXCEL_WORK_OUT) writeFileSync(process.env.EXCEL_WORK_OUT, built.bytes);
  const wb = XLSX.read(built.bytes, { type: "array", cellFormula: true });
  const files = new Map<string, string>();
  const table = buildTable(order, COLS, ROWS, "소모실적");
  for (const e of workbookEntries(table)) files.set(e.name, new TextDecoder().decode(e.data));
  return { wb, files };
}

describe("formula", () => {
  it("열 key 를 같은 행 주소로 바꾸고 값을 계산한다", () => {
    const node = parseFormula("ROUND({qty} * {price} / 3, 1)");
    expect(toExcel(node, (k) => (k === "qty" ? "D2" : "E2"))).toBe("ROUND(((D2*E2)/3),1)");
    expect(evaluate(node, (k) => (k === "qty" ? 10 : 7))).toBe(23.3);
  });
  it("엑셀 우선순위와 글 잇기·비교", () => {
    expect(evaluate(parseFormula("-2^2"), () => null)).toBe(4);
    expect(evaluate(parseFormula("1+2*3"), () => null)).toBe(7);
    expect(evaluate(parseFormula('{a} & "-" & {b}'), (k) => (k === "a" ? "X" : 3))).toBe("X-3");
    expect(evaluate(parseFormula('IF({a} > 5, "많음", "적음")'), () => 7)).toBe("많음");
    expect(evaluate(parseFormula("ROUND(2.5, 0)"), () => null)).toBe(3);
    expect(evaluate(parseFormula("ROUND(-2.5, 0)"), () => null)).toBe(-3);
    expect(evaluate(parseFormula("MOD(-3, 2)"), () => null)).toBe(1);
  });
  it("0 나누기는 #DIV/0!, IFERROR 로 잡는다", () => {
    const v = evaluate(parseFormula("{a}/{b}"), (k) => (k === "a" ? 1 : 0));
    expect(v).toBeInstanceOf(FormulaError);
    expect(evaluate(parseFormula("IFERROR({a}/{b}, 0)"), (k) => (k === "a" ? 1 : 0))).toBe(0);
  });
  it("셀 주소·허용 안 된 함수·외부 호출을 거부한다", () => {
    expect(() => parseFormula("A1*2")).toThrow(/셀 주소/);
    expect(() => parseFormula('WEBSERVICE("http://x")')).toThrow(/쓸 수 없는 함수/);
    expect(() => parseFormula('HYPERLINK("http://x")')).toThrow(/쓸 수 없는 함수/);
    expect(() => parseFormula("cmd|' /c calc'!A0")).toThrow();
    expect(() => parseFormula("Sheet1!B2")).toThrow();
    expect(() => parseFormula("{a} + $B$2")).toThrow();
  });
});

describe("지시서 검사", () => {
  it("모르는 항목·없는 열·숫자 아닌 열의 합계를 거부한다", () => {
    expect(() => run({ pivot: [] })).toThrow(/모르는 항목/);
    expect(() => run({ sort: [{ column: "nope" }] })).toThrow(/없는 열/);
    expect(() => run({ pivots: [{ rows: ["kind"], values: [{ column: "code", func: "sum" }] }] })).toThrow(/숫자 열이 아니라/);
    expect(() => run({ formulas: [{ key: "qty", label: "x", expr: "1" }] })).toThrow(/이미 있는/);
  });
  it("숫자 모양 글 코드(00x)는 글, 선언된 숫자 열의 글은 숫자, 숫자 값만 있는 열은 숫자", () => {
    const t = run({});
    expect(t.cols.find((c) => c.key === "code")!.number).toBe(false);
    expect(t.cols.find((c) => c.key === "qty")!.number).toBe(true);
    expect(t.cols.find((c) => c.key === "price")!.number).toBe(true);
    expect(t.rows[0][3]).toBe(10);
    expect(t.rows[0][5]).toBe("000");
  });
  it("코드 열은 이름으로 쓰고, 필터는 코드로 적어도 맞춘다", () => {
    const t = run({ filters: [{ column: "unit", values: ["KG"] }] });
    expect(t.rows[0][2]).toBe("킬로그램");
    expect(t.hidden.filter((h) => !h).length).toBe(10);
  });
  it("행이 너무 많으면 거부한다", () => {
    const many = Array.from({ length: 30_001 }, () => ({ qty: 1 }));
    expect(() => buildTable({}, COLS, many, "s")).toThrow(/30,000/);
  });
});

describe("파일", () => {
  it("계산 열·필터(숨긴 행)·정렬·합계 행을 쓴다", async () => {
    const { wb, files } = await readBack({
      formulas: [{ key: "amt", label: "금액", expr: "{qty} * {price}" }],
      filters: [{ column: "qty", op: ">=", value: 100 }],
      sort: [{ column: "qty", order: "desc" }],
      totalRow: true,
    });
    const ws = wb.Sheets["소모실적"];
    expect(ws.G1.v).toBe("금액");
    expect(ws.D2.v).toBe(200); // 내림차순
    expect(ws.G2.f).toBe("(D2*E2)");
    expect(ws.G2.v).toBe(200 * 200);
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('<autoFilter ref="A1:G21"><filterColumn colId="3"><customFilters><customFilter operator="greaterThanOrEqual" val="100"/>');
    expect((sheet.match(/hidden="1"/g) ?? []).length).toBe(9); // 10~90 숨김
    expect(ws.G22).toBeUndefined(); // 필터 범위가 늘지 않게 빈 줄
    expect(ws.G23.f).toBe("SUBTOTAL(109,G2:G21)");
  });
  it("합계 행은 고른 숫자 열만 더한다", async () => {
    const { wb } = await readBack({ totalRow: ["qty"] });
    const ws = wb.Sheets["소모실적"];
    expect(ws.D23.f).toBe("SUBTOTAL(109,D2:D21)");
    expect(ws.E23).toBeUndefined();
    expect(ws.A23.v).toBe("합계");
    expect(() => run({ totalRow: ["kind"] })).toThrow(/숫자 열이 아니라/);
  });

  it("글 값은 = 로 시작해도 수식이 아니다", async () => {
    const rows = [{ kind: '=HYPERLINK("http://x")', qty: 1 }];
    const built = await buildExcelWork({ order: {}, columns: COLS, rows, fileName: "x.xlsx" });
    if (!built.ok) throw new Error(built.reason);
    const ws = XLSX.read(built.bytes, { type: "array", cellFormula: true }).Sheets.Sheet1;
    expect(ws.B2.f).toBeUndefined();
    expect(ws.B2.v).toBe('=HYPERLINK("http://x")');
  });
  it("피벗 정의와 미리 채운 결과를 쓴다", async () => {
    const { wb, files } = await readBack({
      formulas: [{ key: "amt", label: "금액", expr: "{qty} * {price}" }],
      pivots: [{ sheet: "품목별", rows: ["kind"], columns: ["unit"], values: [{ column: "qty" }, { column: "amt", func: "sum" }] }],
    });
    expect(wb.SheetNames).toEqual(["소모실적", "품목별"]);
    const cache = files.get("xl/pivotCache/pivotCacheDefinition1.xml")!;
    expect(cache).toContain('refreshOnLoad="1"');
    expect(cache).toContain('<cacheField name="품목구분" numFmtId="0"><sharedItems count="4"><s v="PCM도료"/><s v="Primer"/><s v="UV필름"/><s v="보호필름"/>');
    const pt = files.get("xl/pivotTables/pivotTable1.xml")!;
    expect(pt).toContain('<rowFields count="1"><field x="1"/></rowFields>');
    expect(pt).toContain('<colFields count="2"><field x="2"/><field x="-2"/></colFields>');
    expect(pt).toContain('<dataField name="소모량 합계" fld="3"');
    const ws = wb.Sheets["품목별"];
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, range: 2, blankrows: false });
    const total = grid[grid.length - 1];
    expect(total[0]).toBe("총합계");
    const qtySum = ROWS.reduce((s, r) => s + Number(r.qty), 0);
    expect(total).toContain(qtySum);
  });
  it("열 필드 없이 값 하나면 머리줄 하나", async () => {
    const { wb } = await readBack({ pivots: [{ rows: ["kind", "unit"], values: [{ column: "qty", func: "count", label: "건수" }] }] });
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["피벗1"], { header: 1, range: 2, blankrows: false });
    expect(grid[0]).toEqual(["품목구분", "단위", "건수"]);
    expect(grid[grid.length - 1]).toEqual(["총합계", undefined, 20]);
  });
});
