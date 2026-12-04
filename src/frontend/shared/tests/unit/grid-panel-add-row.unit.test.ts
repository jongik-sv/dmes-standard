/** @vitest-environment happy-dom */
/**
 * GridPanel 내장 [행추가] — 화면이 준 새 행 기본값(defaultRowValues)을 모두 지킨다.
 *  - 열 정의에 없는 키도 새 행에 들어간다(예전에는 열에 있는 키만 남고 나머지는 버려졌다).
 *  - 그리드가 정하는 키(임시 ID·rowKey)는 기본값보다 앞선다.
 *  - 기본값이 없으면 예전과 같은 빈 행이다(열마다 "").
 */
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { GridPanel, GRID_TEMP_ID_FIELD } from "../../src/components/grid/GridPanel";
import type { GridColumn } from "../../src/components/grid/AgDataGrid";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let r: Rendered | null = null;
afterEach(async () => {
  await act(async () => r?.unmount());
  r = null;
  document.body.innerHTML = "";
});

const columns: GridColumn[] = [
  { key: "CODE", header: "코드" },
  { key: "NAME", header: "이름" },
  { key: "USE_YN", header: "사용" },
];

type Row = Record<string, unknown>;

async function clickAdd(defaultRowValues?: Row): Promise<{ data: Row[]; addedKey?: string }> {
  const calls: { data: Row[]; addedKey?: string }[] = [];
  const props: Record<string, unknown> = {
    title: "목록",
    showAddButton: true,
    data: [],
    rowKey: "CODE",
    columns,
    onDataChange: (data: Row[], addedKey?: string) => calls.push({ data, addedKey }),
  };
  if (defaultRowValues) props.defaultRowValues = defaultRowValues;
  await act(async () => void (r = renderWithMantine(createElement(GridPanel, props))));
  await act(async () => void (document.getElementById("btn_grid_add") as HTMLButtonElement).click());
  expect(calls).toHaveLength(1);
  return calls[0];
}

describe("GridPanel 행추가 기본값", () => {
  it("기본값이 없으면 열마다 빈 값인 예전 빈 행을 보낸다", async () => {
    const { data, addedKey } = await clickAdd();
    expect(addedKey).toBe("__new_1");
    expect(data).toEqual([{ [GRID_TEMP_ID_FIELD]: "__new_1", CODE: "", NAME: "", USE_YN: "" }]);
  });

  it("열에 있는 키의 기본값을 새 행에 넣는다", async () => {
    const { data } = await clickAdd({ USE_YN: "Y" });
    expect(data[0]).toEqual({ [GRID_TEMP_ID_FIELD]: "__new_1", CODE: "", NAME: "", USE_YN: "Y" });
  });

  it("열에 없는 키의 기본값도 새 행에 넣는다", async () => {
    const { data } = await clickAdd({ USE_YN: "Y", START_DATE: "20261204", PARENT_ID: "F01" });
    expect(data[0]).toMatchObject({ USE_YN: "Y", START_DATE: "20261204", PARENT_ID: "F01" });
  });

  it("그리드가 정하는 키(rowKey·임시 ID)는 기본값보다 앞선다", async () => {
    const { data } = await clickAdd({ CODE: "X", [GRID_TEMP_ID_FIELD]: "bad", NAME: "기본" });
    expect(data[0]).toEqual({ [GRID_TEMP_ID_FIELD]: "__new_1", CODE: "", NAME: "기본", USE_YN: "" });
  });

  it("값이 null 인 열 기본값은 예전처럼 빈 값으로 둔다", async () => {
    const { data } = await clickAdd({ NAME: null });
    expect(data[0]).toEqual({ [GRID_TEMP_ID_FIELD]: "__new_1", CODE: "", NAME: "", USE_YN: "" });
  });
});
