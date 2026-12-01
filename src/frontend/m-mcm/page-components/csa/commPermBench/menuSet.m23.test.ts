/** @vitest-environment happy-dom */
/**
 * 메뉴 셋·메뉴 여러 곳(2026-11-29 m23 D4·D5·D6·D10).
 *  - 가짜 서버: menuTp 로 화면 줄·폴더를 거르고(폴더 VISIBLE 도 그 셋으로), MENU_TP·MENU_CNT·MENU_PLACES·퍼미션 MENU_CNT 를 준다.
 *  - 트리 키에 셋이 들고, 고른 셋으로 searchMenuTree 를 부른다(전체 = 빈 menuTp). 고른 셋은 사람·역할 기준이 같고 다시 열어도 남는다.
 *  - 메뉴 칸 줄: 「메뉴 N곳」 배지·툴팁, 「전체」 셋 칩, 폴더 수는 오브젝트마다 한 번, 체크·초안 꼬리표는 오브젝트 단위.
 *  - 퍼미션 칸: MENU_PATH 「 외 N곳」.
 */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

import { createMockPermBenchApi, MOBIL_ONLY_FOLDER, MULTI_PLACE_MOBIL, MULTI_PLACE_OBJECT, MULTI_PLACE_WEB2 } from "./bench.fixture";
import { permDiffKind } from "./draft";
import { MenuCol } from "./MenuCol";
import {
  buildMenuTree,
  flattenMenuRows,
  hasPerm,
  indexBench,
  menuPlaceText,
  menuPlacesBadge,
  placeRowOf,
  toRolePermMap,
  type BenchIndex,
  type FlattenMenuOptions,
  type MenuTree,
  type RolePermMap,
} from "./model";
import { BenchContext } from "./parts";
import { PermCol } from "./PermCol";
import type { MenuSetChoice, PermBenchApi, RolePermRow } from "./types";
import { explainKey, explainObjectOf, offParams, offSpec, parseTreeKey, roleTreeKey, userTreeKey } from "./useBenchData";
import { loadMenuSet, MENU_SET_KEY_PREFIX, useBenchState, type BenchState } from "./useBenchState";
import { openBench } from "./nav";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const X = MULTI_PLACE_OBJECT;
const MAINT = "ROLE_MAINT"; // 설비 모듈 전부 EDIT — X 등록
const VIEWER = "ROLE_VIEWER"; // 설비 현황만 — X 미등록
const tp = (s: MenuSetChoice) => (s === "ALL" ? "" : s);

/** 메모리 localStorage — 이 Node 는 --localstorage-file 없이 localStorage 를 주지 않아 happy-dom 값이 가려진다. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}

async function treeOf(api: PermBenchApi, roleId: string, set: MenuSetChoice): Promise<MenuTree> {
  return buildMenuTree((await api.searchMenuTree({ roleId, source: "CUR", menuTp: tp(set) })).menus);
}

const allOpen = (t: MenuTree) => new Set(t.screensUnder.keys());

function rowsOf(t: MenuTree, perm: RolePermMap, extra: Partial<FlattenMenuOptions> = {}) {
  return flattenMenuRows(t, {
    open: allOpen(t), filter: "all", query: "", isReg: (oid) => hasPerm(perm.get(oid)), btnText: () => "", ...extra,
  });
}

describe("가짜 서버 — 메뉴 셋(menuTp) 거르기·자리 칸", () => {
  it("사례 오브젝트 = 설비 › 정비 첫 화면, 줄 셋(WEB 둘 + MOBIL 하나)", () => {
    const g = createMockPermBenchApi().graph();
    expect(g.menus.find((m) => m.PARENT_MENU_ID === "mas-2" && m.OBJECT_ID)?.OBJECT_ID).toBe(X);
    expect(g.menus.filter((m) => m.OBJECT_ID === X).map((m) => m.MENU_ID)).toEqual([`MN_${X}`, MULTI_PLACE_MOBIL, MULTI_PLACE_WEB2]);
    expect(g.objects.size).toBe(1004);
  });

  it("WEB = MOBIL 줄과 MOBIL 만 든 폴더가 빠진다 · MOBIL = 그 셋 줄과 든 폴더만 · 전체 = 모두", async () => {
    const api = createMockPermBenchApi();
    const web = (await api.searchMenuTree({ roleId: MAINT, source: "CUR", menuTp: "WEB" })).menus;
    expect(web.some((m) => m.MENU_ID === MULTI_PLACE_MOBIL || m.MENU_ID === MOBIL_ONLY_FOLDER)).toBe(false);
    expect(web.filter((m) => m.OBJECT_ID).every((m) => m.MENU_TP === "WEB")).toBe(true);
    expect(web.filter((m) => m.OBJECT_ID === X).map((m) => m.MENU_ID)).toEqual([`MN_${X}`, MULTI_PLACE_WEB2]);

    const mob = (await api.searchMenuTree({ roleId: MAINT, source: "CUR", menuTp: "MOBIL" })).menus;
    expect(mob.map((m) => m.MENU_ID)).toEqual(["mas", MOBIL_ONLY_FOLDER, MULTI_PLACE_MOBIL]);
    expect(mob.find((m) => m.MENU_ID === MULTI_PLACE_MOBIL)?.MENU_TP).toBe("MOBIL");

    const all = (await api.searchMenuTree({ roleId: MAINT, source: "CUR", menuTp: "" })).menus;
    expect(all.filter((m) => m.OBJECT_ID === X)).toHaveLength(3);
    expect(all.some((m) => m.MENU_ID === MOBIL_ONLY_FOLDER)).toBe(true);
    // menuTp 없음 = 전체(옛 호출)
    expect((await api.searchMenuTree({ roleId: MAINT, source: "CUR" })).menus).toHaveLength(all.length);
  });

  it("폴더 VISIBLE 은 그 셋으로 다시 센다 — 현장 조회 전용은 MOBIL 셋에서 설비 모듈이 안 보인다", async () => {
    const api = createMockPermBenchApi();
    const vis = async (set: MenuSetChoice) => (await api.searchMenuTree({ roleId: VIEWER, source: "CUR", menuTp: tp(set) })).menus.find((m) => m.MENU_ID === "mas")?.VISIBLE;
    expect(await vis("WEB")).toBe("Y");
    expect(await vis("MOBIL")).toBe("N");
  });

  it("화면 줄 MENU_CNT = 모든 셋 줄 수, 두 곳 이상이면 MENU_PLACES · 폴더는 셋 칸이 null", async () => {
    const api = createMockPermBenchApi();
    const web = (await api.searchMenuTree({ roleId: MAINT, source: "CUR", menuTp: "WEB" })).menus;
    const xRow = web.find((m) => m.MENU_ID === `MN_${X}`)!;
    expect(xRow.MENU_CNT).toBe(3);
    expect(xRow.MENU_PLACES).toBe(`설비 › 정비 › ${xRow.MENU_NM} (WEB) · 설비 › 모바일 점검 › ${xRow.MENU_NM} (MOBIL) · 설비 › 예비품 › ${xRow.MENU_NM} (WEB)`);
    const one = web.find((m) => m.OBJECT_ID && m.OBJECT_ID !== X)!;
    expect(one.MENU_CNT).toBe(1);
    expect(one.MENU_PLACES).toBeNull();
    const folder = web.find((m) => m.MENU_ID === "mas-2")!;
    expect([folder.MENU_TP, folder.MENU_CNT, folder.MENU_PLACES]).toEqual([null, null, null]);
  });

  it("퍼미션 줄 MENU_CNT = 모든 셋 줄 수 · MENU_PATH = 대표(WEB 먼저) 경로", async () => {
    const api = createMockPermBenchApi();
    const perms = (await api.searchRolePerm({ roleId: MAINT, source: "CUR" })).perms;
    const xp = perms.find((r) => r.OBJECT_ID === X)!;
    expect(xp).toMatchObject({ MENU_CNT: 3, MENU_PATH: "설비 › 정비" });
    expect(perms.find((r) => r.OBJECT_ID !== X)?.MENU_CNT).toBe(1);
    // 예비품 폴더로 읽어도(두 번째 WEB 자리) 그 오브젝트 줄이 온다
    const spare = (await api.searchRolePerm({ roleId: VIEWER, menuFolderId: "mas-3", source: "CUR" })).perms;
    expect(spare.some((r) => r.OBJECT_ID === X)).toBe(true);
  });
});

describe("메뉴 칸 줄 — 배지·셋 칩·오브젝트 단위 수", () => {
  it("WEB 트리: 사례 오브젝트 줄 둘, 「메뉴 3곳」 배지 글·툴팁, 셋 칩 없음", async () => {
    const api = createMockPermBenchApi();
    const t = await treeOf(api, MAINT, "WEB");
    const perm = toRolePermMap((await api.searchRolePerm({ roleId: MAINT, source: "CUR" })).perms);
    const xs = rowsOf(t, perm).filter((r) => r.OBJECT_ID === X);
    expect(xs.map((r) => r.MENU_ID)).toEqual([`MN_${X}`, MULTI_PLACE_WEB2]);
    for (const r of xs) {
      expect(menuPlacesBadge(r.MENU_CNT)).toBe("메뉴 3곳");
      expect(r.MENU_PLACES).toContain("(MOBIL)");
      expect(r.SHOW_SET).toBe(false);
    }
    expect(menuPlacesBadge(1)).toBeNull();
    expect(menuPlacesBadge(null)).toBeNull();
  });

  it("전체 트리: 줄 셋 모두, 화면 줄마다 셋 칩(WEB·MOBIL)", async () => {
    const api = createMockPermBenchApi();
    const t = await treeOf(api, MAINT, "ALL");
    const perm = toRolePermMap((await api.searchRolePerm({ roleId: MAINT, source: "CUR" })).perms);
    const rows = rowsOf(t, perm, { showSet: true });
    const xs = rows.filter((r) => r.OBJECT_ID === X);
    expect(xs.map((r) => [r.MENU_ID, r.MENU_TP, r.SHOW_SET])).toEqual([
      [`MN_${X}`, "WEB", true],
      [MULTI_PLACE_MOBIL, "MOBIL", true],
      [MULTI_PLACE_WEB2, "WEB", true],
    ]);
    expect(rows.filter((r) => !r.OBJECT_ID).every((r) => !r.SHOW_SET && r.MENU_TP === null)).toBe(true);
  });

  it("폴더 수는 오브젝트를 한 번만 센다(모듈 아래 두 폴더에 걸려도)", async () => {
    const api = createMockPermBenchApi();
    const viewerPerm = toRolePermMap((await api.searchRolePerm({ roleId: VIEWER, source: "CUR" })).perms);
    for (const set of ["WEB", "ALL"] as const) {
      const t = await treeOf(api, VIEWER, set);
      // 설비 = 설비 현황 20 · 점검 26 · 정비 28 · 예비품 18(+ 사례 줄) — 오브젝트는 92개
      expect(t.screensUnder.get("mas")).toHaveLength(92);
      expect(t.menusUnder.get("mas")).toHaveLength(set === "WEB" ? 93 : 94);
      const rows = rowsOf(t, viewerPerm);
      const mod = rows.find((r) => r.MENU_ID === "mas")!;
      expect([mod.SCREEN_CNT, mod.REG_CNT, mod.REG]).toEqual([92, 20, "P"]);
      expect(rows.find((r) => r.MENU_ID === "mas-3")?.SCREEN_CNT).toBe(19);
    }
    // MOBIL 만 고르면 설비 모듈 아래 오브젝트는 하나
    const mob = await treeOf(api, VIEWER, "MOBIL");
    expect(rowsOf(mob, viewerPerm).find((r) => r.MENU_ID === "mas")?.SCREEN_CNT).toBe(1);
  });
});

describe("상태 — 트리 키·셋 실어 부르기·기억·오브젝트 단위 체크", () => {
  let root: Root;
  let host: HTMLElement;
  let state: BenchState;
  let api: PermBenchApi;
  const Probe = () => {
    state = useBenchState(api);
    return null;
  };
  const wait = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
  const mount = async () => {
    await act(async () => {
      root.render(createElement(TabPageContext.Provider, { value: { pageId: "mcm:csa/commPermBench", serviceId: "", tabId: "t1" } }, createElement(Probe)));
    });
    await wait();
  };
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.stubGlobal("localStorage", memoryStorage());
    api = createMockPermBenchApi({ latencyMs: 0 });
    host = document.createElement("div");
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("트리 키에 셋이 든다 — 셋을 빼면 키를 읽지 않는다", () => {
    expect(roleTreeKey("R#1", "MOBIL")).toBe("r:R#1#MOBIL");
    expect(parseTreeKey(roleTreeKey("R#1", "MOBIL"))).toEqual({ kind: "r", id: "R#1", set: "MOBIL", spec: "" });
    expect(parseTreeKey(userTreeKey("u1", "ALL"))).toEqual({ kind: "u", id: "u1", set: "ALL", spec: "" });
    // 끈 그룹·역할 꼬리(눈 아이콘, 2026-12-01)
    const spec = offSpec({ groups: new Set(["G2", "G1"]), roles: new Set(["R1"]) });
    expect(spec).toBe("!g=G1,G2;r=R1");
    expect(parseTreeKey(userTreeKey("u1", "WEB", spec))).toEqual({ kind: "u", id: "u1", set: "WEB", spec });
    expect(offParams(spec)).toEqual({ offGroupIds: "G1,G2", offRoleIds: "R1" });
    expect(offParams(offSpec({ groups: new Set(), roles: new Set(["R1"]) }))).toEqual({ offRoleIds: "R1" });
    expect(offSpec({ groups: new Set(), roles: new Set() })).toBe("");
    // 켠 그룹·역할(받았다고 보고 더함)은 꼬리 뒤에 ag·ar 로 붙는다
    const on = offSpec({ groups: new Set(), roles: new Set(["R1"]), onGroups: new Set(["G9"]), onRoles: new Set(["R8", "R7"]) });
    expect(on).toBe("!g=;r=R1;ag=G9;ar=R7,R8");
    expect(offParams(on)).toEqual({ offRoleIds: "R1", onGroupIds: "G9", onRoleIds: "R7,R8" });
    expect(parseTreeKey(userTreeKey("u1", "WEB", on))).toEqual({ kind: "u", id: "u1", set: "WEB", spec: on });
    expect(explainObjectOf(explainKey("u1", "objA", spec))).toBe("objA");
    expect(parseTreeKey("r:R1")).toBeNull();
    expect(parseTreeKey("r:#WEB")).toBeNull();
  });

  it("기본 WEB 으로 부르고, 「전체」를 고르면 빈 menuTp 로 셋마다 따로 읽는다 · 사람 기준 미리보기 트리도 같은 셋", async () => {
    const spy = vi.spyOn(api, "searchMenuTree");
    await mount();
    expect(state.sel.menuSet).toBe("WEB");
    const { roleId, userId } = state.sel;
    expect(spy.mock.calls.some((c) => c[0].roleId === roleId && c[0].menuTp === "WEB")).toBe(true);
    expect(spy.mock.calls.some((c) => c[0].userId === userId && c[0].menuTp === "WEB")).toBe(true);
    expect(state.data.menuTrees.has(roleTreeKey(roleId!, "WEB"))).toBe(true);

    await act(async () => state.actions.setMenuSet("ALL"));
    await wait();
    expect(state.sel.menuSet).toBe("ALL");
    expect(spy.mock.calls.some((c) => c[0].roleId === roleId && c[0].menuTp === "")).toBe(true);
    expect(spy.mock.calls.some((c) => c[0].userId === userId && c[0].menuTp === "")).toBe(true);
    expect(state.data.menuTrees.has(roleTreeKey(roleId!, "ALL"))).toBe(true);
    expect(state.data.menuTrees.has(userTreeKey(userId!, "ALL"))).toBe(true);
    // WEB 트리는 그대로 남는다(되돌리면 다시 부르지 않는다)
    const before = spy.mock.calls.length;
    await act(async () => state.actions.setMenuSet("WEB"));
    await wait();
    expect(spy.mock.calls.length).toBe(before);
  });

  it("고른 셋은 역할 기준에서도 같고, 다시 열어도 남는다(저장소가 막혀도 WEB 으로 돈다)", async () => {
    await mount();
    await act(async () => state.actions.setMenuSet("MOBIL"));
    expect(window.localStorage.getItem(`${MENU_SET_KEY_PREFIX}last`)).toBe("MOBIL");
    await act(async () => state.actions.setBy("role"));
    await wait();
    expect(state.sel.by).toBe("role");
    expect(state.sel.menuSet).toBe("MOBIL");
    expect(state.data.menuTrees.has(roleTreeKey(state.sel.roleId!, "MOBIL"))).toBe(true);

    act(() => root.unmount());
    root = createRoot(host);
    await mount();
    expect(state.sel.menuSet).toBe("MOBIL");

    window.localStorage.setItem(`${MENU_SET_KEY_PREFIX}last`, "PHONE");
    expect(loadMenuSet()).toBe("WEB");
    const get = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadMenuSet()).toBe("WEB");
    get.mockRestore();
    const set = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await act(async () => state.actions.setMenuSet("ALL"));
    expect(state.sel.menuSet).toBe("ALL");
    set.mockRestore();
  });

  it("셋을 바꿔 고른 화면이 그 셋에 없으면 그 셋의 첫 화면을 고른다 · 다른 셋 줄을 누르면 그 줄의 폴더를 편다", async () => {
    openBench("commRoleMng", VIEWER);
    await mount();
    expect(state.sel.menuSet).toBe("WEB");
    expect(state.sel.objectId).not.toBe(X);
    await act(async () => state.actions.setMenuSet("MOBIL"));
    await wait();
    // MOBIL 셋의 화면은 사례 오브젝트 하나
    expect(state.sel.objectId).toBe(X);

    await act(async () => state.actions.setMenuSet("ALL"));
    await wait();
    await act(async () => state.actions.collapseAll());
    // WEB 트리가 먼저 캐시에 있어도 누른 줄(MOBIL)이 든 트리로 위 폴더를 찾는다
    await act(async () => state.actions.selectObject(X, MULTI_PLACE_MOBIL));
    expect(state.sel.open.has(MOBIL_ONLY_FOLDER)).toBe(true);
    expect(state.sel.open.has("mas-2")).toBe(false);
  });

  it("원래 프로그램에서 연 화면이 기억한 셋에 없으면 「전체」로 바꿔 그 화면을 연다(기억한 값은 그대로)", async () => {
    window.localStorage.setItem(`${MENU_SET_KEY_PREFIX}last`, "MOBIL");
    const web = await treeOf(api, MAINT, "WEB");
    const target = [...web.byObject.values()].find((m) => m.OBJECT_ID !== X && m.PARENT_MENU_ID === "mas-1")!;
    openBench("commRoleMng", MAINT, target.OBJECT_ID!);
    await mount();
    await wait();
    expect(state.sel).toMatchObject({ by: "role", roleId: MAINT, objectId: target.OBJECT_ID, menuSet: "ALL", reveal: null });
    expect(state.sel.open.has("mas-1")).toBe(true);
    expect(window.localStorage.getItem(`${MENU_SET_KEY_PREFIX}last`)).toBe("MOBIL");
  });

  it("한 줄을 체크하면 같은 오브젝트의 모든 줄이 함께 등록되고 「새로」 꼬리표도 모든 줄에 붙는다", async () => {
    window.localStorage.setItem(`${MENU_SET_KEY_PREFIX}last`, "ALL");
    openBench("commRoleMng", VIEWER, X);
    await mount();
    expect(state.sel).toMatchObject({ by: "role", roleId: VIEWER, menuSet: "ALL" });
    expect(state.canEdit).toBe(true);
    await act(async () => state.edit.toggleRegister([X], true));
    await wait();
    const tree = state.data.menuTrees.get(roleTreeKey(VIEWER, "ALL"))!;
    const base = state.data.rolePerms.get(VIEWER)!;
    const view = state.view.menuRolePerm!;
    expect(hasPerm(view.get(X))).toBe(true);
    const rows = flattenMenuRows(tree, {
      open: allOpen(tree), filter: "all", query: "", btnText: () => "",
      isReg: (oid) => hasPerm(view.get(oid)), changeOf: (oid) => permDiffKind(base.get(oid), view.get(oid)),
    }).filter((r) => r.OBJECT_ID === X);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => [r.REG, r.CHG])).toEqual([["Y", "add"], ["Y", "add"], ["Y", "add"]]);
    // 폴더 체크(설비 모듈)도 같은 오브젝트를 한 번만 넘긴다
    expect(tree.screensUnder.get("mas")!.filter((oid) => oid === X)).toHaveLength(1);
  });
});

describe("퍼미션 칸 — MENU_PATH 「외 N곳」", () => {
  const row = (roleId: string, extra: Partial<RolePermRow> = {}): RolePermRow => ({
    ROLE_ID: roleId, OBJECT_ID: X, OBJECT_NM: "정비 화면", MENU_PATH: "설비 › 정비", OBJ_BTN_PERM: "search,export", OBJ_POPUP_PERM: "eqpPop",
    OBJ_READ_PERM: "search", BTN_PERM: "search", POPUP_PERM: "", DATA_PERM: null, MENU_CNT: 3, ...extra,
  });

  it("MENU_CNT 2 이상이면 「외 N곳」(N = MENU_CNT − 1), 한 곳·옛 서버면 경로만, 경로가 없으면 없음", () => {
    expect(menuPlaceText(row("R1"))).toBe("설비 › 정비 외 2곳");
    expect(menuPlaceText(row("R1", { MENU_CNT: 1 }))).toBe("설비 › 정비");
    expect(menuPlaceText(row("R1", { MENU_CNT: undefined }))).toBe("설비 › 정비");
    expect(menuPlaceText(row("R1", { MENU_PATH: "" }))).toBeNull();
  });

  it("한 응답에 역할 여러 개의 줄이 와도 줄마다 그 역할 값으로 쓴다 · 초안이 만든 빈 줄이면 다른 역할의 같은 오브젝트 줄", () => {
    const combined = [row("R1"), row("R2", { MENU_CNT: 2, MENU_PATH: "설비 › 예비품" }), row("R2", { OBJECT_ID: "o9", MENU_CNT: 1 })];
    const byRole = new Map<string, Map<string, RolePermRow>>();
    for (const r of combined) {
      const m = byRole.get(r.ROLE_ID) ?? new Map<string, RolePermRow>();
      m.set(r.OBJECT_ID, r);
      byRole.set(r.ROLE_ID, m);
    }
    expect(menuPlaceText(placeRowOf(X, [byRole.get("R1")?.get(X)], byRole.values()))).toBe("설비 › 정비 외 2곳");
    expect(menuPlaceText(placeRowOf(X, [byRole.get("R2")?.get(X)], byRole.values()))).toBe("설비 › 예비품 외 1곳");
    const synth = row("R3", { MENU_PATH: "", MENU_CNT: undefined });
    expect(menuPlaceText(placeRowOf(X, [synth, undefined], byRole.values()))).toBe("설비 › 정비 외 2곳");
    expect(placeRowOf("none", [undefined], byRole.values())).toBeUndefined();
  });

  describe("그리기", () => {
    let root: Root | null = null;
    let host: HTMLDivElement;
    beforeEach(() => {
      host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
    });
    afterEach(async () => {
      await act(async () => root?.unmount());
      root = null;
      host.remove();
    });
    async function show(bench: BenchIndex, el: ReactNode) {
      const ctx = { bench, base: bench, canLink: false, isSysadmin: false };
      await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(BenchContext.Provider, { value: ctx }, el))));
    }

    it("퍼미션 칸이 「메뉴 위치 설비 › 정비 외 2곳」을 보인다", async () => {
      const api = createMockPermBenchApi();
      const bench = indexBench(await api.searchBench({}));
      const perms = new Map([[MAINT, toRolePermMap((await api.searchRolePerm({ roleId: MAINT, source: "CUR" })).perms)]]);
      await show(
        bench,
        createElement(PermCol, {
          by: "role", userId: null, roleId: MAINT, objectId: X, objectName: "정비 화면", allowed: { btn: ["search", "export"], popup: [] }, objUnused: false,
          rolePerms: perms, basePerms: perms, canEdit: false, onGoRole: () => {}, onSetPerm: () => {}, onResetPerm: () => {},
        }),
      );
      expect(host.querySelector(".pb-mplace")?.textContent).toBe("메뉴 위치 설비 › 정비 외 2곳");
    });

    it("메뉴 칸 「메뉴 셋」 고르기: WEB · MOBIL · 전체, 고른 값을 알린다", async () => {
      const api = createMockPermBenchApi();
      const bench = indexBench(await api.searchBench({}));
      const onMenuSet = vi.fn();
      const noop = () => {};
      await show(
        bench,
        createElement(MenuCol, {
          roleId: VIEWER, objectId: null, menuId: null, tree: undefined, rolePerm: undefined, basePerm: undefined, failed: false,
          open: new Set<string>(), mfilter: "all", menuSet: "MOBIL", unusedObjs: new Set<string>(), canEdit: false,
          onSelectObject: noop, onToggleOpen: noop, onExpandAll: noop, onCollapseAll: noop, onFilter: noop, onMenuSet, onToggleRegister: noop, onRetry: noop,
        }),
      );
      const seg = host.querySelector('[data-testid="pb-menu-set"]');
      expect(seg).not.toBeNull();
      const inputs = [...seg!.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
      expect(inputs.map((i) => i.value)).toEqual(["WEB", "MOBIL", "ALL"]);
      expect(inputs.find((i) => i.checked)?.value).toBe("MOBIL");
      expect(seg!.textContent).toContain("전체");
      await act(async () => inputs[2].click());
      expect(onMenuSet).toHaveBeenCalledWith("ALL");
    });
  });
});
