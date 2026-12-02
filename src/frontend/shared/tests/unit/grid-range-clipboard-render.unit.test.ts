/** @vitest-environment happy-dom */
// AgDataGrid cellRangeClipboard — 실제 그리드에서 끌기·Shift+클릭·Shift+화살표 범위, Ctrl+C 복사(TSV), Ctrl+V 붙여넣기(2x2·1칸 채우기·
// 편집 불가 칸 건너뛰기·표 끝 자르기·라벨→코드), 여러 칸 Delete, Esc, 끈 그리드(기본)는 예전과 같은지 본다. StrictMode 로 그린다.
import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgDataGrid } from "../../src/components/grid/AgDataGrid";
import { GRID_CLIPBOARD_SINK_TESTID } from "../../src/components/grid/useGridRangeClipboard";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const columns = [
  { key: "name", header: "이름", editable: true },
  { key: "qty", header: "수량", editable: true, cellEditor: "number" },
  { key: "op", header: "OP", editable: true, cellEditor: "select", cellEditorValues: ["EQ", "GE"], cellEditorValueLabels: { EQ: "=", GE: ">=" } },
  { key: "memo", header: "메모" },
];
function rows() {
  return [
    { id: 1, name: "가", qty: 1, op: "EQ", memo: "m1" },
    { id: 2, name: "나", qty: 2, op: "GE", memo: "m2" },
    { id: 3, name: "다", qty: 3, op: "EQ", memo: "m3" },
  ];
}

let container: HTMLDivElement;
let root: Root | null = null;

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

async function render(props: Record<string, unknown>) {
  await act(async () => {
    root!.render(createElement(StrictMode, null, createElement(AgDataGrid, { columns, data: rows(), height: "auto", ...props } as never)));
  });
  await settle();
}

const cell = (rowIndex: number, colId: string) =>
  container.querySelector(`.ag-center-cols-container [row-index="${rowIndex}"] [col-id="${colId}"]`) as HTMLElement;
const rangeCells = () =>
  Array.from(container.querySelectorAll(".ag-center-cols-container .cm-grid-range-cell")).map(
    (el) => `${el.closest(".ag-row")!.getAttribute("row-index")}:${el.getAttribute("col-id")}`,
  );
const cellText = (rowIndex: number, colId: string) => cell(rowIndex, colId).textContent;
const sink = () => container.querySelector(`[data-testid="${GRID_CLIPBOARD_SINK_TESTID}"]`) as HTMLTextAreaElement | null;

async function mouse(el: HTMLElement, type: string, init: MouseEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === "mouseup" ? 0 : 1, ...init }));
  });
}
async function clickCell(rowIndex: number, colId: string, init: MouseEventInit = {}) {
  const el = cell(rowIndex, colId);
  await mouse(el, "mousedown", init);
  await mouse(el, "mouseup", init);
  await mouse(el, "click", init);
  await settle();
}
async function drag(from: [number, string], to: [number, string]) {
  await mouse(cell(...from), "mousedown");
  await mouse(cell(...to), "mousemove");
  await mouse(cell(...to), "mouseup");
  await settle();
}
async function key(el: HTMLElement, k: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
  });
  await settle();
}
function clipboardEvent(type: "copy" | "paste", data: { text?: string; set?: (t: string, v: string) => void }) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", {
    value: { getData: () => data.text ?? "", setData: data.set ?? (() => undefined) },
  });
  return ev;
}
/** Ctrl+V 를 누르고 브라우저가 숨은 textarea 에 낼 paste 이벤트를 흉내 낸다. */
async function paste(on: HTMLElement, text: string) {
  await act(async () => {
    on.dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true }));
    sink()!.dispatchEvent(clipboardEvent("paste", { text }));
  });
  await settle();
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
});

describe("AgDataGrid cellRangeClipboard — 범위 고르기", () => {
  it("끌면 범위를 칠하고 그냥 누르면 한 칸으로 돌아간다 — 1칸은 칠하지 않는다", async () => {
    await render({ cellRangeClipboard: true });
    await drag([0, "name"], [1, "op"]);
    expect(rangeCells().sort()).toEqual(["0:name", "0:op", "0:qty", "1:name", "1:op", "1:qty"]);
    await clickCell(2, "memo");
    expect(rangeCells()).toEqual([]);
  });

  it("Shift+클릭은 기준 칸부터 넓히고 새 편집을 열지 않는다(singleClickEdit) — 기준 칸의 편집은 값을 반영하고 닫는다", async () => {
    await render({ cellRangeClipboard: true, singleClickEdit: true });
    await clickCell(0, "name");
    expect(cell(0, "name").classList.contains("ag-cell-inline-editing")).toBe(true);
    await clickCell(2, "qty", { shiftKey: true });
    expect(rangeCells().sort()).toEqual(["0:name", "0:qty", "1:name", "1:qty", "2:name", "2:qty"]);
    expect(container.querySelector(".ag-cell-inline-editing")).toBeNull();
  });

  it("Shift+화살표로 끝 칸을 늘리고 Esc 로 지운다", async () => {
    await render({ cellRangeClipboard: true });
    await clickCell(0, "name");
    await key(cell(0, "name"), "ArrowDown", { shiftKey: true });
    await key(cell(0, "name"), "ArrowRight", { shiftKey: true });
    expect(rangeCells().sort()).toEqual(["0:name", "0:qty", "1:name", "1:qty"]);
    await key(cell(0, "name"), "Escape");
    expect(rangeCells()).toEqual([]);
  });

  it("끈 그리드(기본)는 칠하지 않고 셀 글자 고르기를 그대로 둔다", async () => {
    await render({});
    await drag([0, "name"], [1, "op"]);
    expect(rangeCells()).toEqual([]);
    expect(sink()).toBeNull();
    expect(container.querySelector(".ag-root.ag-selectable, .ag-selectable")).not.toBeNull();
  });
});

describe("AgDataGrid cellRangeClipboard — 복사·붙여넣기·지우기", () => {
  it("Ctrl+C 는 범위를 TSV 로 넣는다 — 라벨 칸은 보이는 라벨, 숫자는 서식 없이", async () => {
    await render({ cellRangeClipboard: true });
    await drag([0, "name"], [1, "memo"]);
    const set = vi.fn();
    await act(async () => {
      cell(0, "name").dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", ctrlKey: true, bubbles: true, cancelable: true }));
      sink()!.dispatchEvent(clipboardEvent("copy", { set }));
    });
    expect(set).toHaveBeenCalledWith("text/plain", "가\t1\t=\tm1\n나\t2\t>=\tm2");
  });

  it("범위가 없으면 포커스 칸 하나를 복사한다(한글 자판 Ctrl+ㅊ 도 KeyC)", async () => {
    await render({ cellRangeClipboard: true });
    await clickCell(1, "op");
    const set = vi.fn();
    await act(async () => {
      cell(1, "op").dispatchEvent(new KeyboardEvent("keydown", { key: "ㅊ", code: "KeyC", metaKey: true, bubbles: true, cancelable: true }));
      sink()!.dispatchEvent(clipboardEvent("copy", { set }));
    });
    expect(set).toHaveBeenCalledWith("text/plain", ">=");
  });

  it("Ctrl+V 2x2 를 붙이고 바뀐 칸을 onCellValuesChanged 로 한 번에 넘긴다 — 숫자 칸은 숫자로", async () => {
    const onCellValuesChanged = vi.fn();
    const onCellValueChanged = vi.fn();
    const onRangePaste = vi.fn();
    await render({ cellRangeClipboard: true, onCellValuesChanged, onCellValueChanged, onRangePaste });
    await clickCell(1, "name");
    await paste(cell(1, "name"), "X\t5\r\nY\t6\r\n");
    expect([cellText(1, "name"), cellText(1, "qty"), cellText(2, "name"), cellText(2, "qty")]).toEqual(["X", "5", "Y", "6"]);
    expect(onCellValuesChanged).toHaveBeenCalledTimes(1);
    const changes = onCellValuesChanged.mock.calls[0][0] as { rowKey: unknown; field: string; newValue: unknown }[];
    expect(changes.map((c) => [c.rowKey, c.field, c.newValue])).toEqual([
      [2, "name", "X"],
      [2, "qty", 5],
      [3, "name", "Y"],
      [3, "qty", 6],
    ]);
    expect(onCellValueChanged).not.toHaveBeenCalled();
    expect(onRangePaste).toHaveBeenCalledWith({ pasted: 4, skipped: 0, cutRows: 0, cutCols: 0 });
    // 붙인 영역이 범위로 남는다.
    expect(rangeCells().sort()).toEqual(["1:name", "1:qty", "2:name", "2:qty"]);
  });

  it("onCellValuesChanged 가 없으면 칸마다 onCellValueChanged 가 온다", async () => {
    const onCellValueChanged = vi.fn();
    await render({ cellRangeClipboard: true, onCellValueChanged });
    await clickCell(0, "name");
    await paste(cell(0, "name"), "A\t9");
    expect(onCellValueChanged.mock.calls.map((c) => [c[0].field, c[0].newValue])).toEqual([
      ["name", "A"],
      ["qty", 9],
    ]);
  });

  it("1칸 글은 범위를 채우고, 라벨은 코드로 되돌리며, 편집 불가 칸·목록 밖 글자·숫자가 아닌 글자는 건너뛴다", async () => {
    const onRangePaste = vi.fn();
    await render({ cellRangeClipboard: true, onRangePaste });
    await drag([0, "op"], [2, "memo"]);
    await paste(cell(0, "op"), ">=");
    expect([cellText(0, "op"), cellText(1, "op"), cellText(2, "op")]).toEqual([">=", ">=", ">="]);
    expect(cellText(0, "memo")).toBe("m1");
    expect(onRangePaste).toHaveBeenLastCalledWith({ pasted: 3, skipped: 3, cutRows: 0, cutCols: 0 });
    // 고르기 목록 칸은 목록 밖 글자를 넣지 않는다(편집기로도 넣을 수 없는 값).
    await clickCell(1, "op");
    await paste(cell(1, "op"), "XYZ");
    expect(cellText(1, "op")).toBe(">=");
    expect(onRangePaste).toHaveBeenLastCalledWith({ pasted: 0, skipped: 1, cutRows: 0, cutCols: 0 });
    await clickCell(0, "qty");
    await paste(cell(0, "qty"), "abc");
    expect(cellText(0, "qty")).toBe("1");
    expect(onRangePaste).toHaveBeenLastCalledWith({ pasted: 0, skipped: 1, cutRows: 0, cutCols: 0 });
  });

  it("표 끝을 넘는 행·열은 버리고 버린 수를 알린다(행을 만들지 않는다)", async () => {
    const onRangePaste = vi.fn();
    await render({ cellRangeClipboard: true, onRangePaste });
    await clickCell(2, "op");
    await paste(cell(2, "op"), "EQ\tz\tq\nGE\tz\tq");
    expect(container.querySelectorAll(".ag-center-cols-container .ag-row")).toHaveLength(3);
    expect(cellText(2, "op")).toBe("=");
    expect(onRangePaste).toHaveBeenLastCalledWith({ pasted: 1, skipped: 1, cutRows: 1, cutCols: 1 });
  });

  it("여러 칸 범위에서 Delete 는 편집 가능한 칸을 비우고 한 번에 알린다", async () => {
    const onCellValuesChanged = vi.fn();
    await render({ cellRangeClipboard: true, onCellValuesChanged });
    await drag([0, "name"], [1, "memo"]);
    await key(cell(0, "name"), "Delete");
    expect([cellText(0, "name"), cellText(1, "name"), cellText(0, "op"), cellText(0, "memo")]).toEqual(["", "", "", "m1"]);
    const changes = onCellValuesChanged.mock.calls[0][0] as { field: string; newValue: unknown }[];
    expect(changes).toHaveLength(6);
    expect(changes.every((c) => c.newValue == null || c.newValue === "")).toBe(true);
  });

  it("편집 중에는 Ctrl+V 를 가로채지 않는다(편집기 입력 칸 몫)", async () => {
    await render({ cellRangeClipboard: true });
    await act(async () => {
      cell(0, "name").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await settle();
    const input = container.querySelector(".ag-cell-inline-editing input") as HTMLInputElement;
    expect(input).not.toBeNull();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true }));
    });
    expect(sink()).toBeNull();
  });
});

/** 편집기 입력 칸에 브라우저 paste 이벤트를 낸다 — 막혔으면(범위 붙여넣기로 돌렸으면) true. */
async function pasteInto(el: HTMLElement, text: string) {
  const ev = clipboardEvent("paste", { text });
  await act(async () => {
    el.dispatchEvent(ev);
  });
  await settle();
  return ev.defaultPrevented;
}

describe("AgDataGrid cellRangeClipboard — 편집 중 여러 칸 붙여넣기(singleClickEdit: 누르고 바로 Ctrl+V)", () => {
  it("편집기에 여러 칸 글을 붙이면 편집을 취소하고 그 칸부터 범위 붙여넣기 한다", async () => {
    const onCellValuesChanged = vi.fn();
    const onRangePaste = vi.fn();
    const onCellValueChanged = vi.fn();
    await render({ cellRangeClipboard: true, singleClickEdit: true, onCellValuesChanged, onCellValueChanged, onRangePaste });
    await clickCell(1, "name");
    const input = container.querySelector(".ag-cell-inline-editing input") as HTMLInputElement;
    expect(input).not.toBeNull();
    await act(async () => {
      input.value = "편집기글"; // 친 글자는 취소로 버린다
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(await pasteInto(input, "X\t5\r\nY\t6\r\n")).toBe(true);
    expect(container.querySelector(".ag-cell-inline-editing")).toBeNull();
    expect([cellText(1, "name"), cellText(1, "qty"), cellText(2, "name"), cellText(2, "qty")]).toEqual(["X", "5", "Y", "6"]);
    expect(onCellValuesChanged).toHaveBeenCalledTimes(1);
    expect((onCellValuesChanged.mock.calls[0][0] as { field: string; newValue: unknown }[]).map((c) => [c.field, c.newValue])).toEqual([
      ["name", "X"],
      ["qty", 5],
      ["name", "Y"],
      ["qty", 6],
    ]);
    // 편집기 글은 반영하지 않는다(취소) — 칸별 onCellValueChanged 가 오지 않는다.
    expect(onCellValueChanged).not.toHaveBeenCalled();
    expect(onRangePaste).toHaveBeenCalledWith({ pasted: 4, skipped: 0, cutRows: 0, cutCols: 0 });
    expect(rangeCells().sort()).toEqual(["1:name", "1:qty", "2:name", "2:qty"]);
  });

  it("한 칸 글은 편집기에 그대로 둔다(막지 않는다)", async () => {
    const onCellValuesChanged = vi.fn();
    await render({ cellRangeClipboard: true, singleClickEdit: true, onCellValuesChanged });
    await clickCell(0, "name");
    const input = container.querySelector(".ag-cell-inline-editing input") as HTMLInputElement;
    expect(await pasteInto(input, "Q\r\n")).toBe(false);
    expect(container.querySelector(".ag-cell-inline-editing")).not.toBeNull();
    expect(onCellValuesChanged).not.toHaveBeenCalled();
  });

  it("끈 그리드는 편집기 붙여넣기를 건드리지 않는다", async () => {
    await render({ singleClickEdit: true });
    await clickCell(0, "name");
    const input = container.querySelector(".ag-cell-inline-editing input") as HTMLInputElement;
    expect(await pasteInto(input, "X\tY")).toBe(false);
    expect(container.querySelector(".ag-cell-inline-editing")).not.toBeNull();
  });

  it("칩 편집기(칸 위 popup)도 여러 칸 글은 범위 붙여넣기 — 쉼표 여러 값 한 칸 글은 편집기 몫", async () => {
    const chipColumns = [
      { key: "name", header: "이름", editable: true },
      { key: "tags", header: "태그", editable: true, cellEditor: "combo", cellEditorValues: ["a", "b", "c"], cellEditorComboTokens: true },
      { key: "memo", header: "메모", editable: true },
    ];
    const onCellValuesChanged = vi.fn();
    await render({ columns: chipColumns, cellRangeClipboard: true, singleClickEdit: true, onCellValuesChanged });
    await clickCell(0, "tags");
    let input = container.querySelector('[data-testid="grid-combo-chips"] input') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(await pasteInto(input, "a,b")).toBe(false);
    expect(container.querySelector('[data-testid="grid-combo-chips"]')).not.toBeNull();
    expect(onCellValuesChanged).not.toHaveBeenCalled();
    input = container.querySelector('[data-testid="grid-combo-chips"] input') as HTMLInputElement;
    expect(await pasteInto(input, "a,b\tx\nc\ty\n")).toBe(true);
    expect(container.querySelector('[data-testid="grid-combo-chips"]')).toBeNull();
    const changes = onCellValuesChanged.mock.calls[0][0] as { rowKey: unknown; field: string; newValue: unknown }[];
    expect(changes.map((c) => [c.rowKey, c.field, c.newValue])).toEqual([
      [1, "tags", "a,b"],
      [1, "memo", "x"],
      [2, "tags", "c"],
      [2, "memo", "y"],
    ]);
  });
});

