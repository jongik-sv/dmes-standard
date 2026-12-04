/** @vitest-environment happy-dom */

// 그리드 밖 놓을 자리(rowDropZones)의 onDropToNode 를 화면 조작 등록소가 사람이 끌어 놓은 것과 같은 행으로 부르는지.
import { act, createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgDataGrid, type GridRowDropZone } from "../../src/components/grid";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const COLS = [
  { key: "ID", header: "번호" },
  { key: "NAME", header: "이름" },
];
const ROWS = [
  { ID: "1", NAME: "가" },
  { ID: "2", NAME: "나" },
  { ID: "3", NAME: "다" },
];
let root: Root | null = null;
let box: HTMLDivElement;
const session = () => createScreenSession(() => screenOpsStore.get("gd"));
const run = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

async function mount(zones: GridRowDropZone[], isRowDraggable?: (row: Record<string, unknown>) => boolean) {
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  const grid = h(AgDataGrid, { columns: COLS, data: ROWS, rowKey: "ID", rowDragField: "NAME", rowDropZones: zones, isRowDraggable } as never);
  await act(async () => root?.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "x:y", serviceId: "", tabId: "gd" } }, grid))));
  await run(() => new Promise((r) => setTimeout(r, 400)));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  box.remove();
});

const zone = (over: Partial<GridRowDropZone> = {}): GridRowDropZone => ({ getContainer: () => null, onDrop: vi.fn(), ...over });

describe("행을 트리 폴더로 옮기기(그리드)", () => {
  it("drop_rows_calls_on_drop_to_node — 끈 것과 같은 행 데이터와 노드 id 로 onDropToNode 를 부른다", async () => {
    const onDropToNode = vi.fn();
    const onDrop = vi.fn();
    await mount([zone({ onDrop, onDropToNode, treeId: "menuTree" })]);
    const s = session();
    expect(s.describe()?.grids[0].dropTo).toEqual(["menuTree"]);
    expect(await run(() => s.dropRows("main", ["1", "2"], "F1"))).toEqual({ rowCount: 2 });
    expect(onDropToNode).toHaveBeenCalledWith([ROWS[0], ROWS[1]], "F1");
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("화면이 준 옮긴 수를 rowCount 로 준다. treeId 로 자리를 고르고 없는 트리는 거절한다", async () => {
    const first = vi.fn(() => 1);
    const second = vi.fn(async () => 0);
    await mount([zone({ onDropToNode: first, treeId: "a" }), zone({ onDropToNode: second, treeId: "b" })]);
    const s = session();
    expect(s.describe()?.grids[0].dropTo).toEqual(["a", "b"]);
    expect(await run(() => s.dropRows("main", ["1", "2"], "F1"))).toEqual({ rowCount: 1 });
    expect(await run(() => s.dropRows("main", ["1", "2"], "F1", "b"))).toEqual({ rowCount: 0 });
    expect(second).toHaveBeenCalledTimes(1);
    await expect(run(() => s.dropRows("main", ["1"], "F1", "zz"))).rejects.toThrow("쓸 수 있는 트리: a, b");
  });

  it("drop_rows_absent_without_handler — onDropToNode 가 없으면 dropTo 도 없고 거절한다", async () => {
    await mount([zone({ treeId: "menuTree" })]);
    const s = session();
    expect(s.describe()?.grids[0]).not.toHaveProperty("dropTo");
    await expect(run(() => s.dropRows("main", ["1"], "F1"))).rejects.toThrow("트리 폴더로 옮길 수 없는 목록");
  });

  it("drop_rows_rejects_non_draggable — 끌 수 없는 행·없는 행이 하나라도 있으면 아무것도 옮기지 않는다", async () => {
    const onDropToNode = vi.fn();
    await mount([zone({ onDropToNode, treeId: "menuTree" })], (row) => row.ID !== "3");
    const s = session();
    await expect(run(() => s.dropRows("main", ["1", "3"], "F1"))).rejects.toThrow("옮길 수 없는 행입니다: 3");
    await expect(run(() => s.dropRows("main", ["1", "9"], "F1"))).rejects.toThrow("없는 행");
    expect(onDropToNode).not.toHaveBeenCalled();
  });

  it("화면이 놓기를 막으면(던지면) 그 까닭을 알린다", async () => {
    const onDropToNode = vi.fn(async () => {
      throw new Error("모듈(최상위) 폴더에는 화면을 바로 둘 수 없습니다.");
    });
    await mount([zone({ onDropToNode, treeId: "menuTree" })]);
    await expect(run(() => session().dropRows("main", ["1"], "M1"))).rejects.toThrow("모듈(최상위) 폴더");
  });

  it("treeId 가 없는 자리는 dropTo 에 싣지 않는다", async () => {
    await mount([zone({ onDropToNode: vi.fn() })]);
    expect(session().describe()?.grids[0]).not.toHaveProperty("dropTo");
  });
});

describe("행을 통째로 바꾼 변경도 바뀐 칸을 알린다(13g A4, 메뉴 폴더 옮기기)", () => {
  type Row = { ID: string; SEQ: string; PARENT: string; NAME: string; nativeeditor_status?: string };
  const MENUS: Row[] = [
    { ID: "m1", SEQ: "00000010", PARENT: "F1", NAME: "가" },
    { ID: "m2", SEQ: "00000020", PARENT: "F1", NAME: "나" },
    { ID: "m3", SEQ: "00000010", PARENT: "F2", NAME: "다" },
  ];
  let setRows: (f: (p: Row[]) => Row[]) => void;
  function Menus() {
    const [rows, set] = useState(MENUS);
    setRows = set;
    const cols = [{ key: "SEQ", header: "순서" }, { key: "ID", header: "메뉴 ID" }, { key: "NAME", header: "메뉴명" }, { key: "PARENT", header: "상위 폴더" }];
    return h(AgDataGrid, { columns: cols, data: rows, rowKey: "ID" } as never);
  }

  it("moved_row_changed_columns: 화면이 행을 새 객체로 바꾼(폴더 옮김·번호 다시 매김) 행은 처음 값과 다른 칸을 __edited 로 준다", async () => {
    box = document.createElement("div");
    document.body.appendChild(box);
    root = createRoot(box);
    await act(async () => root?.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "x:y", serviceId: "", tabId: "gd" } }, h(Menus)))));
    await run(() => new Promise((r) => setTimeout(r, 300)));
    // m1 을 F2 폴더 끝으로 옮기고, 떠난 F1 의 m2 번호를 다시 매긴다(menu-order moveToFolder 와 같은 모양).
    await act(async () =>
      setRows((p) =>
        p.map((r) => (r.ID === "m1" ? { ...r, PARENT: "F2", SEQ: "00000020", nativeeditor_status: "updated" } : r.ID === "m2" ? { ...r, SEQ: "00000010", nativeeditor_status: "updated" } : r)),
      ),
    );
    await run(() => new Promise((r) => setTimeout(r, 100)));
    const s = session();
    const rows = (await run(() => s.rows("main"))).rows;
    expect(rows.map((r) => [r.ID, r.__edited, r.__status])).toEqual([
      ["m1", ["SEQ", "PARENT"], "updated"],
      ["m2", ["SEQ"], "updated"],
      ["m3", undefined, undefined],
    ]);
    // 바뀐 칸의 처음 값은 __was 로 준다 — 확인 카드가 「이전 → 새」 로 보인다(13h H3a).
    expect(rows.map((r) => r.__was)).toEqual([{ SEQ: "00000010", PARENT: "F1" }, { SEQ: "00000020" }, undefined]);
    // 변경 수 세기는 그대로다 — 행마다 한 번.
    expect(s.gridChanges("main")).toMatchObject({ updated: 2, cellRows: 0 });
    expect(s.editedCount()).toBe(2);
  });
});
