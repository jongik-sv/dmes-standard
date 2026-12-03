/** @vitest-environment happy-dom */

// AgDataGrid 셀 드래그 복사 — enableCellTextSelection 을 끄므로 칸에 감싸개(ag-cell-wrapper)가 없고,
// 여러 칸에 걸친 선택을 복사하면 그리드가 칸 탭·행 줄바꿈 글을 클립보드에 넣는다(grid-copy.ts).
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgDataGrid, type GridColumn } from "../../src/components/grid/AgDataGrid";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

const columns: GridColumn[] = [
  { key: "a", header: "A" },
  { key: "b", header: "B" },
  { key: "c", header: "C" },
];
const data = [
  { id: "1", a: "a1", b: "b1", c: "c1" },
  { id: "2", a: "a2", b: "b2", c: "c2" },
];

let r: Rendered | null = null;

async function render(extra: Record<string, unknown> = {}) {
  r = renderWithMantine(createElement(AgDataGrid, { columns, data, rowKey: "id", height: 240, settingsMenu: false, header: false, ...extra } as never));
  await act(async () => {
    await new Promise((res) => setTimeout(res, 50));
  });
  return r.host;
}

afterEach(() => {
  r?.unmount();
  r = null;
  window.getSelection()?.removeAllRanges();
});

const cell = (host: HTMLElement, rowIndex: number, colId: string) =>
  host.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-index="${rowIndex}"] .ag-cell[col-id="${colId}"]`)!;

function fireCopy(target: HTMLElement) {
  const setData = vi.fn();
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { setData, getData: () => "" } });
  act(() => {
    target.dispatchEvent(event);
  });
  return { setData, prevented: event.defaultPrevented };
}

describe("AgDataGrid 셀 드래그 복사", () => {
  it("칸에 감싸개(ag-cell-wrapper·span.ag-cell-value)를 만들지 않는다", async () => {
    const host = await render();
    expect(cell(host, 0, "a")).not.toBeNull();
    expect(host.querySelector(".ag-cell-wrapper")).toBeNull();
    expect(host.querySelector("span.ag-cell-value")).toBeNull();
  });

  it("여러 칸에 걸친 선택을 복사하면 칸 탭·행 줄바꿈 글을 넣고 기본 복사를 막는다", async () => {
    const host = await render();
    const range = document.createRange();
    range.setStart(cell(host, 0, "a"), 0);
    range.setEnd(cell(host, 1, "b"), cell(host, 1, "b").childNodes.length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const { setData, prevented } = fireCopy(cell(host, 0, "a"));
    expect(setData).toHaveBeenCalledWith("text/plain", "a1\tb1\tc1\na2\tb2");
    expect(prevented).toBe(true);
  });

  it("칸 하나 안의 선택은 기본 복사에 맡긴다", async () => {
    const host = await render();
    const range = document.createRange();
    range.selectNodeContents(cell(host, 0, "a"));
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const { setData, prevented } = fireCopy(cell(host, 0, "a"));
    expect(setData).not.toHaveBeenCalled();
    expect(prevented).toBe(false);
  });

  it("엑셀식 칸 선택이 켜졌으면 물러난다(복사는 칸 범위가 맡는다)", async () => {
    const host = await render({ cellRangeClipboard: true });
    const range = document.createRange();
    range.setStart(cell(host, 0, "a"), 0);
    range.setEnd(cell(host, 1, "b"), cell(host, 1, "b").childNodes.length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const { setData, prevented } = fireCopy(cell(host, 0, "a"));
    expect(setData).not.toHaveBeenCalled();
    expect(prevented).toBe(false);
  });
});
