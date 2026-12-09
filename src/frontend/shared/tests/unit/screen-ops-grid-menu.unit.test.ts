/** @vitest-environment happy-dom */

// 그리드 설정 메뉴 명령이 화면 조작 등록소에서 사람이 누른 것과 같이 되는지.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgDataGrid, GridPanel } from "../../src/components/grid";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const excel = vi.hoisted(() => vi.fn());
vi.mock("../../src/utils/libExcel", async (orig) => ({ ...(await orig<object>()), exportToExcel: excel }));
const work = vi.hoisted(() => vi.fn());
// 엑셀 작업 지시서 — 파일은 실제로 만들되(검사·집계까지) 브라우저 내려받기만 뺀다.
vi.mock("../../src/utils/excel-work", async (orig) => {
  const m = await orig<typeof import("../../src/utils/excel-work")>();
  return {
    ...m,
    exportExcelWork: async (input: Parameters<typeof m.buildExcelWork>[0]) => {
      work(input);
      const b = await m.buildExcelWork(input);
      return b.ok ? b.result : b;
    },
  };
});

const COLS = [
  { key: "ID", header: "번호" },
  { key: "NAME", header: "이름" },
  { key: "QTY", header: "수량", type: "number" as const },
];
const ROWS = [
  { ID: "1", NAME: "가", QTY: 10 },
  { ID: "2", NAME: "나", QTY: 20 },
  { ID: "3", NAME: "다", QTY: 30 },
];
let root: Root;
let box: HTMLDivElement;
let paged = false;
const session = () => createScreenSession(() => screenOpsStore.get("gm"));
const run = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

beforeEach(async () => {
  excel.mockReset();
  work.mockReset();
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => render());
  await run(() => new Promise((r) => setTimeout(r, 400)));
});
const render = () =>
    root.render(
      h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "x:y", serviceId: "", tabId: "gm" } }, h(GridPanel, { title: "목록", serverPaged: paged } as never, h(AgDataGrid, { columns: COLS, data: ROWS, rowKey: "ID" } as never)))),
    );

afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

describe("그리드 설정 메뉴", () => {
  it("쓸 수 있는 명령과 상태를 알린다", () => {
    const g = session().describe()?.grids[0];
    expect(g?.menu?.items).toEqual(expect.arrayContaining(["excel", "hideColumns", "pinLeft", "quickFilter", "columnFilter", "rangeMode", "reset"]));
    expect(g?.menu).toMatchObject({ filters: [], rangeMode: false });
  });

  it("쪽으로 나눠 받는 목록은 지금 쪽만임을 알린다", async () => {
    expect(await run(() => session().gridMenu("main", "fitColumns"))).not.toHaveProperty("thisPageOnly");
    paged = true;
    await act(async () => render());
    expect(await run(() => session().gridMenu("main", "fitColumns"))).toMatchObject({ thisPageOnly: true });
    paged = false;
  });

  it("열을 숨기고 보이고 고정하며, 다 숨기거나 없는 열은 거절한다", async () => {
    const s = session();
    expect(await run(() => s.gridMenu("main", "hideColumns", ["NAME"]))).toMatchObject({ hidden: ["NAME"], shown: ["ID", "QTY"] });
    expect(await run(() => s.gridMenu("main", "showColumns", "NAME"))).toMatchObject({ hidden: [] });
    await run(() => s.gridMenu("main", "pinLeft", ["QTY"]));
    expect(s.describe()?.grids[0].columns.find((c) => c.key === "QTY")?.pinned).toBe("left");
    await expect(run(() => s.gridMenu("main", "hideColumns", ["ID", "NAME", "QTY"]))).rejects.toThrow("모든 열");
    await expect(run(() => s.gridMenu("main", "hideColumns", ["NO"]))).rejects.toThrow("없는 열");
    await expect(run(() => s.gridMenu("main", "deleteAll"))).rejects.toThrow("쓸 수 있는 명령");
  });

  it("검색어를 걸면 검색 칸 글자도 바뀌고, 필터를 지우면 비운다", async () => {
    const s = session();
    expect(await run(() => s.gridMenu("main", "quickFilter", "나"))).toMatchObject({ rowCount: 1, filters: ["검색어 나"] });
    const input = () => box.querySelector<HTMLInputElement>('[data-testid="grid-quick-filter-input"]');
    expect(input()?.value).toBe("나");
    expect(await run(() => s.gridMenu("main", "clearFilters"))).toMatchObject({ rowCount: 3, filters: [] });
    expect(input()?.value).toBe("");
  });

  it("칸별 조건을 걸고, 내보내기는 걸린 조건대로 한다", async () => {
    const s = session();
    const r = await run(() => s.gridMenu("main", "columnFilter", { column: "QTY", op: "greaterThan", value: 10 }));
    expect(r).toMatchObject({ rowCount: 2, filterRow: true });
    await run(() => s.gridMenu("main", "excel"));
    expect(excel).toHaveBeenCalledTimes(1);
    expect(excel.mock.calls[0][0]).toHaveLength(2);
    await expect(run(() => s.gridMenu("main", "columnFilter", { column: "QTY", op: "like", value: 1 }))).rejects.toThrow("쓸 수 있는 비교");
  });

  it("엑셀 작업 지시서를 주면 피벗·합계 행을 넣은 파일을 만들고 요약을 돌려준다", async () => {
    const s = session();
    const r = await run(() => s.gridMenu("main", "excel", { totalRow: true, pivots: [{ rows: ["NAME"], values: [{ column: "QTY" }] }] }));
    expect(excel).not.toHaveBeenCalled();
    expect(work).toHaveBeenCalledTimes(1);
    const input = work.mock.calls[0][0] as { columns: { key: string; number?: boolean }[]; rows: unknown[] };
    expect(input.rows).toHaveLength(3);
    expect(input.columns.find((c) => c.key === "QTY")?.number).toBe(true);
    expect(r.work).toMatchObject({ rows: 3, totalRow: true, pivots: [{ sheet: "피벗1", rowItems: 3 }] });
  });

  it("틀린 지시서는 파일을 만들지 않고 까닭으로 던진다", async () => {
    const s = session();
    await expect(run(() => s.gridMenu("main", "excel", { pivot: [] }))).rejects.toThrow("모르는 항목");
    await expect(run(() => s.gridMenu("main", "excel", { formulas: [{ key: "x", label: "x", expr: "A1*2" }] }))).rejects.toThrow("셀 주소");
    expect(excel).not.toHaveBeenCalled();
  });
});
