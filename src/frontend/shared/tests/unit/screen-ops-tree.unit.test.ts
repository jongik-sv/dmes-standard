/** @vitest-environment happy-dom */

// 공통 Tree 가 화면 조작 등록소에 올라 AI 도우미가 노드를 읽고 고르고 펼치는지.
import { act, createElement, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Tree, type TreeNode } from "../../src/components/tree/Tree";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { ScreenFillOff, createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = { pageId: "mcm:csa/x", serviceId: "", tabId: "t1" };
let container: HTMLDivElement;
let root: Root;

async function render(node: ReactNode) {
  await act(async () => {
    root.render(createElement(MantineProvider, null, createElement(TabPageContext.Provider, { value: TAB }, node)));
  });
}

/** 기다림을 바로 끝낸다(화면 변화 없음 판정까지 시계를 당긴다). */
function fastSession() {
  let t = 0;
  return createScreenSession(() => screenOpsStore.get("t1"), {
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  });
}

const ITEMS: TreeNode[] = [
  {
    id: "A",
    label: "가",
    children: [
      { id: "A1", label: "가1", children: [{ id: "A1x", label: "가1x" }] },
      { id: "A2", label: "가2" },
    ],
  },
  { id: 7, label: "나" },
];

const picked = vi.fn();

function Controlled({ items = ITEMS, withSelect = true, withExpand = true, start = ["A"] }: { items?: TreeNode[]; withSelect?: boolean; withExpand?: boolean; start?: string[] }) {
  const [expanded, setExpanded] = useState<string[]>(start);
  const [selected, setSelected] = useState("A2");
  return createElement(Tree, {
    items,
    expandedItems: expanded,
    selectedItems: [selected],
    onExpandedItemsChange: withExpand ? (_e: null, next: (string | number)[]) => setExpanded(next.map(String)) : undefined,
    onSelectedItemsChange: withSelect
      ? (_e: null, id: string) => {
          picked(id);
          setSelected(id);
        }
      : undefined,
  });
}

beforeEach(() => {
  picked.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("Tree 등록", () => {
  it("tree_registers_nodes_with_depth — 모든 노드를 깊이·부모·펼침·선택과 함께 낸다", async () => {
    await render(createElement(Controlled));
    const s = fastSession();
    expect(s.tree(undefined)).toEqual([
      { id: "A", label: "가", depth: 0, parentId: null, expanded: true, selected: false, hasChildren: true },
      { id: "A1", label: "가1", depth: 1, parentId: "A", expanded: false, selected: false, hasChildren: true },
      { id: "A1x", label: "가1x", depth: 2, parentId: "A1", expanded: false, selected: false, hasChildren: false },
      { id: "A2", label: "가2", depth: 1, parentId: "A", expanded: false, selected: true, hasChildren: false },
      { id: "7", label: "나", depth: 0, parentId: null, expanded: false, selected: false, hasChildren: false },
    ]);
    expect(s.describe()?.trees.map((t) => t.treeId)).toEqual(["main"]);
  });

  it("treeId·title 을 쓰고, 트리가 여럿이면 이름을 겹치지 않게 붙인다", async () => {
    await render(
      createElement("div", null, createElement(Tree, { items: ITEMS, treeId: "menuTree", title: "메뉴" }), createElement(Tree, { items: ITEMS }), createElement(Tree, { items: ITEMS })),
    );
    const d = fastSession().describe();
    expect(d?.trees.map((t) => [t.treeId, t.title])).toEqual([
      ["menuTree", "메뉴"],
      ["main", ""],
      ["main#2", ""],
    ]);
    expect(() => fastSession().tree(undefined)).toThrow(/menuTree, main, main#2/);
  });

  it("포털 밖과 ScreenFillOff 안은 올리지 않는다", async () => {
    await render(createElement(ScreenFillOff, null, createElement(Controlled)));
    expect(screenOpsStore.get("t1")).toBeNull();
    await act(async () => root.render(createElement(MantineProvider, null, createElement(Controlled))));
    expect(screenOpsStore.get("t1")).toBeNull();
  });

  it("select_node_calls_callback — 노드를 누른 것처럼 콜백을 부르고 openRow 와 같은 모양을 준다", async () => {
    await render(createElement(Controlled));
    const s = fastSession();
    const out = await act(async () => s.selectNode("main", "A1"));
    expect(picked).toHaveBeenCalledWith("A1");
    expect(out).toEqual({ grids: [], forms: [] });
    expect(s.tree("main").find((n) => n.selected)?.id).toBe("A1");
    await expect(s.selectNode("main", "zz")).rejects.toThrow(/트리에 없는 노드/);
    await expect(s.selectNode("없음", "A")).rejects.toThrow(/쓸 수 있는 값: main/);
  });

  it("expand_node_adds_and_removes — 펼치고 접는다. 다시 그리기 전에 연달아 펼쳐도 앞의 것을 잃지 않는다", async () => {
    await render(createElement(Controlled));
    const s = fastSession();
    let r1: { expanded: string[] } | undefined;
    let r2: { expanded: string[] } | undefined;
    await act(async () => {
      r1 = s.expandNode("main", "A1", true);
      r2 = s.expandNode(undefined, "A", false);
    });
    expect(r1).toEqual({ expanded: ["A", "A1"] });
    expect(r2).toEqual({ expanded: ["A1"] });
    expect(s.tree("main").filter((n) => n.expanded).map((n) => n.id)).toEqual(["A1"]);
    await act(async () => void s.expandNode("main", "A", true));
    expect(s.tree("main").filter((n) => n.expanded).map((n) => n.id)).toEqual(["A", "A1"]);
    expect(() => s.expandNode("main", "A2", true)).toThrow(/하위 노드가 없어/);
    expect(() => s.expandNode("main", "A", "yes")).toThrow(/true 또는 false/);
  });

  it("tree_without_select_callback_has_no_select — 콜백이 없는 조작은 하지 못한다", async () => {
    await render(createElement(Controlled, { withSelect: false, withExpand: false }));
    const s = fastSession();
    expect(s.tree("main")).toHaveLength(5);
    await expect(s.selectNode("main", "A1")).rejects.toThrow(/골라 여는 트리가 아닙니다/);
    expect(() => s.expandNode("main", "A1", true)).toThrow(/펼침을 바꿀 수 없는/);
    // 콜백을 나중에 주면 다시 올린다.
    await render(createElement(Controlled, { withSelect: true, withExpand: true }));
    await act(async () => void (await s.selectNode("main", "A1")));
    expect(picked).toHaveBeenCalledWith("A1");
  });

  it("description_caps_200_with_more — 펼친 노드까지만 싣고 200개 넘는 것은 수만 준다", async () => {
    const many: TreeNode[] = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}`, label: `노드${i}`, children: [{ id: `c${i}`, label: `자식${i}` }] }));
    await render(createElement(Controlled, { items: many, start: ["n0"] }));
    const t = fastSession().describe()?.trees[0];
    expect(t?.nodes).toHaveLength(200);
    expect(t?.nodes.slice(0, 3).map((n) => n.id)).toEqual(["n0", "c0", "n1"]);
    // 보이는 노드 251개(뿌리 250 + 펼친 n0 의 자식 1) 가운데 200개를 싣는다. 접힌 노드의 자식은 세지 않는다.
    expect(t?.more).toBe(51);
    expect(fastSession().tree("main")).toHaveLength(500);
  });

  it("언마운트하면 내려간다", async () => {
    await render(createElement(Controlled));
    expect(screenOpsStore.get("t1")?.trees?.size).toBe(1);
    await act(async () => root.render(createElement("div")));
    expect(screenOpsStore.get("t1")).toBeNull();
  });
});
