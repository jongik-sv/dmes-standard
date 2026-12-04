/** @vitest-environment happy-dom */

// 13g 고침 1-2 — 한 틱에 칸 편집이 둘 오면(AI·프로그램 setter) 둘 다 남는다. 옛 코드는 render 때 잡은 cases 로 map 해 마지막만 남았다.
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({ grid: { current: null as Record<string, unknown> | null } }));

vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grid.current = props;
      return null;
    },
  };
});

import { DomainTestCaseGrid } from "../../../pages/dma/domainMng/components/DomainTestCaseGrid";
import type { TestCaseRow } from "../../../pages/dma/domainMng/types";

const CASES: TestCaseRow[] = [
  { VALUE: "A1", EXPECT: true, VARS: "", MEMO: "" },
  { VALUE: "ZZ", EXPECT: false, VARS: "", MEMO: "" },
];

describe("DomainTestCaseGrid — 같은 틱에 칸 편집 둘", () => {
  it("두 케이스의 칸을 한꺼번에 고치면 둘 다 남는다", async () => {
    let shown: TestCaseRow[] = [];
    function Harness() {
      const [cases, setCases] = useState<TestCaseRow[]>(CASES);
      shown = cases;
      // 화면(page.tsx)처럼 setState 를 그대로 넘긴다.
      return createElement(DomainTestCaseGrid, { cases, results: [], readOnly: false, showVars: false, onChange: setCases });
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(createElement(DmesUiProvider, null, createElement(Harness))));
    const change = mocks.grid.current!.onCellValueChanged as (p: Record<string, unknown>) => void;
    await act(async () => {
      change({ row: { ROW_KEY: 1 }, field: "MEMO", newValue: "첫째" });
      change({ row: { ROW_KEY: 2 }, field: "MEMO", newValue: "둘째" });
    });
    expect(shown.map((c) => c.MEMO)).toEqual(["첫째", "둘째"]);
    await act(async () => root.unmount());
  });
});
