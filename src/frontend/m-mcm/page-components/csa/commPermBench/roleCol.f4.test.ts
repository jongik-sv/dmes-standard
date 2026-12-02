/** @vitest-environment happy-dom */
/** role-dedup F4 — 역할 칸 칩(SimApiContext 지연 자료)과 「비교」 버튼, 「이 화면을 가진 역할」 렌더. */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { createMockPermBenchApi } from "./bench.fixture";
import { indexBench, type BenchIndex } from "./model";
import { BenchContext } from "./parts";
import { RoleAllCol, RoleCol } from "./RoleCol";
import { ObjRolesPanel, SimApiContext, type SimApi } from "./ObjRolesPanel";
import { PERM_SYSADMIN_ROLE_ID } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

async function show(bench: BenchIndex, sim: SimApi | null, el: ReactNode) {
  const ctx = { bench, base: bench, canLink: false, isSysadmin: true };
  await act(async () =>
    root!.render(
      createElement(DmesUiProvider, null, createElement(SimApiContext.Provider, { value: sim }, createElement(BenchContext.Provider, { value: ctx }, el))),
    ),
  );
  await act(async () => undefined); // 지연 자료 반영
}

describe("RoleAllCol 칩·비교", () => {
  it("searchRoleSimilar 결과로 칩을 붙이고, 비교 버튼이 고른 역할을 넘긴다", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const [a, b] = bench.roles.filter((r) => r.ROLE_ID !== PERM_SYSADMIN_ROLE_ID);
    const sim: SimApi = {
      searchRoleSimilar: vi.fn(async () => ({
        roles: [
          { ROLE_ID: a.ROLE_ID, SIM_ROLE_ID: b.ROLE_ID, SAME_PCT: 100, SAME_YN: "Y" as const, FOLDER_CNT: 1 },
          { ROLE_ID: b.ROLE_ID, SIM_ROLE_ID: a.ROLE_ID, SAME_PCT: 93.5, SAME_YN: "N" as const, FOLDER_CNT: 3 },
        ],
      })),
    };
    const onCompare = vi.fn();
    await show(bench, sim, createElement(RoleAllCol, { roleId: a.ROLE_ID, onSelect: () => undefined, onCompare }));
    const text = host.textContent ?? "";
    expect(text).toContain("동일");
    expect(text).toContain("유사 93.5%");
    // 폴더 수 칩은 역할 칸에 두지 않는다(2026-12-01)
    expect(text).not.toContain("폴더 3곳");
    const btn = host.querySelector<HTMLButtonElement>('button[aria-label="고른 역할을 비슷한 역할과 비교"]');
    expect(btn).not.toBeNull();
    await act(async () => btn!.click());
    expect(onCompare).toHaveBeenCalledWith(a.ROLE_ID);
  });

  it("SimApi 가 없으면 칩·비교 버튼 없음(옛 화면 그대로)", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    await show(bench, null, createElement(RoleAllCol, { roleId: null, onSelect: () => undefined }));
    expect(host.querySelector(".pb-st.del")).toBeNull();
    expect(host.querySelector('button[aria-label="고른 역할을 비슷한 역할과 비교"]')).toBeNull();
  });
});

describe("ObjRolesPanel", () => {
  it("누르면 searchObjRoles 로 읽고 SYSADMIN 을 맨 위 따로 그린다", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const sim: SimApi = {
      searchObjRoles: vi.fn(async () => ({
        roles: [
          { ROLE_ID: PERM_SYSADMIN_ROLE_ID, ROLE_NM: "시스템 관리자", ROLE_USE_TP: "Y" as const, BTN_PERM: null, POPUP_PERM: null, SYSADMIN_YN: "Y" as const },
          { ROLE_ID: "R_X", ROLE_NM: "엑스", ROLE_USE_TP: "N" as const, BTN_PERM: "search,save", POPUP_PERM: null, SYSADMIN_YN: "N" as const },
        ],
      })),
    };
    await show(bench, sim, createElement(ObjRolesPanel, { objectId: "OBJ1", objectName: "화면1" }));
    const btn = [...host.querySelectorAll("button")].find((x) => x.textContent === "역할 찾기");
    expect(btn).toBeDefined();
    await act(async () => btn!.click());
    await act(async () => undefined);
    expect(sim.searchObjRoles).toHaveBeenCalledWith({ objectId: "OBJ1" });
    const lis = [...host.querySelectorAll('[data-testid="pb-obj-roles"] li')].map((x) => x.textContent ?? "");
    expect(lis[0]).toContain("모든 버튼");
    expect(lis[1]).toContain("search,save");
    expect(lis[1]).toContain("사용 안 함");
    expect(host.textContent).toContain("모든 역할 중 1개");
  });

  it("찾는 중에 화면을 바꾸면 옛 화면 응답을 그리지 않는다", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    let resolve: (v: { roles: [] }) => void = () => undefined;
    const sim: SimApi = { searchObjRoles: vi.fn(() => new Promise<{ roles: [] }>((r) => (resolve = r))) };
    await show(bench, sim, createElement(ObjRolesPanel, { objectId: "OBJ1", objectName: "화면1" }));
    const btn = [...host.querySelectorAll("button")].find((x) => x.textContent === "역할 찾기");
    await act(async () => btn!.click());
    await show(bench, sim, createElement(ObjRolesPanel, { objectId: "OBJ2", objectName: "화면2" }));
    await act(async () => resolve({ roles: [] }));
    expect(host.textContent).toContain("역할 찾기");
    expect(host.textContent).not.toContain("퍼미션 줄이 있는 역할이 없습니다");
  });
});

describe("RoleCol 다른 그룹에서 받은 역할·그룹 칩·눈(2026-12-01)", () => {
  it("다른 소속 그룹에서 받은 역할은 체크·잠김, 역할 뒤 그룹 한 글자 칩, 안 받은 역할 눈은 켜면 더한다", async () => {
    const raw = indexBench(await createMockPermBenchApi().searchBench({}));
    const [gA, gB] = raw.groups;
    const [r1, r2, r3] = raw.roles.filter((r) => r.ROLE_ID !== PERM_SYSADMIN_ROLE_ID);
    const u = raw.users[0].USER_ID;
    const bench: BenchIndex = {
      ...raw,
      userGroups: new Map([[u, [gA.ROLE_GROUP_ID, gB.ROLE_GROUP_ID]]]),
      groupRoles: new Map([[gA.ROLE_GROUP_ID, [r1.ROLE_ID]], [gB.ROLE_GROUP_ID, [r2.ROLE_ID]]]),
    };
    const onToggleOff = vi.fn();
    await show(bench, null, createElement(RoleCol, {
      userId: u, groupId: gB.ROLE_GROUP_ID, roleId: r2.ROLE_ID, canEdit: true,
      onSelect: () => undefined, onToggleGroupRole: () => undefined,
      sim: { off: new Set<string>(), on: new Set<string>() }, onToggleOff,
    }));
    const box = (r: { ROLE_NM: string }) => host.querySelector<HTMLInputElement>(`input[aria-label="${r.ROLE_NM}을(를) 그룹에 넣기"]`)!;
    // r1 = 고른 그룹(gB)에는 없지만 gA 에서 받음 → 체크·잠김
    expect(box(r1).checked).toBe(true);
    expect(box(r1).disabled).toBe(true);
    expect(box(r2).checked).toBe(true);
    expect(box(r2).disabled).toBe(false);
    expect(box(r3).checked).toBe(false);
    // 그룹 칩 = 그 사람에게 그 역할을 주는 그룹 이름 첫 글자
    const row1 = box(r1).closest(".pb-pick")!;
    expect(row1.querySelector(".pb-gones")?.textContent).toBe([...gA.ROLE_GROUP_NM][0]);
    expect(box(r3).closest(".pb-pick")!.querySelector(".pb-gones")).toBeNull();
    // 눈: 받은 역할 = 켜짐, 안 받은 역할 = 흐림. 안 받은 역할 눈을 누르면 held=false 로 부른다
    expect(row1.querySelector(".pb-eye")?.className).toBe("pb-eye");
    const eye3 = box(r3).closest(".pb-pick")!.querySelector<HTMLButtonElement>(".pb-eye")!;
    expect(eye3.className).toContain("is-idle");
    await act(async () => eye3.click());
    expect(onToggleOff).toHaveBeenCalledWith(r3.ROLE_ID, false);
  });
});
