/** @vitest-environment happy-dom */

// 「사용할 말」(D-170) — 분해 토큰 표에서 낱말을 고르면 그리드 편집 처리기를 거쳐 논리명·물리명·표시명이 바뀌는지 본다.
// 같은 용어 안에서 낱말만 바꾸면 물리명은 그대로, 동음이의어에서 다른 용어를 고르면 물리명이 바뀐다. 처리 칸은 표시만 한다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
}));

// 그리드는 그리지 않고 rowKey 별로 props 만 잡는다(목록 columnId · 토큰 seq · 시스템 __rowId).
vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grids[String(props.rowKey)] = props;
      return null;
    },
  };
});

import ColumnMngPage from "../../../pages/dma/columnMng/page";

import { RBAC_STORE_KEY, flush, installDomStorage, jsonResponse, typeInto } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

const COLUMN = { columnId: 7, columnName: "강종", physName: "STL_GRD", labelLong: "강종", domainId: null, required: false, defaultValue: "" };

const COMPARE = {
  direction: "FORWARD",
  input: "제품 유형 책임자",
  tokens: [
    {
      seq: 1, surface: "제품", status: "MATCHED", termId: 10, termName: "제품", senseNo: 1, engAbbr: "PRD", abbr: "PRD", word: "제품",
      candidates: [{ termId: 10, termName: "제품", senseNo: 1, engAbbr: "PRD", via: "NAME", synonyms: [] }],
    },
    {
      seq: 2, surface: "유형", status: "SYNONYM", termId: 318, termName: "구분", senseNo: 1, engAbbr: "TP", abbr: "TP", word: "유형",
      candidates: [{ termId: 318, termName: "구분", senseNo: 1, engAbbr: "TP", via: "SYNONYM", synonyms: ["유형", "종류", "타입"] }],
    },
    {
      seq: 3, surface: "책임자", status: "AMBIGUOUS", termId: 50, termName: "책임자", senseNo: 1, engAbbr: "RSP", abbr: "RSP", word: "책임자",
      candidates: [
        { termId: 50, termName: "책임자", senseNo: 1, engAbbr: "RSP", via: "NAME", synonyms: [] },
        { termId: 60, termName: "담당자", senseNo: 1, engAbbr: "CHR", via: "SYNONYM", synonyms: ["책임자"] },
      ],
    },
  ],
  logicalName: "제품 유형 책임자",
  physName: "PRD_TP_RSP",
  placeholder: false,
  labels: { labelLong: "제품 유형 책임자", labelMid: "제품유형책임자", labelShort: "유형책임자" },
  domains: [],
  recommendedDomainId: null,
  duplicates: [],
};

/** D-172 결정 13 — 「작업자 사번 코드」: 띄어 쓴 「작업자 사번」이 합성어 작업자사번 하나로 잡힌 분해 결과. */
const SPACED_COMPARE = {
  ...COMPARE,
  input: "작업자 사번 코드",
  tokens: [
    {
      seq: 1, surface: "작업자 사번", status: "MATCHED", termId: 77, termName: "작업자사번", senseNo: 1, engAbbr: "WK_UID", abbr: "WK_UID",
      word: "작업자 사번",
      candidates: [{ termId: 77, termName: "작업자사번", senseNo: 1, engAbbr: "WK_UID", via: "NAME", synonyms: [] }],
    },
    {
      seq: 2, surface: "코드", status: "MATCHED", termId: 5, termName: "코드", senseNo: 1, engAbbr: "CD", abbr: "CD", word: "코드",
      candidates: [{ termId: 5, termName: "코드", senseNo: 1, engAbbr: "CD", via: "NAME", synonyms: [] }],
    },
  ],
  logicalName: "작업자 사번 코드",
  physName: "WK_UID_CD",
  labels: { labelLong: "작업자 사번 코드", labelMid: "작업자사번코드", labelShort: "사번코드" },
};
let compareResult: unknown = COMPARE;

function el<T extends HTMLElement = HTMLInputElement>(testId: string): T {
  const found = container.querySelector(`[data-testid="${testId}"]`);
  expect(found, testId).toBeTruthy();
  const input = found!.matches("input, textarea, select") ? found : found!.querySelector("input, textarea, select");
  return (input ?? found) as T;
}

interface Col {
  key: string;
  editable?: boolean | ((row: Record<string, unknown>) => boolean);
  cellEditorOptionsGetter?: (row: Record<string, unknown>) => { value: string; label: string }[];
}

const tokenGrid = () => mocks.grids.seq!;
const column = (key: string) => (tokenGrid().columns as Col[]).find((c) => c.key === key)!;
const rowOf = (seq: number) => (tokenGrid().data as Record<string, unknown>[]).find((r) => r.seq === seq)!;
const editableAt = (key: string, seq: number) => {
  const e = column(key).editable;
  return typeof e === "function" ? e(rowOf(seq)) : !!e;
};

async function edit(seq: number, field: string, newValue: string) {
  await act(async () => {
    (tokenGrid().onCellValueChanged as (p: Record<string, unknown>) => void)({
      rowKey: seq, field, newValue, oldValue: rowOf(seq)[field], row: rowOf(seq),
    });
  });
  await flush();
}

async function decompose() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(ColumnMngPage)));
  });
  await flush();
  await flush();
  await act(async () => {
    (mocks.grids.columnId!.onRowClick as (row: Record<string, unknown>) => void)({ columnId: 7 });
  });
  await flush();
  await flush();
  await typeInto(el("gen-input"), "제품 유형 책임자");
  await act(async () => el<HTMLButtonElement>("gen-decompose").click());
  await flush();
  await flush();
}

describe("컬럼명 자동 생성 「사용할 말」(D-170)", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    compareResult = COMPARE;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const m = url.match(/\/oasis\/columnMng\/(\w+)/);
      if (m?.[1] === "search") return jsonResponse(ok({ list: [COLUMN], systems: [] }));
      if (m?.[1] === "view") return jsonResponse(ok({ column: COLUMN, systems: [], terms: [] }));
      if (m?.[1] === "compare") return jsonResponse(ok(compareResult));
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(async () => {
    await act(async () => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  it("고를 말이 둘 이상인 칸만 편집되고, 처리 칸은 편집되지 않는다", async () => {
    await decompose();
    expect([1, 2, 3].map((seq) => editableAt("WORD", seq))).toEqual([false, true, true]);
    expect([1, 2, 3].map((seq) => editableAt("ACTION", seq))).toEqual([false, false, false]);
    expect(column("WORD").cellEditorOptionsGetter!(rowOf(2)).map((o) => o.value)).toEqual([
      "318|구분", "318|유형", "318|종류", "318|타입",
    ]);
    expect(rowOf(2).WORD).toBe("318|유형");
  });

  it("같은 용어 안에서 말을 바꾸면 논리명·표시명만 바뀌고 물리명은 그대로다", async () => {
    await decompose();
    expect(el("gen-preview").textContent).toBe("PRD_TP_RSP");
    await edit(2, "WORD", "318|타입");
    expect(rowOf(2).WORD).toBe("318|타입");
    expect(el("gen-preview").textContent).toBe("PRD_TP_RSP");
    await act(async () => el<HTMLButtonElement>("gen-apply").click());
    await flush();
    expect(el("form-column-name").value).toBe("제품 타입 책임자");
    expect(el("form-phys-name").value).toBe("PRD_TP_RSP");
    expect(el("form-label-long").value).toBe("제품 타입 책임자");
  });

  it("동음이의어에서 다른 용어를 고르면 물리명이 바뀌고 입력한 말은 남는다", async () => {
    await decompose();
    await edit(3, "WORD", "60|책임자");
    expect(el("gen-preview").textContent).toBe("PRD_TP_CHR");
    await act(async () => el<HTMLButtonElement>("gen-apply").click());
    await flush();
    expect(el("form-column-name").value).toBe("제품 유형 책임자");
    expect(el("form-phys-name").value).toBe("PRD_TP_CHR");
    // 논리명이 서버 분해 결과와 같으면 서버 표시명을 그대로 쓴다
    expect(el("form-label-long").value).toBe("제품 유형 책임자");
  });

  it("띄어 쓴 합성어 토큰은 입력한 말을 「사용할 말」 지금 값으로 보이고, 적용하면 논리명은 입력 그대로·물리명은 합성어 약어다", async () => {
    compareResult = SPACED_COMPARE;
    await decompose();
    expect(rowOf(1).surface).toBe("작업자 사번");
    expect(rowOf(1).WORD).toBe("77|작업자 사번");
    expect(editableAt("WORD", 1)).toBe(true);
    expect(column("WORD").cellEditorOptionsGetter!(rowOf(1))).toEqual([
      { value: "77|작업자사번", label: "작업자사번 (대표)" },
      { value: "77|작업자 사번", label: "작업자 사번" },
    ]);
    expect(el("gen-preview").textContent).toBe("WK_UID_CD");
    await act(async () => el<HTMLButtonElement>("gen-apply").click());
    await flush();
    expect(el("form-column-name").value).toBe("작업자 사번 코드");
    expect(el("form-phys-name").value).toBe("WK_UID_CD");
  });

  it("처리 칸 값이 바뀌어도 용어를 바꾸지 않는다", async () => {
    await decompose();
    await edit(3, "ACTION", "60");
    expect(el("gen-preview").textContent).toBe("PRD_TP_RSP");
  });
});
