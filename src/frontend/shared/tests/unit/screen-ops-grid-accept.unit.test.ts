/** @vitest-environment happy-dom */

// 편집 그리드는 AI 값 넣기를 기본으로 받는다. 편집 열이 없거나 자동 저장이 켜졌거나 acceptScreenApply={false} 면 막는다.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgDataGrid, GridPanel } from "../../src/components/grid";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { installMemoryLocalStorage, seedCurrentUser } from "./grid-personalize-test-env";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

installMemoryLocalStorage();

const ROWS = [{ ID: "1", NAME: "가" }];
let root: Root;
let box: HTMLDivElement;
const session = () => createScreenSession(() => screenOpsStore.get("ga"));
const run = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};
const mount = async (props: Record<string, unknown>) => {
  await act(async () =>
    root.render(
      h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "x:y", serviceId: "", tabId: "ga" } }, h(GridPanel, { title: "목록" } as never, h(AgDataGrid, { data: ROWS, rowKey: "ID", ...props } as never)))),
    ),
  );
  await run(() => new Promise((r) => setTimeout(r, 400)));
};
const EDIT = [{ key: "ID", header: "번호" }, { key: "NAME", header: "이름", editable: true }];
const READONLY = [{ key: "ID", header: "번호" }, { key: "NAME", header: "이름" }];
/** 「그리드 설정」 메뉴의 자동 저장 항목을 사람이 누른 것처럼 누른다. */
const toggleAutoSave = async () => {
  const menu = document.querySelector<HTMLElement>('[data-testid="grid-settings-menu"]')!;
  await act(async () => void menu.click());
  await run(() => new Promise((r) => setTimeout(r, 60)));
  await act(async () => void document.querySelector<HTMLElement>('[data-testid="grid-autosave-item"]')!.click());
  if (menu.getAttribute("aria-expanded") === "true") await act(async () => void menu.click());
};
const canFill = () => session().describe()?.grids[0].canFill;

beforeEach(async () => {
  localStorage.clear();
  await seedCurrentUser("u1");
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

describe("편집 그리드 값 넣기 기본값", () => {
  it("editable_grid_accepts_by_default", async () => {
    await mount({ columns: EDIT, personalize: { autoSave: false } });
    expect(canFill()).toBe(true);
  });

  it("readonly_grid_refuses", async () => {
    await mount({ columns: READONLY, personalize: { autoSave: false } });
    expect(canFill()).toBe(false);
  });

  it("autosave_grid_refuses_values (스위치를 바꾸면 바로 따라간다)", async () => {
    await mount({ columns: EDIT, personalize: { autoSave: true } });
    expect(canFill()).toBe(false);
    await toggleAutoSave();
    expect(canFill()).toBe(true);
    await toggleAutoSave();
    expect(canFill()).toBe(false);
  });

  it("explicit_false_refuses", async () => {
    await mount({ columns: EDIT, personalize: { autoSave: false }, acceptScreenApply: false });
    expect(canFill()).toBe(false);
  });

  it("explicit_true_accepts_even_when_autosave_on", async () => {
    await mount({ columns: EDIT, personalize: { autoSave: true }, acceptScreenApply: true });
    expect(canFill()).toBe(true);
  });
});
