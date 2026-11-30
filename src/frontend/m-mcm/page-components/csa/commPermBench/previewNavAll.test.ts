/** @vitest-environment happy-dom */
/**
 * 미리보기 메뉴 「메뉴 전체 열기 · 메뉴 전체 닫기」(2026-11-30).
 *  - 두 버튼이 메뉴 위에 있고, 열기 = 트리의 모듈·폴더 전부(메뉴 칸 「모두 펼치기」와 같은 범위), 닫기 = 다 접기.
 *  - 상태: expandNav 는 nav 에 더하고, collapseNav 는 nav 를 비운다.
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

import { createMockPermBenchApi } from "./bench.fixture";
import { buildMenuTree, indexBench, type BenchIndex, type MenuTree } from "./model";
import { BenchContext } from "./parts";
import { Preview, type PreviewProps } from "./Preview";
import type { PermBenchApi } from "./types";
import { useBenchState, type BenchState } from "./useBenchState";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MAINT = "ROLE_MAINT";

describe("미리보기 메뉴 전체 열기·닫기 버튼", () => {
  let root: Root | undefined;
  let host: HTMLElement;
  beforeEach(() => {
    host = document.createElement("div");
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root?.unmount());
  });

  async function show(bench: BenchIndex, el: ReactNode) {
    const ctx = { bench, base: bench, canLink: false, isSysadmin: false };
    await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(BenchContext.Provider, { value: ctx }, el))));
  }

  function props(tree: MenuTree, nav: ReadonlySet<string>, over: Partial<PreviewProps> = {}): PreviewProps {
    const noop = () => {};
    return {
      by: "role", userId: null, roleId: MAINT, objectId: null, menuId: null, nav, look: "CUR", source: "CUR", showLook: false, pending: false,
      tree, baseTree: undefined, explain: undefined, baseExplain: undefined, failed: false, rolePerms: new Map(), basePerms: new Map(),
      unusedObjs: new Set(), canEdit: false, onSetBy: noop, onSetSource: noop, onSelectObject: noop, onToggleNav: noop, onGoRole: noop,
      onRetry: noop, onSetPerm: noop, onResetPerm: noop, onExpandNav: noop, onCollapseNav: noop, ...over,
    };
  }

  it("열기는 트리의 모듈·폴더 전부를 넘기고, 닫기를 알린다 · 펼치면 화면 줄이 보인다", async () => {
    const api = createMockPermBenchApi();
    const bench = indexBench(await api.searchBench({}));
    const tree = buildMenuTree((await api.searchMenuTree({ roleId: MAINT, source: "CUR", menuTp: "WEB" })).menus);
    const onExpandNav = vi.fn();
    const onCollapseNav = vi.fn();
    await show(bench, createElement(Preview, props(tree, new Set(), { onExpandNav, onCollapseNav })));

    const open = host.querySelector<HTMLButtonElement>('[data-testid="pb-nav-expand"]');
    const close = host.querySelector<HTMLButtonElement>('[data-testid="pb-nav-collapse"]');
    expect(open?.textContent).toBe("메뉴 전체 열기");
    expect(close?.textContent).toBe("메뉴 전체 닫기");
    // 다 접힌 상태: 화면 줄 없음
    expect(host.querySelectorAll(".pb-appnav .lv2").length).toBe(0);

    await act(async () => open!.click());
    expect(onExpandNav).toHaveBeenCalledTimes(1);
    const ids = onExpandNav.mock.calls[0][0] as string[];
    expect(new Set(ids)).toEqual(new Set(tree.screensUnder.keys()));

    await act(async () => close!.click());
    expect(onCollapseNav).toHaveBeenCalledTimes(1);

    // 넘긴 값으로 다시 그리면 화면 줄이 나온다
    await show(bench, createElement(Preview, props(tree, new Set(ids))));
    expect(host.querySelectorAll(".pb-appnav .lv2").length).toBeGreaterThan(0);
  });

  it("메뉴가 없으면(읽는 중) 버튼을 그리지 않는다", async () => {
    const api = createMockPermBenchApi();
    const bench = indexBench(await api.searchBench({}));
    await show(bench, createElement(Preview, { ...props(buildMenuTree([]), new Set()), tree: undefined }));
    expect(host.querySelector('[data-testid="pb-nav-expand"]')).toBeNull();
  });
});

describe("상태 — expandNav · collapseNav", () => {
  let root: Root;
  let state: BenchState;
  let api: PermBenchApi;
  const Probe = () => {
    state = useBenchState(api);
    return null;
  };
  beforeEach(() => {
    window.sessionStorage.clear();
    api = createMockPermBenchApi({ latencyMs: 0 });
    root = createRoot(document.createElement("div"));
  });
  afterEach(() => {
    act(() => root.unmount());
  });

  it("expandNav 는 더하고 collapseNav 는 비운다", async () => {
    await act(async () => {
      root.render(createElement(TabPageContext.Provider, { value: { pageId: "mcm:csa/commPermBench", serviceId: "", tabId: "t1" } }, createElement(Probe)));
    });
    await act(async () => state.actions.collapseNav());
    expect(state.sel.nav.size).toBe(0);
    await act(async () => state.actions.expandNav(["a", "b"]));
    expect([...state.sel.nav].sort()).toEqual(["a", "b"]);
    await act(async () => state.actions.expandNav(["b", "c"]));
    expect([...state.sel.nav].sort()).toEqual(["a", "b", "c"]);
    await act(async () => state.actions.collapseNav());
    expect(state.sel.nav.size).toBe(0);
  });
});
