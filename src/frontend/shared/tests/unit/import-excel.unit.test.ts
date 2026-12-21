// importExcel — 엑셀·CSV 파일을 머리 줄 이름을 키로 한 행 목록으로 읽는다. 시험 파일은 실제 xlsx 로 만들어 File 로 감싼다.
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { importExcel, missingExcelHeaders, toExcelHeader } from "../../src/utils/libExcel";

/** 시트 이름 → 줄 배열로 xlsx 파일을 만든다. */
function xlsxFile(sheets: Record<string, unknown[][]>, name = "cols.xlsx"): File {
  const wb = XLSX.utils.book_new();
  for (const [sheetName, aoa] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), sheetName);
  }
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([buf], name);
}

describe("importExcel — xlsx", () => {
  it("첫 시트의 첫 줄을 머리로, 아래 줄을 행으로 읽는다", async () => {
    const file = xlsxFile({
      컬럼: [
        ["OWNER", "TABLE_NAME", "COLUMN_NAME", "COMMENTS"],
        ["MESAPUSER", "TB_A", "COIL_ID", "코일ID"],
        ["APSUSER", "TB_B", "QTY", 10],
      ],
      다른시트: [["X"], [1]],
    });
    const r = await importExcel(file);
    expect(r.sheetNames).toEqual(["컬럼", "다른시트"]);
    expect(r.sheet).toBe("컬럼");
    expect(r.header).toEqual(["OWNER", "TABLE_NAME", "COLUMN_NAME", "COMMENTS"]);
    expect(r.rows).toEqual([
      { OWNER: "MESAPUSER", TABLE_NAME: "TB_A", COLUMN_NAME: "COIL_ID", COMMENTS: "코일ID" },
      { OWNER: "APSUSER", TABLE_NAME: "TB_B", COLUMN_NAME: "QTY", COMMENTS: 10 },
    ]);
  });

  it("시트를 이름이나 0부터 센 순번으로 고른다", async () => {
    const file = xlsxFile({ 첫째: [["A"], [1]], 둘째: [["B"], [2]] });
    expect((await importExcel(file, { sheet: "둘째" })).rows).toEqual([{ B: 2 }]);
    expect((await importExcel(file, { sheet: 1 })).sheet).toBe("둘째");
  });

  it("없는 시트는 오류", async () => {
    const file = xlsxFile({ 첫째: [["A"]] });
    await expect(importExcel(file, { sheet: "없음" })).rejects.toThrow("시트 「없음」 이(가) 파일에 없습니다.");
    await expect(importExcel(file, { sheet: 3 })).rejects.toThrow("시트 「3」");
  });

  it("머리 줄 번호(1부터)를 고르면 그 위 줄은 버린다", async () => {
    const file = xlsxFile({ S: [["제목 줄"], ["OWNER", "TABLE_NAME"], ["O1", "T1"]] });
    const r = await importExcel(file, { headerRow: 2 });
    expect(r.header).toEqual(["OWNER", "TABLE_NAME"]);
    expect(r.rows).toEqual([{ OWNER: "O1", TABLE_NAME: "T1" }]);
  });

  it("머리 줄 번호가 범위 밖이면 오류", async () => {
    const file = xlsxFile({ S: [["A"], [1]] });
    await expect(importExcel(file, { headerRow: 0 })).rejects.toThrow("머리 줄 번호는 1 이상의 정수여야 합니다");
    await expect(importExcel(file, { headerRow: 5 })).rejects.toThrow("머리 줄 5 번 줄이 시트에 없습니다");
  });

  it("빈 칸은 빈 글, 모든 칸이 빈 줄은 뺀다", async () => {
    const file = xlsxFile({ S: [["A", "B"], ["a1", null], [null, null], ["", "b3"]] });
    const r = await importExcel(file);
    expect(r.rows).toEqual([
      { A: "a1", B: "" },
      { A: "", B: "b3" },
    ]);
  });

  it("머리 이름의 앞뒤 공백을 빼고, 빈 머리는 「열n」, 겹치는 머리는 「(2)」", async () => {
    const file = xlsxFile({ S: [[" OWNER ", "", "OWNER"], ["o", "x", "o2"]] });
    const r = await importExcel(file);
    expect(r.header).toEqual(["OWNER", "열2", "OWNER(2)"]);
    expect(r.rows).toEqual([{ OWNER: "o", 열2: "x", "OWNER(2)": "o2" }]);
  });

  it("시트가 A1 이 아닌 곳에서 시작해도 머리 줄 번호는 엑셀 줄 번호다", async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["OWNER", "TABLE_NAME"], ["O1", "T1"]], { origin: "B3" });
    XLSX.utils.book_append_sheet(wb, ws, "S");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const r = await importExcel(new File([buf], "x.xlsx"), { headerRow: 3 });
    expect(r.header).toEqual(["열1", "OWNER", "TABLE_NAME"]);
    expect(r.rows).toEqual([{ 열1: "", OWNER: "O1", TABLE_NAME: "T1" }]);
  });
});

describe("importExcel — csv", () => {
  it("UTF-8 CSV 의 한글을 그대로 읽고 BOM 은 뗀다", async () => {
    const text = "\uFEFFOWNER,TABLE_NAME,COLUMN_NAME,DATA_TYPE\nMESAPUSER,TB_코일,코일_ID,VARCHAR2(20)\n";
    const r = await importExcel(new File([text], "type.csv", { type: "text/csv" }));
    expect(r.header).toEqual(["OWNER", "TABLE_NAME", "COLUMN_NAME", "DATA_TYPE"]);
    expect(r.rows).toEqual([{ OWNER: "MESAPUSER", TABLE_NAME: "TB_코일", COLUMN_NAME: "코일_ID", DATA_TYPE: "VARCHAR2(20)" }]);
  });
});

describe("importExcel — csv 값은 글 그대로", () => {
  it("앞 0·날짜처럼 보이는 글·TRUE 를 바꾸지 않는다", async () => {
    const text = "A,B,C,D\n00123,1-2,TRUE,2026-12-21\n";
    const r = await importExcel(new File([text], "v.csv"));
    expect(r.rows).toEqual([{ A: "00123", B: "1-2", C: "TRUE", D: "2026-12-21" }]);
  });
});

describe("toExcelHeader · missingExcelHeaders", () => {
  it("toExcelHeader — 공백 빼기·빈 칸·겹침", () => {
    expect(toExcelHeader(["A", " A ", null, "A"])).toEqual(["A", "A(2)", "열3", "A(3)"]);
  });

  it("missingExcelHeaders — 대소문자·공백 무시, 없는 이름만", () => {
    expect(missingExcelHeaders(["owner", " Table_Name "], ["OWNER", "TABLE_NAME", "COLUMN_NAME"])).toEqual(["COLUMN_NAME"]);
    expect(missingExcelHeaders(["OWNER"], ["owner"])).toEqual([]);
  });
});
