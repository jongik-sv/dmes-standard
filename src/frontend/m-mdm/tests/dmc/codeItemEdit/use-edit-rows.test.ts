/** @vitest-environment happy-dom */

// 13g B1 — 한 번에 여러 칸을 넣어도(AI·프로그램 setter) 마지막 칸만 남지 않는다.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { toEditRows, type EditRow, type ServerRow } from "../../../pages/dmc/codeItemEdit/grid-state";
import { useEditRows } from "../../../pages/dmc/codeItemEdit/useEditRows";

function server(code: string, name: string): ServerRow {
  return {
    code, name, alterName: null, seq: 1, description: null, fromVer: "1.000", toVer: "9999.000",
    lvl1: null, lvl2: null, lvl3: null, lvl4: null, lvl5: null,
    attr01: null, attr02: null, attr03: null, attr04: null, attr05: null,
    attr06: null, attr07: null, attr08: null, attr09: null, attr10: null,
    change: "NONE", prev: null, tableCategories: [], patchBlocked: false,
  };
}

function mount() {
  const api: { current: ReturnType<typeof useEditRows> | null } = { current: null };
  function Probe() {
    api.current = useEditRows();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Probe)));
  return { api, root };
}

describe("useEditRows — 같은 틱에 여러 칸 편집", () => {
  it("두 칸을 한 번에 넣으면 둘 다 남는다", () => {
    const { api, root } = mount();
    act(() => api.current!.setRows(toEditRows([server("A", "에이"), server("B", "비")])));
    let last: EditRow[] = [];
    act(() => {
      api.current!.editCellNow("A", "name", "새 이름");
      last = api.current!.editCellNow("B", "description", "새 설명");
    });
    const { rows } = api.current!;
    expect(rows.find((r) => r.__key === "A")?.name).toBe("새 이름");
    expect(rows.find((r) => r.__key === "B")?.description).toBe("새 설명");
    expect(last.find((r) => r.__key === "A")?.name).toBe("새 이름");
    act(() => root.unmount());
  });
});
