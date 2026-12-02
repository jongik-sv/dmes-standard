/** @vitest-environment happy-dom */
/**
 * 콤보 셀 편집기(`GridColumn.cellEditor: "combo"`, 2026-12-02) — 글자 입력 + 후보 목록.
 * 자유 입력·후보 거르기·↑↓·Enter·후보 누르기·편집을 연 키, 열 정의(편집기·후보·그리드 키 빼기)를 본다.
 * Escape(취소)와 칸 떠남(저장)은 그리드가 맡으므로 여기서는 「글자를 칠 때마다 onValueChange 로 넘긴다」만 본다.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ColDef } from "ag-grid-community";
import {
  ComboCellEditor,
  comboSuppressesKey,
  filterComboOptions,
  type ComboCellOption,
} from "../../src/components/grid/cell-editors";
import { buildColumnDefs } from "../../src/components/grid/column-defs";
import type { GridColumn } from "../../src/components/grid/grid-types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS: ComboCellOption[] = [
  { value: "1P", label: "1P · PLTCM" },
  { value: "82", label: "82 · 2CGL" },
  { value: "83", label: "83 · 3CGL" },
];

let host: HTMLDivElement;
let root: Root | null;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

function mount(props: { value?: unknown; eventKey?: string | null; options?: ComboCellOption[] } = {}) {
  const onValueChange = vi.fn();
  const stopEditing = vi.fn();
  act(() => {
    root!.render(createElement(ComboCellEditor, { value: "82", options: OPTIONS, ...props, onValueChange, stopEditing }));
  });
  const input = host.querySelector("input") as HTMLInputElement;
  return { input, onValueChange, stopEditing };
}

function listValues(): string[] {
  return [...document.querySelectorAll('[data-testid="grid-combo-list"] [role="option"]')].map((li) => (li as HTMLElement).dataset.value ?? "");
}

function activeValue(): string | null {
  const li = document.querySelector('[data-testid="grid-combo-list"] [aria-selected="true"]') as HTMLElement | null;
  return li?.dataset.value ?? null;
}

function type(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function key(input: HTMLInputElement, k: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  });
}

describe("ComboCellEditor", () => {
  it("열면 지금 값을 넘기고 후보 전부를 body 목록에 보이며 지금 값을 표시한다", () => {
    const { input, onValueChange } = mount();
    expect(input.value).toBe("82");
    expect(document.activeElement).toBe(input);
    expect(onValueChange).toHaveBeenCalledWith("82");
    expect(listValues()).toEqual(["1P", "82", "83"]);
    expect(activeValue()).toBe("82");
    expect(host.querySelector('[data-testid="grid-combo-list"]')).toBeNull(); // 셀 밖(body)에 띄운다
    expect(document.querySelector('[data-testid="grid-combo-list"] [data-value="82"]')?.textContent).toBe("82 · 2CGL");
  });

  it("글자를 치면 값·라벨로 후보를 거르고 친 글자를 바로 넘긴다 — Enter 는 목록에 없는 글자도 저장한다", () => {
    const { input, onValueChange, stopEditing } = mount();
    type(input, "cgl");
    expect(listValues()).toEqual(["82", "83"]);
    expect(activeValue()).toBeNull();
    type(input, "ZZ");
    expect(onValueChange).toHaveBeenLastCalledWith("ZZ");
    expect(listValues()).toEqual([]);
    key(input, "Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("ZZ");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });

  it("↑·↓ 로 후보를 옮기고 Enter 로 그 후보의 값을 저장한다", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "" });
    type(input, "8");
    key(input, "ArrowDown");
    expect(activeValue()).toBe("82");
    key(input, "ArrowDown");
    key(input, "ArrowDown"); // 끝에서 멈춘다
    expect(activeValue()).toBe("83");
    key(input, "ArrowUp");
    expect(activeValue()).toBe("82");
    key(input, "Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("82");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });

  it("후보를 누르면 바로 저장하고 편집을 끝낸다 — 누를 때 입력 칸 포커스를 뺏지 않는다", () => {
    const { input, onValueChange, stopEditing } = mount();
    const li = document.querySelector('[data-testid="grid-combo-list"] [data-value="1P"]') as HTMLElement;
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    act(() => {
      li.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    act(() => {
      li.click();
    });
    expect(onValueChange).toHaveBeenLastCalledWith("1P");
    expect(stopEditing).toHaveBeenCalledTimes(1);
    expect(input).toBeDefined();
  });

  it("글자 키로 열면 그 글자로 시작해 거르고, Backspace 로 열면 비운다", () => {
    const a = mount({ eventKey: "3" });
    expect(a.input.value).toBe("3");
    expect(a.onValueChange).toHaveBeenCalledWith("3");
    expect(listValues()).toEqual(["83"]);
    act(() => root!.unmount());
    root = createRoot(host);
    const b = mount({ eventKey: "Backspace" });
    expect(b.input.value).toBe("");
    expect(b.onValueChange).toHaveBeenCalledWith("");
  });

  it("후보가 없으면 목록을 띄우지 않는다(글자 입력만)", () => {
    mount({ options: [] });
    expect(document.querySelector('[data-testid="grid-combo-list"]')).toBeNull();
  });
});

describe("combo 열 정의", () => {
  const base = { sortable: true, columnSizing: "fixed" as const, shouldAutoSizeColumns: false };
  const params = (data: Record<string, unknown>) => ({ data });

  it("행별 후보(cellEditorOptionsGetter)를 편집기에 넘기고 셀 표시 라벨(refData)은 두지 않는다", () => {
    const cols: GridColumn[] = [
      { key: "code", header: "코드", editable: true, cellEditor: "combo", cellEditorOptionsGetter: (row) => (row.k === 1 ? OPTIONS : []) },
    ];
    const def = buildColumnDefs(cols, base)[0] as ColDef;
    expect(def.cellEditor).toBe(ComboCellEditor);
    expect(def.refData).toBeUndefined();
    const getParams = def.cellEditorParams as (p: unknown) => { options: ComboCellOption[] };
    expect(getParams(params({ k: 1 })).options).toEqual(OPTIONS);
    expect(getParams(params({ k: 2 })).options).toEqual([]);
    expect(def.suppressKeyboardEvent).toBe(comboSuppressesKey);
  });

  it("행별 후보가 없으면 cellEditorValues + cellEditorValueLabels 로 만든다", () => {
    const cols: GridColumn[] = [
      { key: "code", header: "코드", editable: true, cellEditor: "combo", cellEditorValues: ["A", "B"], cellEditorValueLabels: { A: "가" } },
    ];
    const def = buildColumnDefs(cols, base)[0] as ColDef;
    const getParams = def.cellEditorParams as (p: unknown) => { options: ComboCellOption[] };
    expect(getParams(params({})).options).toEqual([
      { value: "A", label: "가" },
      { value: "B", label: "B" },
    ]);
  });

  it("다른 편집기 열에는 키 빼기를 달지 않는다", () => {
    const cols: GridColumn[] = [
      { key: "a", header: "A", editable: true, cellEditor: "select", cellEditorValues: ["x"] },
      { key: "b", header: "B", editable: true },
    ];
    const defs = buildColumnDefs(cols, base) as ColDef[];
    expect(defs.map((d) => d.suppressKeyboardEvent)).toEqual([undefined, undefined]);
  });

  it("편집 중 ↑·↓·Enter 만 그리드에서 뺀다", () => {
    const ev = (k: string) => new KeyboardEvent("keydown", { key: k });
    expect(comboSuppressesKey({ editing: true, event: ev("ArrowDown") })).toBe(true);
    expect(comboSuppressesKey({ editing: true, event: ev("ArrowUp") })).toBe(true);
    expect(comboSuppressesKey({ editing: true, event: ev("Enter") })).toBe(true);
    expect(comboSuppressesKey({ editing: true, event: ev("Escape") })).toBe(false);
    expect(comboSuppressesKey({ editing: true, event: ev("Tab") })).toBe(false);
    expect(comboSuppressesKey({ editing: false, event: ev("Enter") })).toBe(false);
  });
});

describe("filterComboOptions", () => {
  it("빈 글자는 전부, 그 밖은 값·라벨 어느 쪽에든 든 것(대소문자 무시)", () => {
    expect(filterComboOptions(OPTIONS, " ").map((o) => o.value)).toEqual(["1P", "82", "83"]);
    expect(filterComboOptions(OPTIONS, "p").map((o) => o.value)).toEqual(["1P"]);
    expect(filterComboOptions(OPTIONS, "3c").map((o) => o.value)).toEqual(["83"]);
  });
});
