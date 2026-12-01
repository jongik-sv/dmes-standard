/** @vitest-environment happy-dom */
/** 작업대 팀 모드 — 고르기(팀 표준 역할) · 읽기 · 사람 모드로 돌아오기, 사람 모드 역할 칸의 팀 표준 역할 잠금. JSX 없이 createElement 로 쓴다. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import { indexBench } from "./model";
import { BenchContext } from "./parts";
import { RoleCol } from "./RoleCol";
import { useBenchState, type BenchState } from "./useBenchState";
import { roleTreeKey } from "./useBenchData";
import type { PermBenchApi } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));

describe("useBenchState — 팀 모드", () => {
  let root: Root;
  let host: HTMLElement;
  let state: BenchState;
  let api: PermBenchApi;
  const Probe = () => {
    state = useBenchState(api);
    return null;
  };
  beforeEach(async () => {
    window.sessionStorage.clear();
    api = createMockPermBenchApi({ latencyMs: 0 });
    host = document.createElement("div");
    root = createRoot(host);
    await act(async () => {
      root.render(createElement(TabPageContext.Provider, { value: { pageId: "mcm:csa/commPermBench", serviceId: "", tabId: "t1" } }, createElement(Probe)));
    });
    await settle();
  });
  afterEach(() => act(() => root.unmount()));

  it("들어가면 역할을 비워 팀 표준 전부를 보고, 팀 표준 역할 퍼미션 · 뼈대 트리를 읽는다. 나오면 앞 사람 그룹 · 역할로 돌아간다", async () => {
    const before = { userId: state.sel.userId, groupId: state.sel.groupId, roleId: state.sel.roleId };
    expect(before.roleId).toBeTruthy();
    await act(async () => state.actions.setTeamMode(true));
    await act(async () => state.actions.selectTeam("MDM1"));
    await settle();
    expect([state.sel.team, state.sel.groupId, state.sel.roleId]).toEqual([true, null, null]);
    expect(state.team.teamCd).toBe("MDM1");
    expect(state.team.ready).toBe(true);
    expect([...state.team.roleIds].sort()).toEqual(["ROLE_APS_PLANNER", "ROLE_MDM_OWNER", "ROLE_VIEWER"]);
    for (const r of state.team.roleIds) expect(state.data.rolePerms.has(r)).toBe(true);
    expect(state.data.menuTrees.has(roleTreeKey(state.team.treeRoleId!, state.sel.menuSet))).toBe(true);
    // 「팀 전체」 메뉴 칸 「모두 펼치기」는 뼈대 트리로 펼친다
    await act(async () => state.actions.collapseAll());
    await act(async () => state.actions.expandAll());
    expect(state.sel.open.size).toBeGreaterThan(0);

    // 팀 표준 역할 고르기 = 그 역할을 주는 팀 표준 그룹도 함께(역할 칸은 팀 표준 역할 목록 그대로). 팀 표준 밖 역할은 고르지 않는다
    await act(async () => state.actions.selectTeamRole("ROLE_APS_PLANNER"));
    expect([state.sel.groupId, state.sel.roleId, state.sel.teamGroupOpen]).toEqual(["RG_PLAN_TEAM", "ROLE_APS_PLANNER", false]);
    await act(async () => state.actions.selectTeamRole("ROLE_QC_MANAGER"));
    expect(state.sel.roleId).toBe("ROLE_APS_PLANNER");

    // 그 그룹을 초안에서 팀 표준에서 빼면 고르기가 풀린다(팀 전체)
    await act(async () => state.draft.mutate((d) => new Map(d).set("DEPT_GRP|MDM1|RG_PLAN_TEAM", { TP: "DEPT_GRP", KEY1: "MDM1", KEY2: "RG_PLAN_TEAM", OP: "DEL", BTN_PERM: null, POPUP_PERM: null })));
    expect([state.sel.groupId, state.sel.roleId]).toEqual([null, null]);

    // 팀 표준 그룹 고르기 = 역할 칸이 그 그룹의 역할을 고친다(GRP_ROLE 초안)
    await act(async () => state.actions.selectTeamGroup("RG_MDM_TEAM"));
    expect([state.sel.groupId, state.sel.teamGroupOpen]).toEqual(["RG_MDM_TEAM", true]);
    await act(async () => state.edit.toggleGroupRole("ROLE_QC_MANAGER", true));
    expect(state.draft.draft.get("GRP_ROLE|RG_MDM_TEAM|ROLE_QC_MANAGER")?.OP).toBe("ADD");
    expect(state.team.roleIds).toContain("ROLE_QC_MANAGER");

    await act(async () => state.actions.setTeamMode(false));
    expect([state.sel.team, state.sel.userId, state.sel.groupId, state.sel.roleId]).toEqual([false, before.userId, before.groupId, before.roleId]);
  });

  it("사람 모드: 팀 표준으로 받는 그룹의 역할은 처리기도 초안에 담지 않는다", async () => {
    await act(async () => state.actions.selectUser("u0007"));
    await act(async () => state.actions.selectGroup("RG_PLAN_TEAM"));
    expect(state.sel.groupId).toBe("RG_PLAN_TEAM");
    await act(async () => state.edit.toggleGroupRole("ROLE_QC_MANAGER", true));
    expect(state.draft.draft.size).toBe(0);
  });
});

describe("사람 모드 역할 칸 — 팀 표준으로 받는 역할 잠금", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  it("팀 표준 역할 · 팀 표준 그룹의 역할은 잠긴 체크 + 「팀」 칩, 개인 소속과 겹치면 겹침 꼬리표", async () => {
    const bench = indexBench(await createMockPermBenchApi().searchBench({}));
    const noop = () => {};
    const render = (groupId: string) =>
      act(async () =>
        root.render(
          createElement(
            MantineProvider,
            null,
            createElement(
              BenchContext.Provider,
              { value: { bench, base: bench, canLink: false, isSysadmin: false } },
              createElement(RoleCol, { userId: "u0007", groupId, roleId: null, canEdit: true, onSelect: noop, onToggleGroupRole: noop }),
            ),
          ),
        ),
      );
    const box = (nm: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${nm}을(를) 그룹에 넣기"]`)!;
    const nameOf = (id: string) => bench.roleById.get(id)!.ROLE_NM;
    // 개인 소속 그룹이 아닌 그룹(품질팀)을 고름: 팀 표준으로 받는 역할만 잠긴다
    await render("RG_QC_TEAM");
    expect([box(nameOf("ROLE_APS_PLANNER")).checked, box(nameOf("ROLE_APS_PLANNER")).disabled]).toEqual([true, true]);
    expect(box(nameOf("ROLE_APS_PLANNER")).closest("span")?.getAttribute("title")).toContain("팀 표준으로 받는 역할 — 팀 모드에서 고칩니다");
    expect(box(nameOf("ROLE_QC_MANAGER")).disabled).toBe(false);
    const ownerRow = box(nameOf("ROLE_MDM_OWNER")).closest(".pb-pick")!;
    expect(ownerRow.querySelector(".pb-teamchip")?.textContent).toBe("팀");
    expect(ownerRow.textContent).toContain("개인 소속 겹침");
    expect(box(nameOf("ROLE_APS_PLANNER")).closest(".pb-pick")!.textContent).not.toContain("개인 소속 겹침");
    // 팀 표준으로 받는 그룹(생산관리팀)을 고름: 그 그룹의 역할 넣기 · 빼기 모두 잠근다
    await render("RG_PLAN_TEAM");
    expect(box(nameOf("ROLE_QC_MANAGER")).disabled).toBe(true);
    expect(box(nameOf("ROLE_QC_MANAGER")).closest("span")?.getAttribute("title")).toContain("팀 표준으로 받는 그룹의 역할");
  });
});
