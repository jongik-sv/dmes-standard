/** @vitest-environment happy-dom */
/**
 * 콤보 셀 편집기(`GridColumn.cellEditor: "combo"`, 2026-12-02) — 글자 입력 + 후보 목록.
 * 자유 입력·후보 거르기·↑↓·Enter·후보 누르기·편집을 연 키, 열 정의(편집기·후보·그리드 키 빼기)를 본다.
 * Escape(취소)와 칸 떠남(저장)은 그리드가 맡으므로 여기서는 「글자를 칠 때마다 onValueChange 로 넘긴다」만 본다.
 */
import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ColDef } from "ag-grid-community";
import {
  ComboCellEditor,
  comboSuppressesKey,
  filterComboOptions,
  splitComboTokens,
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

function mount(props: { value?: unknown; eventKey?: string | null; options?: ComboCellOption[]; tokens?: boolean; strict?: boolean } = {}) {
  const onValueChange = vi.fn();
  const stopEditing = vi.fn();
  const { strict, ...rest } = props;
  act(() => {
    const editor = createElement(ComboCellEditor, { value: "82", options: OPTIONS, ...rest, onValueChange, stopEditing });
    root!.render(strict ? createElement(StrictMode, null, editor) : editor);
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
    expect(activeValue()).toBe("82"); // 걸러진 맨 위를 미리 고른다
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
    expect(activeValue()).toBe("82"); // 맨 위를 미리 고른다
    key(input, "ArrowDown");
    expect(activeValue()).toBe("83");
    key(input, "ArrowDown"); // 끝에서 멈춘다
    expect(activeValue()).toBe("83");
    key(input, "ArrowUp");
    expect(activeValue()).toBe("82");
    key(input, "Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("82");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });

  it("글자를 쳐 거른 뒤 Enter 는 맨 위 후보를 저장한다 — 친 글자와 값이 똑같은 후보가 있으면 그것(2026-12-02 사용자)", () => {
    const first = mount({ value: "" });
    type(first.input, "cgl");
    key(first.input, "Enter");
    expect(first.onValueChange).toHaveBeenLastCalledWith("82");
    act(() => root?.unmount());
    root = createRoot(host);
    const exact = mount({ value: "", options: [{ value: "KS-3-CGCH-Z12", label: "KS-3-CGCH-Z12 · Z12" }, { value: "KS-3-CGCH", label: "KS-3-CGCH · 기본" }] });
    type(exact.input, "ks-3-cgch");
    expect(activeValue()).toBe("KS-3-CGCH");
    key(exact.input, "Enter");
    expect(exact.onValueChange).toHaveBeenLastCalledWith("KS-3-CGCH");
  });

  it("Tab 은 Enter 와 같다 — 맨 위 후보를 저장하고 편집을 끝낸다(2026-12-02 사용자)", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "" });
    type(input, "cgl");
    key(input, "Tab");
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

describe("ComboCellEditor — 여러 값 칸(tokens) = 칩(2026-12-02 사용자)", () => {
  const CODES: ComboCellOption[] = [
    { value: "A", label: "A · 가" },
    { value: "B", label: "B · 나" },
    { value: "CC", label: "CC · 다" },
    { value: "CD", label: "CD · 라" },
  ];
  const chips = () => [...document.querySelectorAll('[data-testid="grid-combo-chips"] [data-chip]')].map((c) => (c as HTMLElement).dataset.chip);
  const removeChip = (v: string) =>
    act(() => {
      (document.querySelector(`[data-testid="grid-combo-chips"] [data-chip="${v}"] button`) as HTMLButtonElement).click();
    });

  it("열면 지금 값을 칩으로 보이고 입력 칸은 비운다 — 이미 고른 값은 목록에서 뺀다", () => {
    const { input, onValueChange } = mount({ value: "A, B", options: CODES, tokens: true });
    expect(chips()).toEqual(["A", "B"]);
    expect(input.value).toBe("");
    expect(onValueChange).toHaveBeenCalledWith("A, B");
    expect(listValues()).toEqual(["CC", "CD"]);
  });

  it("글자로 거르고 후보를 누르면 칩이 하나 늘고 편집은 이어 간다", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "A", options: CODES, tokens: true });
    type(input, "c");
    expect(listValues()).toEqual(["CC", "CD"]);
    expect(activeValue()).toBe("CC");
    act(() => {
      (document.querySelector('[data-testid="grid-combo-list"] [data-value="CD"]') as HTMLElement).click();
    });
    expect(chips()).toEqual(["A", "CD"]);
    expect(input.value).toBe("");
    expect(onValueChange).toHaveBeenLastCalledWith("A, CD");
    expect(stopEditing).not.toHaveBeenCalled();
    expect(listValues()).toEqual(["B", "CC"]);
  });

  it("칩의 × 를 누르면 그 값 하나만 빠지고 편집은 이어 간다", () => {
    const { onValueChange, stopEditing } = mount({ value: "A, B, CC", options: CODES, tokens: true });
    removeChip("B");
    expect(chips()).toEqual(["A", "CC"]);
    expect(onValueChange).toHaveBeenLastCalledWith("A, CC");
    expect(stopEditing).not.toHaveBeenCalled();
    expect(listValues()).toEqual(["B", "CD"]);
  });

  it("입력 칸이 빈 채로 Backspace 를 누르면 마지막 칩이 빠진다", () => {
    const { input, onValueChange } = mount({ value: "A, B", options: CODES, tokens: true });
    key(input, "Backspace");
    expect(chips()).toEqual(["A"]);
    expect(onValueChange).toHaveBeenLastCalledWith("A");
  });

  it("글자를 친 채 Enter·Tab 은 맨 위 후보를 칩으로 넣고 편집을 이어 간다 — 빈 입력 칸에서 한 번 더 누르면 저장해 끝낸다", () => {
    const enter = mount({ value: "A", options: CODES, tokens: true });
    type(enter.input, "c");
    key(enter.input, "Enter");
    expect(chips()).toEqual(["A", "CC"]);
    expect(enter.input.value).toBe("");
    expect(enter.onValueChange).toHaveBeenLastCalledWith("A, CC");
    expect(enter.stopEditing).not.toHaveBeenCalled();
    key(enter.input, "Enter");
    expect(enter.onValueChange).toHaveBeenLastCalledWith("A, CC");
    expect(enter.stopEditing).toHaveBeenCalledTimes(1);
    act(() => root?.unmount());
    root = createRoot(host);
    const tab = mount({ value: "", options: CODES, tokens: true });
    type(tab.input, "cd");
    key(tab.input, "Tab");
    expect(chips()).toEqual(["CD"]);
    expect(tab.stopEditing).not.toHaveBeenCalled();
    key(tab.input, "Tab");
    expect(tab.onValueChange).toHaveBeenLastCalledWith("CD");
    expect(tab.stopEditing).toHaveBeenCalledTimes(1);
  });

  it("입력 칸이 비면 Enter 는 칩 그대로 저장한다 — ↓ 로 고른 후보가 있으면 그것을 칩으로 넣고 이어 간다", () => {
    const plain = mount({ value: "A, B", options: CODES, tokens: true });
    key(plain.input, "Enter");
    expect(plain.onValueChange).toHaveBeenLastCalledWith("A, B");
    expect(plain.stopEditing).toHaveBeenCalledTimes(1);
    act(() => root?.unmount());
    root = createRoot(host);
    const arrowed = mount({ value: "A", options: CODES, tokens: true });
    key(arrowed.input, "ArrowDown");
    key(arrowed.input, "ArrowDown");
    key(arrowed.input, "Enter");
    expect(chips()).toEqual(["A", "CC"]);
    expect(arrowed.onValueChange).toHaveBeenLastCalledWith("A, CC");
    expect(arrowed.stopEditing).not.toHaveBeenCalled();
  });

  it("쉼표를 치면 맨 위 후보(없으면 친 글자)를 칩으로 넣고 이어 간다 — 목록 밖 값도 칩이 된다", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "", options: CODES, tokens: true });
    type(input, "b");
    key(input, ",");
    type(input, "ZZ");
    key(input, ",");
    expect(chips()).toEqual(["B", "ZZ"]);
    expect(input.value).toBe("");
    expect(onValueChange).toHaveBeenLastCalledWith("B, ZZ");
    expect(stopEditing).not.toHaveBeenCalled();
  });

  it("쉼표가 든 글자를 붙여 넣으면 앞 조각은 칩이 되고 마지막 조각은 입력 칸에 남는다", () => {
    const { input, onValueChange } = mount({ value: "A", options: CODES, tokens: true });
    type(input, "X, Y, z");
    expect(chips()).toEqual(["A", "X", "Y"]);
    expect(input.value).toBe("z");
    expect(onValueChange).toHaveBeenLastCalledWith("A, X, Y, z"); // 칸을 떠나면 친 글자까지 저장
  });

  it("글자 키로 열면 칩은 두고 그 글자부터 적는다, Backspace·Delete 로 열면 칩을 다 비운다", () => {
    const typed = mount({ value: "A", options: CODES, tokens: true, eventKey: "c" });
    expect(chips()).toEqual(["A"]);
    expect(typed.input.value).toBe("c");
    act(() => root?.unmount());
    root = createRoot(host);
    mount({ value: "A, B", options: CODES, tokens: true, eventKey: "Backspace" });
    expect(chips()).toEqual([]);
  });

  it("후보를 누른 뒤 포인터가 목록 위에 남아도 Enter 는 그 후보를 덧붙이지 않는다(마우스 올림 = 색만)", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "", options: CODES, tokens: true });
    act(() => {
      (document.querySelector('[data-testid="grid-combo-list"] [data-value="CC"]') as HTMLElement).click();
    });
    const under = document.querySelector('[data-testid="grid-combo-list"] [role="option"]') as HTMLElement;
    act(() => {
      under.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      under.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
    });
    expect(activeValue()).toBeNull();
    key(input, "Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("CC");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });

  it("목록은 ag-custom-component-popup 표시를 단다 — 칸 위에 띄운 편집기가 목록 누름을 「밖 누름」으로 보고 닫히지 않게", () => {
    mount({ value: "", options: CODES, tokens: true });
    expect(document.querySelector('[data-testid="grid-combo-list"]')!.classList.contains("ag-custom-component-popup")).toBe(true);
  });

  it("splitComboTokens — 앞 조각(빈 조각 뺌)과 마지막 조각", () => {
    expect(splitComboTokens("A, B, c")).toEqual({ done: ["A", "B"], last: "c" });
    expect(splitComboTokens("A,,B, ")).toEqual({ done: ["A", "B"], last: "" });
    expect(splitComboTokens("")).toEqual({ done: [], last: "" });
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
    expect(getParams(params({ k: 1 }))).toMatchObject({ tokens: false });
  });

  it("cellEditorComboTokens 함수는 편집을 열 때 그 행으로 쉼표 목록 여부를 정한다", () => {
    const cols: GridColumn[] = [
      { key: "code", header: "코드", editable: true, cellEditor: "combo", cellEditorOptionsGetter: () => OPTIONS, cellEditorComboTokens: (row) => row.op === "IN" },
    ];
    const def = buildColumnDefs(cols, base)[0] as ColDef;
    const getParams = def.cellEditorParams as (p: unknown) => { tokens: boolean };
    expect(getParams(params({ op: "IN" })).tokens).toBe(true);
    expect(getParams(params({ op: "EQ" })).tokens).toBe(false);
    // 여러 값(칩) 행은 칸 위에 띄운다(popup) — 좁은 칸에서도 칩이 다 보이게. 한 값 행은 칸 안 편집기 그대로.
    const select = def.cellEditorSelector as (p: unknown) => { popup?: boolean; params: { tokens: boolean } } | undefined;
    expect(select(params({ op: "IN" }))).toMatchObject({ popup: true, params: { tokens: true } });
    expect(select(params({ op: "EQ" }))).toBeUndefined();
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

  it("편집 중 ↑·↓·Enter·Tab 만 그리드에서 뺀다", () => {
    const ev = (k: string) => new KeyboardEvent("keydown", { key: k });
    expect(comboSuppressesKey({ editing: true, event: ev("ArrowDown") })).toBe(true);
    expect(comboSuppressesKey({ editing: true, event: ev("ArrowUp") })).toBe(true);
    expect(comboSuppressesKey({ editing: true, event: ev("Enter") })).toBe(true);
    expect(comboSuppressesKey({ editing: true, event: ev("Escape") })).toBe(false);
    expect(comboSuppressesKey({ editing: true, event: ev("Tab") })).toBe(true); // Tab = Enter(2026-12-02)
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

// next dev 는 StrictMode 라 효과를 붙였다 뗐다 다시 붙인다 — 뗄 때 켠 「끝남」 표시가 남으면 저장(후보 누름·Enter)이 모두 무시됐다(2026-12-02 사용자, 5100).
describe("ComboCellEditor — StrictMode(개발 서버)", () => {
  const CODES: ComboCellOption[] = [
    { value: "A", label: "A · 가" },
    { value: "B", label: "B · 나" },
  ];
  it("한 값 칸 — 후보를 누르면 저장해 끝낸다", () => {
    const { onValueChange, stopEditing } = mount({ value: "", options: CODES, strict: true });
    act(() => {
      (document.querySelector('[data-testid="grid-combo-list"] [data-value="B"]') as HTMLElement).click();
    });
    expect(onValueChange).toHaveBeenLastCalledWith("B");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });
  it("한 값 칸 — 글자 + Enter 는 맨 위 후보를 저장해 끝낸다", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "", options: CODES, strict: true });
    type(input, "a");
    key(input, "Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("A");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });
  it("칩 칸 — 빈 입력 칸 Enter 는 칩 그대로 저장해 끝낸다", () => {
    const { input, onValueChange, stopEditing } = mount({ value: "A", options: CODES, tokens: true, strict: true });
    key(input, "Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("A");
    expect(stopEditing).toHaveBeenCalledTimes(1);
  });
});
