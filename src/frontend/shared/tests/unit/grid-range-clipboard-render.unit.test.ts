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
// 셀 글자 끌어 고르기가 복사를 맡는가 — 두 칸에 걸친 선택을 복사했을 때 그리드(grid-copy.ts)가 글을 넣는지로 본다.
const textCopies = () => {
  const range = document.createRange();
  range.setStart(cell(0, "name"), 0);
  range.setEnd(cell(1, "name"), cell(1, "name").childNodes.length);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  const setData = vi.fn();
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { setData, getData: () => "" } });
  act(() => {
    cell(0, "name").dispatchEvent(event);
  });
  selection.removeAllRanges();
  return setData.mock.calls.length > 0;
};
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
    expect(textCopies()).toBe(true);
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
    // 엑셀용 HTML 표 — 숫자 칸은 숫자로, 글자 칸(= 포함)은 글자 서식으로
    const html = set.mock.calls.find(([t]) => t === "text/html")?.[1] as string;
    expect(html).toContain("<td>1</td>");
    expect(html).toContain(`<td style="mso-number-format:'\\@'">=</td>`);
    expect(html).toContain(`<td style="mso-number-format:'\\@'">&gt;=</td>`);
  });

  it("편집 칸이 없는 그리드는 포커스가 행(div.ag-row)에 있어도 Ctrl+C 가 범위를 넣는다", async () => {
    await render({ cellRangeClipboard: true, columns: columns.map((c) => ({ ...c, editable: false })) });
    await drag([0, "name"], [1, "qty"]);
    const row = container.querySelector('.ag-center-cols-container [row-index="0"]') as HTMLElement;
    const set = vi.fn();
    await act(async () => {
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", metaKey: true, bubbles: true, cancelable: true }));
      sink()!.dispatchEvent(clipboardEvent("copy", { set }));
    });
    expect(set).toHaveBeenCalledWith("text/plain", "가\t1\n나\t2");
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


describe("AgDataGrid cellRangeClipboard — 같은 붙여넣기의 앞 칸이 뒤 칸의 편집 가능 여부를 바꾼다(2026-12-02)", () => {
  // 값 칸은 그 행의 OP 가 - 가 아닐 때만 편집한다(의사결정표 1 타입 칸과 같은 모양). OP 를 붙인 뒤 같은 행 값 칸은 새 OP 로 판정해야 한다.
  const opColumns = [
    { key: "op", header: "OP", editable: true, cellEditor: "select", cellEditorValues: ["NA", "EQ", "GE"], cellEditorValueLabels: { NA: "-", EQ: "=", GE: ">=" } },
    { key: "val", header: "값", editable: (row: Record<string, unknown>) => row.op !== "NA" },
  ];
  const naRows = () => [
    { id: 1, op: "NA", val: "" },
    { id: 2, op: "NA", val: "" },
    { id: 3, op: "NA", val: "" },
  ];

  it("OP 가 - 인 행들에 「OP·값」 3행 2열을 붙이면 6칸이 모두 들어간다 — 칸은 행마다 왼쪽부터 쓰고, 쓸 때마다 그 행으로 편집 가능 여부를 본다", async () => {
    const onCellValuesChanged = vi.fn();
    const onRangePaste = vi.fn();
    await render({ columns: opColumns, data: naRows(), cellRangeClipboard: true, onCellValuesChanged, onRangePaste });
    await clickCell(0, "op");
    await paste(cell(0, "op"), "=\t1\r\n>=\t2\r\n=\t3\r\n");
    expect([0, 1, 2].map((r) => [cellText(r, "op"), cellText(r, "val")])).toEqual([
      ["=", "1"],
      [">=", "2"],
      ["=", "3"],
    ]);
    expect(onRangePaste).toHaveBeenLastCalledWith({ pasted: 6, skipped: 0, cutRows: 0, cutCols: 0 });
    expect((onCellValuesChanged.mock.calls[0][0] as { field: string }[]).map((c) => c.field)).toEqual(["op", "val", "op", "val", "op", "val"]);
  });

  it("OP 를 - 로 붙이면 같은 행 값 칸은 건너뛴다 — - 칸을 복사하면 「-」 이고 다시 붙이면 - 다", async () => {
    const onRangePaste = vi.fn();
    const data = [{ id: 1, op: "EQ", val: "5" }, ...naRows().slice(1)];
    await render({ columns: opColumns, data, cellRangeClipboard: true, onRangePaste });
    await clickCell(1, "op");
    const set = vi.fn();
    await act(async () => {
      cell(1, "op").dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", ctrlKey: true, bubbles: true, cancelable: true }));
      sink()!.dispatchEvent(clipboardEvent("copy", { set }));
    });
    expect(set).toHaveBeenCalledWith("text/plain", "-");
    await clickCell(0, "op");
    await paste(cell(0, "op"), "-\t9");
    expect([cellText(0, "op"), cellText(0, "val")]).toEqual(["-", "5"]);
    expect(onRangePaste).toHaveBeenLastCalledWith({ pasted: 1, skipped: 1, cutRows: 0, cutCols: 0 });
  });
});

describe("AgDataGrid cellRangeClipboard — 누르자마자 열린 편집기(singleClickEdit)에서 엑셀처럼 Shift+화살표·Ctrl+C", () => {
  const editorOf = () => container.querySelector(".ag-cell-inline-editing input") as HTMLInputElement | null;
  const active = () => document.activeElement as HTMLElement;
  async function copyOn(el: HTMLElement) {
    const set = vi.fn();
    await act(async () => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", metaKey: true, bubbles: true, cancelable: true }));
      sink()?.dispatchEvent(clipboardEvent("copy", { set }));
    });
    await settle();
    return set;
  }

  it("누른 뒤 손대지 않고 Shift+↓ 하면 편집을 취소하고 그 칸부터 범위를 넓힌다 — 이어서 Shift+→·Ctrl+C 도 칸 키다", async () => {
    const onCellValueChanged = vi.fn();
    await render({ cellRangeClipboard: true, singleClickEdit: true, onCellValueChanged });
    await clickCell(0, "name");
    expect(editorOf()).not.toBeNull();
    await key(editorOf()!, "ArrowDown", { shiftKey: true });
    await settle(); // 행 커서가 편집 뒤로 미룬 행 다시 그리기까지
    await settle();
    expect(container.querySelector(".ag-cell-inline-editing"), "편집을 닫는다").toBeNull();
    expect(rangeCells().sort()).toEqual(["0:name", "1:name"]);
    expect(onCellValueChanged, "취소라 값을 반영하지 않는다").not.toHaveBeenCalled();
    // 포커스는 칸으로 돌아왔다 — 다음 키는 보통 칸 키 경로다.
    expect(active().closest(".ag-cell")?.getAttribute("col-id")).toBe("name");
    await key(active(), "ArrowRight", { shiftKey: true });
    expect(rangeCells().sort()).toEqual(["0:name", "0:qty", "1:name", "1:qty"]);
    const set = await copyOn(active());
    expect(set).toHaveBeenCalledWith("text/plain", "가\t1\n나\t2");
  });

  it("누른 뒤 손대지 않고 Ctrl+C 하면 편집을 취소하고 그 칸을 복사한다", async () => {
    await render({ cellRangeClipboard: true, singleClickEdit: true });
    await clickCell(1, "op");
    const editor = container.querySelector(".ag-cell-inline-editing") as HTMLElement;
    expect(editor).not.toBeNull();
    const set = await copyOn((editor.querySelector("select, input") as HTMLElement | null) ?? editor);
    expect(container.querySelector(".ag-cell-inline-editing")).toBeNull();
    expect(set).toHaveBeenCalledWith("text/plain", ">=");
  });

  it("글자를 친 뒤에는 Shift+화살표·Ctrl+C 가 입력 칸 몫이다(편집이 이어진다)", async () => {
    await render({ cellRangeClipboard: true, singleClickEdit: true });
    await clickCell(0, "name");
    const input = editorOf()!;
    await act(async () => {
      input.value = "가나";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await key(input, "ArrowLeft", { shiftKey: true });
    expect(editorOf(), "편집이 이어진다").not.toBeNull();
    expect(rangeCells()).toEqual([]);
    const set = await copyOn(input);
    expect(editorOf()).not.toBeNull();
    expect(set).not.toHaveBeenCalled();
  });

  it("편집기 안에서 다른 키(커서 옮기기)를 먼저 누르면 손댄 것이다", async () => {
    await render({ cellRangeClipboard: true, singleClickEdit: true });
    await clickCell(0, "name");
    await key(editorOf()!, "Home");
    await key(editorOf()!, "ArrowDown", { shiftKey: true });
    expect(editorOf()).not.toBeNull();
    expect(rangeCells()).toEqual([]);
  });

  it("키(Enter)로 연 편집은 대상이 아니다 — Shift+화살표는 입력 칸 몫", async () => {
    await render({ cellRangeClipboard: true });
    await clickCell(0, "name");
    expect(editorOf()).toBeNull();
    await key(cell(0, "name"), "Enter");
    expect(editorOf(), "Enter 로 편집을 연다").not.toBeNull();
    await key(editorOf()!, "ArrowDown", { shiftKey: true });
    expect(editorOf()).not.toBeNull();
    expect(rangeCells()).toEqual([]);
  });

  it("singleClickEdit 가 아닌 그리드의 두 번 누르기 편집도 대상이 아니다", async () => {
    await render({ cellRangeClipboard: true });
    await act(async () => {
      cell(0, "name").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, buttons: 1 }));
      cell(0, "name").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    await settle();
    expect(editorOf()).not.toBeNull();
    await key(editorOf()!, "ArrowDown", { shiftKey: true });
    expect(editorOf()).not.toBeNull();
  });
});
