/** @vitest-environment happy-dom */

// 「그리드 설정」 메뉴의 「엑셀식 복사·붙여넣기」 스위치 — 모든 그리드에 있다. 기본은 꺼짐(셀 글자 끌어 고르기), 켜면 칸 범위 고르기·Ctrl+C/V.
// `cellRangeClipboard` 는 개발자 기본값이고 사용자가 스위치로 바꾼다. 개인화가 동작 중인 그리드는 값을 옆 키(`dmes:grid-opts:v1:`)에 저장한다.
// 켜고 끌 때 열 정의가 바뀌지 않아 사용자가 옮긴 컬럼 순서가 지켜진다.
import { act, createElement, type ReactElement } from "react";
import { AgGridReact } from "ag-grid-react";
import type { GridApi } from "ag-grid-community";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import { AgDataGrid, type AgDataGridProps, type GridColumn } from "../../src/components/grid/AgDataGrid";
import { GridPanel } from "../../src/components/grid/GridPanel";
import { gridOptsKey } from "../../src/components/grid/grid-personalize";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { installMemoryLocalStorage, seedCurrentUser } from "./grid-personalize-test-env";
import { renderWithMantine, rerender, type Rendered } from "./mantine-test-utils";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

installMemoryLocalStorage();

const COLUMNS: GridColumn[] = [
  { key: "name", header: "이름", editable: true },
  { key: "qty", header: "수량", type: "number", editable: true },
  { key: "memo", header: "메모" },
];
const rows = () => [
  { id: 1, name: "가", qty: 1, memo: "m1" },
  { id: 2, name: "나", qty: 2, memo: "m2" },
  { id: 3, name: "다", qty: 3, memo: "m3" },
];

let r: Rendered | null = null;
let renderSpy: MockInstance;

const wait = (ms: number) =>
  act(async () => {
    await new Promise((res) => setTimeout(res, ms));
  });
const tid = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = (el: Element | null) => act(async () => void (el as HTMLElement).click());

function gridEl(props: Partial<AgDataGridProps> = {}) {
  return createElement(AgDataGrid, { columns: COLUMNS, rowKey: "id", data: rows(), columnSizing: "fixed", height: "auto", gridId: "g", ...props });
}
function page(child: ReactElement) {
  return createElement(TabPageContext.Provider, { value: { pageId: "scr-rm", serviceId: "", tabId: "t1" } }, child);
}
function panel(child: ReactElement) {
  return page(createElement(GridPanel, { title: "목록" }, child));
}
async function show(el: ReactElement) {
  if (r) await act(async () => rerender(r!, el));
  else await act(async () => void (r = renderWithMantine(el)));
  await wait(120);
}
async function remount(el: ReactElement) {
  await act(async () => r?.unmount());
  r = null;
  delete (globalThis as Record<string, unknown>).__dkOasisGridPersonalizeRegistry__;
  await show(el);
}
async function openMenu() {
  const target = tid("grid-settings-menu")!;
  if (target.getAttribute("aria-expanded") !== "true") {
    await click(target);
    await wait(60);
  }
}
const switchOn = () => (tid("grid-range-mode-switch") as HTMLInputElement).checked;
async function toggle() {
  await openMenu();
  await click(tid("grid-range-mode-item"));
  await wait(60);
}
function api(): GridApi {
  const seen: GridApi[] = [];
  for (const ctx of renderSpy.mock.contexts as Array<{ api?: GridApi }>) {
    if (ctx?.api && !seen.includes(ctx.api)) seen.push(ctx.api);
  }
  return seen.filter((a) => !a.isDestroyed())[0]!;
}
const cell = (rowIndex: number, colId: string) =>
  document.querySelector(`.ag-center-cols-container [row-index="${rowIndex}"] [col-id="${colId}"]`) as HTMLElement;
const rangeCells = () =>
  Array.from(document.querySelectorAll(".ag-center-cols-container .cm-grid-range-cell")).map(
    (el) => `${el.closest(".ag-row")!.getAttribute("row-index")}:${el.getAttribute("col-id")}`,
  );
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
async function mouse(el: HTMLElement, type: string) {
  await act(async () => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === "mouseup" ? 0 : 1 }));
  });
}
async function drag(from: [number, string], to: [number, string]) {
  await mouse(cell(...from), "mousedown");
  await mouse(cell(...to), "mousemove");
  await mouse(cell(...to), "mouseup");
  await wait(30);
}

beforeEach(async () => {
  localStorage.clear();
  renderSpy = vi.spyOn(AgGridReact.prototype, "render");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await seedCurrentUser("u1");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      throw new Error(`그리드가 요청을 보냈다: ${String(input)}`);
    }),
  );
});
afterEach(async () => {
  await act(async () => r?.unmount());
  r = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (globalThis as Record<string, unknown>).__dkOasisGridPersonalizeRegistry__;
});

describe("「엑셀식 복사·붙여넣기」 스위치", () => {
  it("기본은 꺼짐 — 셀 글자 고르기가 켜져 있고 끌어도 범위를 칠하지 않는다", async () => {
    await show(panel(gridEl()));
    await openMenu();
    expect(tid("grid-range-mode-item")!.getAttribute("aria-label")).toBe("엑셀식 복사·붙여넣기 꺼짐");
    expect(switchOn()).toBe(false);
    expect(textCopies()).toBe(true);
    await drag([0, "name"], [1, "qty"]);
    expect(rangeCells()).toEqual([]);
  });

  it("켜면 메뉴가 열린 채 스위치가 켜지고, 끌기가 범위 고르기가 되며 값이 저장된다 — 다시 열어도 켜져 있다", async () => {
    await show(panel(gridEl()));
    await toggle();
    expect(tid("grid-settings-dropdown")).not.toBeNull();
    expect(switchOn()).toBe(true);
    expect(textCopies()).toBe(false);
    await drag([0, "name"], [1, "qty"]);
    expect(rangeCells().sort()).toEqual(["0:name", "0:qty", "1:name", "1:qty"]);
    expect(JSON.parse(localStorage.getItem(gridOptsKey("u1", "scr-rm", "g"))!)).toMatchObject({ rangeMode: true });

    await remount(panel(gridEl()));
    await openMenu();
    expect(switchOn()).toBe(true);
    expect(textCopies()).toBe(false);
  });

  it("자동 설정 저장 값과 같은 키에 있어도 서로 지우지 않는다", async () => {
    await show(panel(gridEl()));
    await toggle();
    await click(tid("grid-autosave-item"));
    await wait(30);
    expect(JSON.parse(localStorage.getItem(gridOptsKey("u1", "scr-rm", "g"))!)).toEqual({ rangeMode: true, autoSave: false });
  });

  it("cellRangeClipboard 를 준 그리드는 켜진 채 시작하고, 끄면 칠한 범위를 지우고 셀 글자 고르기로 돌아간다", async () => {
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await drag([0, "name"], [1, "qty"]);
    expect(rangeCells()).toHaveLength(4);
    await toggle();
    expect(switchOn()).toBe(false);
    expect(rangeCells()).toEqual([]);
    expect(textCopies()).toBe(true);
    await drag([0, "name"], [1, "qty"]);
    expect(rangeCells()).toEqual([]);
  });

  it("개인화가 꺼진 그리드도 스위치가 있고 이번 화면에서만 기억한다(저장하지 않는다)", async () => {
    await show(panel(gridEl({ personalize: false })));
    await toggle();
    expect(switchOn()).toBe(true);
    expect(localStorage.getItem(gridOptsKey("u1", "scr-rm", "g"))).toBeNull();
  });

  it("켜고 꺼도 열 정의가 다시 들어가지 않아 사용자가 옮긴 컬럼 순서가 지켜진다", async () => {
    await show(panel(gridEl({ personalize: false })));
    await act(async () => void api().moveColumns(["memo"], 0));
    await wait(30);
    const order = () => api().getAllDisplayedColumns().map((c) => c.getColId());
    expect(order()).toEqual(["memo", "name", "qty"]);
    await toggle();
    expect(order()).toEqual(["memo", "name", "qty"]);
    await toggle();
    expect(order()).toEqual(["memo", "name", "qty"]);
  });

  it("켠 그리드에 붙여넣으면 onCellValuesChanged 가 없어도 칸마다 onCellValueChanged 가 온다", async () => {
    const changed: string[] = [];
    await show(panel(gridEl({ onCellValueChanged: (p) => changed.push(`${String(p.rowKey)}:${p.field}=${String(p.newValue)}`) })));
    await toggle();
    await act(async () => {
      cell(0, "name").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
      cell(0, "name").dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
      cell(0, "name").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await wait(30);
    await act(async () => {
      cell(0, "name").dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true }));
      const ev = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clipboardData", { value: { getData: () => "갑\t7\n을\t8", setData: () => undefined } });
      document.querySelector('[data-testid="grid-clipboard-sink"]')!.dispatchEvent(ev);
    });
    await wait(60);
    expect(changed.sort()).toEqual(["1:name=갑", "1:qty=7", "2:name=을", "2:qty=8"]);
  });
});

describe("칸 우클릭 메뉴 — 엑셀식 복사·붙여넣기가 켜진 그리드", () => {
  const rightClick = (el: HTMLElement) =>
    act(async () => {
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 50, clientY: 60 }));
    });
  const menuLabels = () =>
    [...tid("grid-cell-menu")!.querySelectorAll('[role="menuitem"], .mantine-Menu-divider')].map((el) =>
      el.getAttribute("role") === "menuitem" ? (el.querySelector(".mantine-Menu-itemLabel")?.textContent ?? "").trim() : "|",
    );

  it("꺼진 그리드(기본)는 브라우저 기본 메뉴를 막지 않고 칸 메뉴를 띄우지 않는다", async () => {
    await show(panel(gridEl()));
    const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    await act(async () => void cell(0, "name").dispatchEvent(ev));
    await wait(30);
    expect(ev.defaultPrevented).toBe(false);
    expect(tid("grid-cell-menu")).toBeNull();
  });

  it("켜진 그리드는 복사·붙여넣기·지우기·엑셀식 스위치·엑셀 출력을 띄우고, 범위 안 우클릭은 범위를 둔다", async () => {
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await drag([0, "name"], [1, "qty"]);
    await rightClick(cell(1, "qty"));
    await wait(60);
    expect(menuLabels()).toEqual(["복사", "헤더 포함 복사", "붙여넣기", "지우기", "|", "엑셀식 복사·붙여넣기", "엑셀 출력"]);
    expect(rangeCells()).toHaveLength(4);
  });

  it("메뉴가 열려 포커스가 그리드 밖으로 나가도(빈 포커스 알림) 범위를 지킨다", async () => {
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await drag([0, "name"], [1, "qty"]);
    await act(async () => api().clearFocusedCell());
    await wait(30);
    expect(rangeCells()).toHaveLength(4);
  });

  it("범위 안 우클릭으로 ag-grid 포커스가 그 칸으로 옮겨도 범위를 접지 않는다", async () => {
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await drag([0, "name"], [1, "qty"]);
    await act(async () => {
      cell(1, "qty").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 2, buttons: 2 }));
      api().setFocusedCell(1, "qty");
    });
    await rightClick(cell(1, "qty"));
    await wait(60);
    expect(rangeCells()).toHaveLength(4);
  });

  it("범위 밖 칸을 우클릭하면 그 칸 하나를 고르고, 편집 칸이 없는 그리드는 복사만 있다", async () => {
    await show(panel(gridEl({ cellRangeClipboard: true, columns: COLUMNS.map((c) => ({ ...c, editable: false })) })));
    await drag([0, "name"], [1, "qty"]);
    await rightClick(cell(2, "memo"));
    await wait(60);
    expect(rangeCells()).toEqual([]);
    expect(menuLabels()).toEqual(["복사", "헤더 포함 복사", "|", "엑셀식 복사·붙여넣기", "엑셀 출력"]);
  });

  it("[복사] 는 범위를 클립보드에 넣고 [붙여넣기] 는 클립보드 글을 범위 왼쪽 위부터 붙인다", async () => {
    const writeText = vi.fn(async () => undefined);
    const readText = vi.fn(async () => "갑\t7");
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText, readText } });
    const changed: string[] = [];
    await show(panel(gridEl({ cellRangeClipboard: true, onCellValueChanged: (p) => changed.push(`${String(p.rowKey)}:${p.field}=${String(p.newValue)}`) })));
    await drag([0, "name"], [1, "qty"]);
    await rightClick(cell(0, "name"));
    await wait(60);
    await click(tid("grid-cell-menu-copy"));
    await wait(30);
    expect(writeText).toHaveBeenCalledWith("가\t1\n나\t2");
    await drag([2, "name"], [2, "name"]);
    await rightClick(cell(2, "name"));
    await wait(60);
    await click(tid("grid-cell-menu-paste"));
    await wait(60);
    expect(changed.sort()).toEqual(["3:name=갑", "3:qty=7"]);
  });

  it("[헤더 포함 복사] 는 범위 열의 머리글 이름을 첫 행으로 더해 넣는다", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await drag([0, "name"], [1, "qty"]);
    await rightClick(cell(0, "name"));
    await wait(60);
    await click(tid("grid-cell-menu-copy-header"));
    await wait(30);
    expect(writeText).toHaveBeenCalledWith("이름\t수량\n가\t1\n나\t2");
    expect(tid("grid-cell-menu")).toBeNull();
  });

  it("클립보드를 읽을 수 없는 주소(보안 연결 아님)면 [붙여넣기] 를 비활성으로 두고 Ctrl+V 를 안내한다", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await rightClick(cell(0, "name"));
    await wait(60);
    const item = tid("grid-cell-menu-paste")!;
    expect(item.hasAttribute("disabled") || item.getAttribute("data-disabled") === "true").toBe(true);
    expect(item.getAttribute("title")).toContain("Ctrl+V");
  });

  it("[엑셀식 복사·붙여넣기] 를 누르면 끄고 메뉴를 닫는다", async () => {
    await show(panel(gridEl({ cellRangeClipboard: true })));
    await rightClick(cell(0, "name"));
    await wait(60);
    await click(tid("grid-cell-menu-range-mode"));
    await wait(60);
    expect(tid("grid-cell-menu")).toBeNull();
    expect(textCopies()).toBe(true);
  });
});
