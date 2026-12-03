/** @vitest-environment happy-dom */

// 그리드 셀 드래그 복사(grid-copy) — enableCellTextSelection 을 끈 뒤에도 여러 칸을 고르면 칸은 탭, 행은 줄바꿈으로 이어
// 붙인다. 칸 하나 안에서 고르거나 그리드 밖이면 null(브라우저 기본 복사).
import { afterEach, describe, expect, it } from "vitest";

import { selectedCellsText } from "../../src/components/grid/grid-copy";

type CellSpec = { col: number; text: string; colId?: string };

/** ag-grid 와 같은 모양의 행·칸 DOM — 컨테이너 안에 `.ag-row[row-index]` > `.ag-cell[aria-colindex]`. */
function container(rows: Array<{ index: string; cells: CellSpec[] }>): HTMLElement {
  const box = document.createElement("div");
  box.className = "ag-center-cols-container";
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "ag-row";
    row.setAttribute("row-index", r.index);
    for (const c of r.cells) {
      const cell = document.createElement("div");
      cell.className = "ag-cell";
      cell.setAttribute("aria-colindex", String(c.col));
      if (c.colId) cell.setAttribute("col-id", c.colId);
      cell.textContent = c.text;
      row.appendChild(cell);
    }
    box.appendChild(row);
  }
  return box;
}

function grid(...parts: HTMLElement[]): HTMLElement {
  const root = document.createElement("div");
  root.className = "cm-data-grid";
  for (const p of parts) root.appendChild(p);
  document.body.appendChild(root);
  return root;
}

/** 칸 `from` 의 글 시작부터 칸 `to` 의 글 끝까지 고른 범위. */
function rangeOf(from: Element, to: Element): Range {
  const range = document.createRange();
  range.setStart(from.firstChild ?? from, 0);
  const end = to.firstChild ?? to;
  range.setEnd(end, end.textContent?.length ?? 0);
  return range;
}

const cellAt = (root: HTMLElement, rowIndex: string, col: number) =>
  root.querySelector(`.ag-row[row-index="${rowIndex}"] .ag-cell[aria-colindex="${col}"]`) as HTMLElement;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("selectedCellsText", () => {
  it("여러 행에 걸친 선택은 행마다 줄, 칸마다 탭으로 잇는다", () => {
    const root = grid(
      container([
        { index: "0", cells: [{ col: 1, text: "a1" }, { col: 2, text: "b1" }, { col: 3, text: "c1" }] },
        { index: "1", cells: [{ col: 1, text: "a2" }, { col: 2, text: "b2" }, { col: 3, text: "c2" }] },
        { index: "2", cells: [{ col: 1, text: "a3" }, { col: 2, text: "b3" }, { col: 3, text: "c3" }] },
      ])
    );
    const text = selectedCellsText(root, rangeOf(cellAt(root, "0", 2), cellAt(root, "2", 1)));
    expect(text).toBe("b1\tc1\na2\tb2\tc2\na3");
  });

  it("DOM 순서가 섞여 있어도 행 번호·열 번호 순으로 낸다", () => {
    const root = grid(
      container([
        { index: "1", cells: [{ col: 2, text: "b2" }, { col: 1, text: "a2" }] },
        { index: "0", cells: [{ col: 2, text: "b1" }, { col: 1, text: "a1" }] },
      ])
    );
    const first = root.querySelector(".ag-row")!.querySelector(".ag-cell")!;
    const last = root.querySelectorAll(".ag-row")[1].querySelectorAll(".ag-cell")[1];
    expect(selectedCellsText(root, rangeOf(first, last))).toBe("a1\tb1\na2\tb2");
  });

  it("고정 열 컨테이너의 칸은 같은 행 번호의 줄에 합친다", () => {
    const pinned = container([
      { index: "0", cells: [{ col: 1, text: "p1" }] },
      { index: "1", cells: [{ col: 1, text: "p2" }] },
    ]);
    const center = container([
      { index: "0", cells: [{ col: 2, text: "x1" }] },
      { index: "1", cells: [{ col: 2, text: "x2" }] },
    ]);
    const root = grid(pinned, center);
    expect(selectedCellsText(root, rangeOf(cellAt(pinned, "0", 1), cellAt(center, "1", 2)))).toBe("p1\tx1\np2\tx2");
  });

  it("칸 글의 탭·줄바꿈은 공백 하나로 바꾼다", () => {
    const root = grid(
      container([{ index: "0", cells: [{ col: 1, text: "a\tb" }, { col: 2, text: "c\r\n\nd" }] }])
    );
    expect(selectedCellsText(root, rangeOf(cellAt(root, "0", 1), cellAt(root, "0", 2)))).toBe("a b\tc d");
  });

  it("체크박스 선택 열은 뺀다", () => {
    const root = grid(
      container([
        {
          index: "0",
          cells: [
            { col: 1, text: "", colId: "ag-Grid-SelectionColumn" },
            { col: 2, text: "v1" },
            { col: 3, text: "w1" },
          ],
        },
      ])
    );
    expect(selectedCellsText(root, rangeOf(cellAt(root, "0", 1), cellAt(root, "0", 3)))).toBe("v1\tw1");
  });

  it("칸 하나 안의 선택은 null — 브라우저 기본 복사(일부 글자)에 맡긴다", () => {
    const root = grid(container([{ index: "0", cells: [{ col: 1, text: "hello" }, { col: 2, text: "x" }] }]));
    const cell = cellAt(root, "0", 1);
    const range = document.createRange();
    range.setStart(cell.firstChild!, 1);
    range.setEnd(cell.firstChild!, 3);
    expect(selectedCellsText(root, range)).toBeNull();
  });

  it("그리드 밖 범위는 null", () => {
    const root = grid(container([{ index: "0", cells: [{ col: 1, text: "a" }, { col: 2, text: "b" }] }]));
    const outside = document.createElement("p");
    outside.textContent = "outside text";
    document.body.appendChild(outside);
    expect(selectedCellsText(root, rangeOf(outside, outside))).toBeNull();
  });
});
