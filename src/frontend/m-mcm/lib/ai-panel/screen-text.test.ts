import { describe, expect, it } from "vitest";
import type { ScreenDescription } from "@dk-oasis/shared/screen-ops";
import { screenText } from "./screen-text";

const base: ScreenDescription = { conditions: [], canSearch: false, grids: [], forms: [], searchMenu: [], newButtons: [], buttons: [], limited: false, trees: [] };
const node = (id: string, depth: number, more: Partial<{ expanded: boolean; selected: boolean; hasChildren: boolean }> = {}) => ({
  id,
  label: `이름${id}`,
  depth,
  parentId: null,
  expanded: false,
  selected: false,
  hasChildren: false,
  ...more,
});

describe("screenText 트리", () => {
  it("노드를 깊이만큼 들여 쓰고 펼침·선택과 남은 수를 적는다", () => {
    const d: ScreenDescription = {
      ...base,
      trees: [{ treeId: "menuTree", title: "메뉴", nodes: [node("A", 0, { hasChildren: true, expanded: true }), node("B", 1, { hasChildren: true, selected: true }), node("C", 1)], more: 3 }],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(out.trees).toEqual([{ treeId: "menuTree", title: "메뉴", nodes: ["이름A [A] ▾", "  이름B [B] ▸ (선택)", "  이름C [C]", "외 3개"] }]);
  });

  it("트리는 폼 뒤에 싣고 긴 노드 이름은 앞만 싣는다", () => {
    const long = { ...node("L", 0), label: "가".repeat(100) };
    const d: ScreenDescription = {
      ...base,
      forms: [{ gridId: "form", title: "상세", key: "k", canNew: false, fields: [] }],
      trees: [{ treeId: "main", title: "", nodes: [long], more: 0 }],
    };
    const out = JSON.parse(screenText(d, { pageId: "p", title: "t" }, "2026-12-04", 0));
    expect(Object.keys(out).slice(-2)).toEqual(["forms", "trees"]);
    expect(out.trees[0].nodes).toEqual([`${"가".repeat(80)}… [L]`]);
  });

  it("트리가 없으면 싣지 않는다", () => {
    expect(JSON.parse(screenText(base, { pageId: "p", title: "t" }, "2026-12-04", 0)).trees).toBeUndefined();
  });
});
