/** @vitest-environment happy-dom */

// lgcColMng 화면 — 첫 조회(autoSearch)로 목록·머리 건수가 채워지고, 행을 누르면 관련 테이블·상세를 부르고,
// 탭 ②·③ 은 다음 단계 안내와 비활성 단추만 보인다. 그리드는 그리지 않고 props 만 잡는다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grids[String(props.gridId)] = props;
      return null;
    },
  };
});

import LgcColMngPage from "../../../pages/dma/lgcColMng/page";

import { RBAC_STORE_KEY, findButton, flush, installDomStorage, jsonResponse, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const calls: Array<{ action: string; params: Record<string, unknown> }> = [];

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

const ROW = {
  columnName: "COIL_ID",
  procStat: "TERM_WAIT",
  statMixed: true,
  tableCnt: 3,
  cmtCnt: 2,
  dispCmt: "코일 ID",
  comments: "코일ID",
  dataType: "VARCHAR2(20)",
  propPhys: "COIL_ID",
  placeholder: false,
  physCnt: 1,
  dictStat: "EXISTS",
};

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(LgcColMngPage)));
  });
  for (let i = 0; i < 4; i += 1) await flush();
}

describe("LgcColMngPage", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        calls.push({ action: m[1], params: body.params ?? {} });
        if (m[1] === "search")
          return jsonResponse(
            ok({
              rows: [ROW],
              totalCount: 1,
              statusCounts: { NEW: 5, TERM_WAIT: 1, MIXED: 1 },
              tblGroups: [{ group: "M47", count: 10 }],
              load: { loadId: 3, fileName: "cols.xlsx" },
            }),
          );
        if (m[1] === "tables")
          return jsonResponse(ok({ rows: [{ lgcColId: 11, owner: "MESAPUSER", tableName: "TB_A", procStat: "TERM_WAIT", cmtDiff: true }] }));
        if (m[1] === "view")
          return jsonResponse(
            ok({
              columnName: "COIL_ID",
              comments: "코일ID",
              cleanCmt: "코일 ID",
              procStat: "TERM_WAIT",
              tokens: [
                { text: "코일", kind: "TERM", abbr: "COIL" },
                { text: "약품", kind: "CAND", abbr: null, candStat: "NEW" },
              ],
              nextStep: "용어 대상 약품 등록 뒤 다시 분해",
              lgcColIds: [11],
            }),
          );
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  it("첫 조회 — 0쪽 200행, 목록·머리 회차·상태 건수", async () => {
    await render();
    const search = calls.find((c) => c.action === "search");
    expect(search?.params).toEqual({ page: 0, size: 200 });
    expect(mocks.grids.legacyList.data).toEqual([ROW]);
    const head = container.querySelector('[data-testid="lgc-head"]')!;
    expect(visibleText(head)).toContain("적재 회차 3 · cols.xlsx");
    expect(visibleText(head)).toContain("미처리 5");
    expect(visibleText(head)).toContain("용어 대기 1");
  });

  it("행을 누르면 관련 테이블·상세를 부르고 다음 할 일·칩을 보인다", async () => {
    await render();
    await act(async () => {
      (mocks.grids.legacyList.onRowClick as (r: Record<string, unknown>) => void)(ROW);
    });
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "tables")?.params).toEqual({ columnName: "COIL_ID", filter: "ALL" });
    expect(calls.find((c) => c.action === "view")?.params).toEqual({ columnName: "COIL_ID" });
    expect(mocks.grids.legacyTables.data).toHaveLength(1);
    expect((mocks.grids.legacyTables.data as Record<string, unknown>[])[0].checks).toBe("설명 다름");
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-next"]')!)).toBe("용어 대상 약품 등록 뒤 다시 분해");
    const chips = visibleText(container.querySelector('[data-testid="lgc-detail-chips"]')!);
    expect(chips).toContain("코일 COIL");
    expect(chips).toContain("약품 ***");
  });

  it("탭 ② 는 다음 단계 안내와 비활성 단추", async () => {
    await render();
    const tab = [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent?.includes("용어 대상·내용 유추"));
    expect(tab).toBeTruthy();
    await act(async () => {
      (tab as HTMLElement).click();
    });
    await flush();
    expect(container.querySelector('[data-testid="lgc-cand-next-phase"]')).not.toBeNull();
    expect(findButton(container, "확인 저장").disabled).toBe(true);
    // 탭 ① 단추는 보이지 않는다.
    expect([...container.querySelectorAll("button")].some((b) => b.textContent?.trim() === "엑셀 올리기")).toBe(false);
  });
});
