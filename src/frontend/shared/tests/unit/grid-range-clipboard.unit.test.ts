// AgDataGrid 칸 범위 복사·붙여넣기(cellRangeClipboard) — 순수 계산: TSV 읽기·쓰기(엑셀 큰따옴표), 범위 계산, 붙여넣기 계획.
import { describe, expect, it } from "vitest";
import {
  boxCellCount,
  boxOf,
  clampBox,
  copyCellText,
  formatHtmlTable,
  formatTsv,
  isMultiCellText,
  isRangeColumnId,
  moveRangeEnd,
  parseTsv,
  pasteCellText,
  pasteCutMessage,
  planPaste,
  resolveChoice,
} from "../../src/components/grid/grid-range-clipboard";

describe("parseTsv", () => {
  it("탭·줄바꿈으로 나누고 끝 줄바꿈 하나는 빈 행으로 치지 않는다(엑셀)", () => {
    expect(parseTsv("a\tb\nc\td\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(parseTsv("a\tb\r\nc\td\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(parseTsv("a\rb")).toEqual([["a"], ["b"]]);
  });

  it("빈 글은 빈 배열, 칸 하나는 1x1, 빈 칸·빈 행은 남긴다", () => {
    expect(parseTsv("")).toEqual([]);
    expect(parseTsv("x")).toEqual([["x"]]);
    expect(parseTsv("\n")).toEqual([[""]]);
    expect(parseTsv("a\t\tc")).toEqual([["a", "", "c"]]);
    expect(parseTsv("a\t")).toEqual([["a", ""]]);
    expect(parseTsv("a\n\nb")).toEqual([["a"], [""], ["b"]]);
  });

  it("큰따옴표 칸 — 안의 탭·줄바꿈을 칸에 넣고 \"\" 는 큰따옴표 하나다", () => {
    expect(parseTsv('"a\tb"\t"line1\nline2"\n"say ""hi"""\tz\n')).toEqual([
      ["a\tb", "line1\nline2"],
      ['say "hi"', "z"],
    ]);
    expect(parseTsv('"x\r\ny"')).toEqual([["x\r\ny"]]);
  });

  it("닫히지 않았거나 닫은 뒤 글자가 이어지는 큰따옴표 칸은 글자 그대로 읽는다", () => {
    expect(parseTsv('"abc"def\tz')).toEqual([['"abc"def', "z"]]);
    expect(parseTsv('"abc\tz')).toEqual([['"abc', "z"]]);
    expect(parseTsv('5" pipe\t1')).toEqual([['5" pipe', "1"]]);
  });

  it("행마다 칸 수가 다르면 가장 긴 행에 맞춰 빈 글자로 채운다", () => {
    expect(parseTsv("a\tb\tc\nd")).toEqual([
      ["a", "b", "c"],
      ["d", "", ""],
    ]);
  });

  it("formatTsv 와 짝 — 쓰고 읽으면 그대로다", () => {
    const rows = [
      ["a", "b\tc", 'q"q'],
      ["", "x\ny", "z"],
    ];
    const tsv = formatTsv(rows);
    expect(tsv).toBe('a\t"b\tc"\t"q""q"\n\t"x\ny"\tz');
    expect(parseTsv(tsv)).toEqual(rows);
  });
});

describe("formatHtmlTable — 엑셀에 붙일 HTML 표", () => {
  it("숫자 칸은 숫자로, 그 밖(수식처럼 보이는 글·앞자리 0·날짜처럼 보이는 글)은 글자 서식으로 넣고 HTML 을 이스케이프한다", () => {
    const html = formatHtmlTable([["12", "-3.5", "=", "001", "1-2", "<a&b>"], ["두\n줄", "", "0", "1e3", "12345678901234567", "1.00"]]);
    const T = `<td style="mso-number-format:'\\@'">`;
    expect(html).toContain("<tr><td>12</td><td>-3.5</td>" + T + "=</td>" + T + "001</td>" + T + "1-2</td>" + T + "&lt;a&amp;b&gt;</td></tr>");
    expect(html).toContain(T + '두<br style="mso-data-placement:same-cell">줄</td>' + T + "</td><td>0</td>" + T + "1e3</td>" + T + "12345678901234567</td>" + T + "1.00</td>");
    expect(html.startsWith("<html>")).toBe(true);
  });
});

describe("formatHtmlTable — 머리글 행", () => {
  it("headerRows 만큼의 앞 행은 숫자처럼 보여도 글자 서식으로 넣는다", () => {
    const html = formatHtmlTable([["2024", "이름"], ["2024", "가"]], { headerRows: 1 });
    const T = `<td style="mso-number-format:'\\@'">`;
    expect(html).toContain("<tr>" + T + "2024</td>" + T + "이름</td></tr><tr><td>2024</td>" + T + "가</td></tr>");
  });
});

describe("범위 계산", () => {
  it("boxOf 는 어느 쪽이 위·왼쪽이든 상자를 만든다", () => {
    expect(boxOf({ row: 5, col: 3 }, { row: 2, col: 1 })).toEqual({ r0: 2, r1: 5, c0: 1, c1: 3 });
    expect(boxCellCount({ r0: 2, r1: 5, c0: 1, c1: 3 })).toBe(12);
  });

  it("clampBox 는 표 안으로 줄이고 빈 표면 null", () => {
    expect(clampBox({ r0: 1, r1: 9, c0: 0, c1: 9 }, 4, 3)).toEqual({ r0: 1, r1: 3, c0: 0, c1: 2 });
    expect(clampBox({ r0: 0, r1: 0, c0: 0, c1: 0 }, 0, 3)).toBeNull();
  });

  it("moveRangeEnd 는 한 칸 옮기고 표 끝에서 멈춘다", () => {
    expect(moveRangeEnd({ row: 0, col: 0 }, "ArrowDown", 3, 3)).toEqual({ row: 1, col: 0 });
    expect(moveRangeEnd({ row: 0, col: 0 }, "ArrowUp", 3, 3)).toEqual({ row: 0, col: 0 });
    expect(moveRangeEnd({ row: 2, col: 2 }, "ArrowRight", 3, 3)).toEqual({ row: 2, col: 2 });
    expect(moveRangeEnd({ row: 2, col: 2 }, "ArrowLeft", 3, 3)).toEqual({ row: 2, col: 1 });
    expect(moveRangeEnd({ row: 2, col: 2 }, "Enter", 3, 3)).toBeNull();
  });

  it("행 선택·행번호·행 끌기 열은 범위에 넣지 않는다", () => {
    expect(isRangeColumnId("ag-Grid-SelectionColumn", "__rowNo")).toBe(false);
    expect(isRangeColumnId("__rowNo", "__rowNo")).toBe(false);
    expect(isRangeColumnId("seqLabel", "__rowNo", "seqLabel")).toBe(false);
    expect(isRangeColumnId("name", "__rowNo", "seqLabel")).toBe(true);
  });
});

describe("칸 글자", () => {
  const ops = { EQ: "=", GE: ">=" };
  it("복사 — 코드→라벨 칸은 라벨, 그 밖은 값 그대로(서식 없음), 빈 값은 빈 글자", () => {
    expect(copyCellText("EQ", ops)).toBe("=");
    expect(copyCellText("XX", ops)).toBe("XX");
    expect(copyCellText(1234.5)).toBe("1234.5");
    expect(copyCellText(true)).toBe("true");
    expect(copyCellText(null)).toBe("");
    expect(copyCellText(undefined)).toBe("");
    expect(copyCellText({ a: 1 })).toBe('{"a":1}');
  });

  it("붙여넣기 — 라벨이면 코드로 되돌리고 코드·그 밖의 글자는 그대로", () => {
    expect(pasteCellText(">=", ops)).toBe("GE");
    expect(pasteCellText("EQ", ops)).toBe("EQ");
    expect(pasteCellText("??", ops)).toBe("??");
    expect(pasteCellText("x", null)).toBe("x");
  });
});

describe("resolveChoice", () => {
  const opts = [
    { value: "", label: "" },
    { value: "EQ", label: "=" },
    { value: "GE", label: ">=" },
  ];
  it("목록 값이나 라벨이면 목록 값, 목록에 없으면 undefined(건너뛴다)", () => {
    expect(resolveChoice("EQ", opts)).toBe("EQ");
    expect(resolveChoice(">=", opts)).toBe("GE");
    expect(resolveChoice("", opts)).toBe("");
    expect(resolveChoice("XYZ", opts)).toBeUndefined();
    expect(resolveChoice("", opts.slice(1))).toBeUndefined();
  });
});

describe("planPaste", () => {
  const block2x2 = [
    ["a", "b"],
    ["c", "d"],
  ];

  it("범위 왼쪽 위 칸부터 붙일 글 크기만큼 붙인다", () => {
    const p = planPaste(block2x2, { r0: 1, r1: 1, c0: 1, c1: 1 }, 5, 5);
    expect(p.cells).toEqual([
      { row: 1, col: 1, text: "a" },
      { row: 1, col: 2, text: "b" },
      { row: 2, col: 1, text: "c" },
      { row: 2, col: 2, text: "d" },
    ]);
    expect(p.box).toEqual({ r0: 1, r1: 2, c0: 1, c1: 2 });
    expect([p.cutRows, p.cutCols, p.fill]).toEqual([0, 0, false]);
  });

  it("범위가 붙일 글보다 커도 글 크기만큼만 붙인다(1칸 글 제외)", () => {
    const p = planPaste(block2x2, { r0: 0, r1: 3, c0: 0, c1: 3 }, 5, 5);
    expect(p.cells).toHaveLength(4);
    expect(p.box).toEqual({ r0: 0, r1: 1, c0: 0, c1: 1 });
  });

  it("1칸 글을 여러 칸 범위에 붙이면 범위 전체를 채운다(엑셀)", () => {
    const p = planPaste([["z"]], { r0: 0, r1: 2, c0: 1, c1: 2 }, 5, 5);
    expect(p.fill).toBe(true);
    expect(p.cells).toHaveLength(6);
    expect(p.cells.every((c) => c.text === "z")).toBe(true);
    expect(p.box).toEqual({ r0: 0, r1: 2, c0: 1, c1: 2 });
  });

  it("마지막 행·열을 넘는 부분은 버리고 버린 행·열 수를 센다(행을 새로 만들지 않는다)", () => {
    const block = [
      ["1", "2", "3"],
      ["4", "5", "6"],
      ["7", "8", "9"],
    ];
    const p = planPaste(block, { r0: 3, r1: 3, c0: 3, c1: 3 }, 4, 5);
    expect(p.cells).toEqual([
      { row: 3, col: 3, text: "1" },
      { row: 3, col: 4, text: "2" },
    ]);
    expect(p.cutRows).toBe(2);
    expect(p.cutCols).toBe(1);
    expect(pasteCutMessage(p)).toBe("표 끝을 넘은 2행·1열은 붙여 넣지 않았습니다.");
    expect(pasteCutMessage({ cutRows: 0, cutCols: 0 })).toBeNull();
  });

  it("빈 글·빈 표는 붙일 칸이 없다", () => {
    expect(planPaste([], { r0: 0, r1: 0, c0: 0, c1: 0 }, 3, 3).cells).toEqual([]);
    expect(planPaste([["a"]], { r0: 0, r1: 0, c0: 0, c1: 0 }, 0, 3).box).toBeNull();
  });
});

describe("isMultiCellText — 편집 중 붙여넣기를 범위 붙여넣기로 돌릴지", () => {
  it("탭이나 줄바꿈으로 칸이 둘 이상이면 참 — 끝 줄바꿈 하나는 칸으로 치지 않는다", () => {
    expect(isMultiCellText("a\tb")).toBe(true);
    expect(isMultiCellText("a\nb")).toBe(true);
    expect(isMultiCellText("a\tb\r\nc\td\r\n")).toBe(true);
    expect(isMultiCellText("a\r\nb\r\n")).toBe(true);
  });
  it("한 칸 글은 거짓 — 엑셀 한 칸 복사(끝 줄바꿈)·쉼표 여러 값·큰따옴표 안 줄바꿈 한 칸", () => {
    expect(isMultiCellText("")).toBe(false);
    expect(isMultiCellText("abc")).toBe(false);
    expect(isMultiCellText("abc\r\n")).toBe(false);
    expect(isMultiCellText("a,b,c")).toBe(false);
    expect(isMultiCellText('"a\nb"\r\n')).toBe(false);
  });
});
