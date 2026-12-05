/** @vitest-environment happy-dom */

// 13g 고침 1-3 — 코드 그리드에 칸 편집 둘이 한 틱에 오면(AI·프로그램 setter) 둘 다 남는다. 화면 배선(onCellValueChanged)까지 본다.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({ grid: { current: null as Record<string, unknown> | null } }));

vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      if (props.gridId === "codeItems") mocks.grid.current = props;
      return null;
    },
  };
});

import CodeItemEditPage from "../../../pages/dmc/codeItemEdit/page";
import type { ServerRow } from "../../../pages/dmc/codeItemEdit/grid-state";

const RBAC_STORE_KEY = "__dkOasisButtonRbacStore__";
const originalFetch = globalThis.fetch;
let container: HTMLDivElement;
let root: Root | null = null;

function row(code: string): ServerRow {
  return {
    code, name: `${code} 이름`, alterName: null, seq: 1, description: null, fromVer: "1.000", toVer: "9999.000",
    lvl1: null, lvl2: null, lvl3: null, lvl4: null, lvl5: null,
    attr01: null, attr02: null, attr03: null, attr04: null, attr05: null,
    attr06: null, attr07: null, attr08: null, attr09: null, attr10: null,
    change: "NONE", prev: null, tableCategories: [], patchBlocked: false,
  };
}

const header = { maruCodeId: "STEEL", maruCodeName: "강종", sourceKind: "MDM", status: "INUSE", lvlCnt: 1 };
const versions = [{ ver: "1.000", display: "v1.000", status: "DRAFT", verKind: "MAJOR", ownerId: "kim", applyFrom: null, applyTo: null }];
const selected = { ver: "1.000", display: "v1.000", status: "DRAFT", ownerId: "kim", rowVersion: 4, warning: null };

beforeEach(() => {
  mocks.grid.current = null;
  delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} });
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
    const u = String(url);
    const ok = (result: unknown) => new Response(JSON.stringify({ meta: { success: true }, data: { result } }), { status: 200 });
    if (u.includes("/oasis/codeItemEdit/search")) return ok({ codes: [header] });
    if (u.includes("/oasis/codeItemEdit/view")) {
      return ok({ header, versions, selected: { ...selected, editable: true, patchable: false },
        rows: [row("A"), row("B")], closed: [], closedCateItems: [], categories: [] });
    }
    if (u.includes("/oasis/codeCateEdit/view")) {
      return ok({ header, versions, selected: { ...selected, editable: true }, categories: [], items: [], cateItems: [] });
    }
    if (u.includes("/oasis/codeItemEdit/validate")) return ok({ issues: [], cateIssues: [] });
    if (u.includes("/api/auth/me")) return new Response(JSON.stringify({ user: { id: "tester" } }), { status: 200 });
    if (u.includes("/api/mcm/oasis/secUser/myButtonEndpoints")) {
      return new Response(JSON.stringify({ grids: { buttons: { rows: [{ objId: "*", action: "*" }] } } }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  globalThis.fetch = originalFetch;
  vi.unstubAllGlobals();
  delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

describe("코드 그리드 — 같은 틱에 칸 편집 둘", () => {
  it("두 행의 칸을 한꺼번에 고치면 둘 다 남는다", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(CodeItemEditPage))));
    await settle();
    const input = container.querySelector('[data-testid="code-pick-keyword"]') as HTMLInputElement;
    await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await settle();
    await act(async () => (container.querySelector('[data-testid="code-pick-STEEL"]') as HTMLButtonElement).click());
    await settle();
    expect(mocks.grid.current).not.toBeNull();
    const change = mocks.grid.current!.onCellValueChanged as (p: Record<string, unknown>) => void;
    await act(async () => {
      change({ rowKey: "A", field: "description", newValue: "첫째" });
      change({ rowKey: "B", field: "description", newValue: "둘째" });
    });
    const data = mocks.grid.current!.data as Array<Record<string, unknown>>;
    expect(data.map((r) => [r.code, r.description])).toEqual([["A", "첫째"], ["B", "둘째"]]);
  });
});
