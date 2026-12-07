/** 작업대 팀 모드 — 팀 표준 → 역할 · 메뉴 · 버튼 계산(teamView.ts). */
import { describe, expect, it } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import { overlayBench, overlayRolePerms, permBaseOf, setDeptGroup, setLink, setPerm } from "./draft";
import { buildMenuTree, indexBench, toRolePermMap, type RolePermMap } from "./model";
import { withTeamStd } from "./teamList";
import {
  activeTeamRoleIds,
  isTeamGroupOf,
  isTeamStdBlocked,
  previewTreesOf,
  teamEmptyText,
  teamHeldRolesOf,
  teamMenuTree,
  teamPermOf,
  teamRoleRows,
  teamRolesOf,
  unionRolePerm,
} from "./teamView";
import type { BenchMenuRow, RolePermRow } from "./types";

const load = async () => indexBench(await createMockPermBenchApi().searchBench({}));

const perm = (roleId: string, objectId: string, btn: string | null, popup: string | null = null): RolePermRow => ({
  ROLE_ID: roleId, OBJECT_ID: objectId, OBJECT_NM: objectId, MENU_PATH: `모듈 › ${objectId}`,
  OBJ_BTN_PERM: "search,save,delete", OBJ_POPUP_PERM: "itemPop,userPop", OBJ_READ_PERM: "search",
  BTN_PERM: btn, POPUP_PERM: popup, DATA_PERM: null,
});
const permsOf = (rows: RolePermRow[]): Map<string, RolePermMap> => {
  const by = new Map<string, RolePermRow[]>();
  for (const r of rows) by.set(r.ROLE_ID, [...(by.get(r.ROLE_ID) ?? []), r]);
  return new Map([...by].map(([k, v]) => [k, toRolePermMap(v)]));
};
const menu = (id: string, parent: string | null, objectId: string | null, extra: Partial<BenchMenuRow> = {}): BenchMenuRow => ({
  MENU_ID: id, PARENT_MENU_ID: parent, MENU_NM: id, OBJECT_ID: objectId, SORT_SEQ: null, SHOW_TP: "Y", USE_TP: "Y",
  VISIBLE: "N", REASON: "NO_PERM", OBJ_USE_TP: objectId ? "Y" : null, ...extra,
});

describe("팀 표준 → 역할", () => {
  it("팀 표준 그룹의 역할을 그룹 순서로, 겹치는 역할은 한 번(주는 그룹을 모두 단다)", async () => {
    const idx = await load();
    expect(teamRolesOf(idx, "MDM1").map((r) => [r.roleId, r.groups])).toEqual([
      ["ROLE_MDM_OWNER", ["RG_MDM_TEAM"]],
      ["ROLE_VIEWER", ["RG_MDM_TEAM", "RG_PLAN_TEAM"]],
      ["ROLE_APS_PLANNER", ["RG_PLAN_TEAM"]],
    ]);
    expect(activeTeamRoleIds(idx, "MDM1")).toEqual(["ROLE_MDM_OWNER", "ROLE_VIEWER", "ROLE_APS_PLANNER"]);
    expect(teamRolesOf(idx, null)).toEqual([]);
  });

  it("초안 DEPT_GRP 넣기 · 빼기가 역할에 바로 든다(팀 화면 색인 withTeamStd)", async () => {
    const idx = await load();
    const stds = new Map([["MDM1", { groups: ["RG_MDM_TEAM", "RG_PLAN_TEAM"], blocked: new Set<string>() }]]);
    const base = withTeamStd(idx, [], stds);
    let d = setDeptGroup(new Map(), "MDM1", "RG_QC_LEAD", true, false);
    d = setDeptGroup(d, "MDM1", "RG_PLAN_TEAM", false, true);
    const view = withTeamStd(overlayBench(idx, d), [], stds, [...d.values()]);
    expect(activeTeamRoleIds(view, "MDM1")).toEqual(["ROLE_MDM_OWNER", "ROLE_VIEWER", "ROLE_QC_MANAGER"]);
    const rows = teamRoleRows(view, base, "MDM1");
    expect(rows.map((r) => [r.roleId, r.chg])).toEqual([
      ["ROLE_MDM_OWNER", null],
      ["ROLE_VIEWER", null],
      ["ROLE_QC_MANAGER", "add"],
      ["ROLE_APS_PLANNER", "del"],
    ]);
    // ROLE_VIEWER 는 이제 RG_MDM_TEAM 으로만 받는다
    expect(rows[1].groups).toEqual(["RG_MDM_TEAM"]);
  });

  it("팀 표준이 없는 팀 = 역할 없음(초안에서 모두 빼도 같다)", async () => {
    const idx = await load();
    expect(teamRolesOf(idx, "NOPE")).toEqual([]);
    let d = setDeptGroup(new Map(), "MDM1", "RG_MDM_TEAM", false, true);
    d = setDeptGroup(d, "MDM1", "RG_PLAN_TEAM", false, true);
    const view = overlayBench(idx, d);
    expect(teamRolesOf(view, "MDM1")).toEqual([]);
    const rows = teamRoleRows(view, idx, "MDM1");
    expect(rows.length).toBe(3);
    expect(rows.every((r) => r.chg === "del")).toBe(true);
  });

  it("사용 안 함 그룹으로만 받는 역할 · 사용 안 함 역할은 계산에서 빠지고, 팀 표준 불가 그룹 역할은 받는다(서버와 같다)", async () => {
    const idx = await load();
    let d = setDeptGroup(new Map(), "LOG1", "RG_MDM_PARTNER", true, false); // 사용 안 함 그룹
    d = setDeptGroup(d, "LOG1", "RG_ADMIN", true, false); // 시스템 관리자 그룹 = 팀 표준 불가
    const view = overlayBench(idx, d);
    const rows = teamRolesOf(view, "LOG1");
    const editor = rows.find((r) => r.roleId === "ROLE_MDM_EDITOR")!;
    expect([editor.active, editor.groupOff]).toEqual([false, true]);
    const admin = rows.find((r) => r.roleId === "SYSADMIN")!;
    expect([admin.active, admin.blocked]).toEqual([true, true]);
    expect(isTeamStdBlocked(view, "RG_ADMIN")).toBe(true);
    expect(isTeamStdBlocked(view, "RG_QC_LEAD", new Set(["RG_QC_LEAD"]))).toBe(true);
    expect(isTeamStdBlocked(view, "RG_QC_LEAD")).toBe(false);
    // 역할을 사용 안 함으로 바꾼 초안
    const off = overlayBench(idx, new Map([["ROLE|ROLE_QC_INSPECTOR|", { TP: "ROLE", KEY1: "ROLE_QC_INSPECTOR", KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null, USE_TP: "N" }]]) as never);
    expect(activeTeamRoleIds(off, "QC1")).toEqual(["ROLE_VIEWER"]);
  });

  it("그룹 ↔ 역할 초안(GRP_ROLE)도 팀 역할에 든다", async () => {
    const idx = await load();
    const view = overlayBench(idx, setLink(new Map(), "GRP_ROLE", "RG_QC_TEAM", "ROLE_QC_MANAGER", true, false));
    expect(activeTeamRoleIds(view, "QC1")).toEqual(["ROLE_QC_INSPECTOR", "ROLE_VIEWER", "ROLE_QC_MANAGER"]);
  });
});

describe("팀 표준 → 퍼미션 · 메뉴 · 버튼", () => {
  const perms = permsOf([
    perm("R1", "OBJ_A", "search"),
    perm("R2", "OBJ_A", "save,search", "itemPop"),
    perm("R2", "OBJ_B", "search"),
    { ...perm("R1", "OBJ_C", null), OBJ_BTN_PERM: "search" }, // 퍼미션 없는 빈 줄(폴더로 읽은 줄)
  ]);

  it("역할 퍼미션 합: 값은 합치고, 빈 줄은 퍼미션 줄이 있으면 덮는다. 다 읽지 않았으면 undefined", () => {
    const u = unionRolePerm(["R1", "R2"], perms)!;
    expect(u.get("OBJ_A")).toMatchObject({ BTN_PERM: "search,save", POPUP_PERM: "itemPop" });
    expect(u.get("OBJ_B")?.BTN_PERM).toBe("search");
    expect(u.get("OBJ_C")?.BTN_PERM).toBeNull();
    expect(unionRolePerm(["R1", "R9"], perms)).toBeUndefined();
    expect(unionRolePerm(["SYSADMIN"], perms)?.size).toBe(0);
  });

  it("메뉴 트리: 쓰는 역할 하나라도 퍼미션 줄이 있으면 보이고, 메뉴 · 오브젝트 사용 안 함이면 안 보인다", () => {
    const skeleton = buildMenuTree([
      menu("M", null, null),
      menu("F", "M", null),
      menu("S_A", "F", "OBJ_A"),
      menu("S_B", "F", "OBJ_B", { SHOW_TP: "N" }),
      menu("S_C", "F", "OBJ_C"),
      menu("S_X", "F", "OBJ_X", { OBJ_USE_TP: "N" }),
    ]);
    const t = teamMenuTree(skeleton, ["R1", "R2"], perms)!;
    const vis = (id: string) => [t.byId.get(id)?.VISIBLE, t.byId.get(id)?.REASON];
    expect(vis("S_A")).toEqual(["Y", null]);
    expect(vis("S_B")).toEqual(["Y", "MENU_HIDDEN"]);
    expect(vis("S_C")).toEqual(["N", "NO_PERM"]);
    expect(vis("S_X")).toEqual(["N", "OBJ_UNUSED"]);
    // R1 만이면 OBJ_B 는 안 보인다
    expect(teamMenuTree(skeleton, ["R1"], perms)!.byId.get("S_B")?.VISIBLE).toBe("N");
    // 역할 없음 · SYSADMIN
    expect(teamMenuTree(skeleton, [], perms)!.byId.get("S_A")?.REASON).toBe("NO_ROLE");
    expect(teamMenuTree(skeleton, ["SYSADMIN"], perms)!.byId.get("S_C")?.VISIBLE).toBe("Y");
    expect(teamMenuTree(skeleton, ["R9"], perms)).toBeUndefined();
  });

  it("버튼: 값마다 켠 역할을 모으고, 초안 퍼미션(화면 초안)도 바로 든다", async () => {
    const idx = await load();
    const allowed = { btn: ["search", "save", "delete"], popup: ["itemPop", "userPop"] };
    const r = teamPermOf(idx, ["R1", "R2"], perms, "OBJ_A", allowed, false);
    expect([...r.btn]).toEqual([["search", ["R1", "R2"]], ["save", ["R2"]], ["delete", []]]);
    expect(r.popup.get("itemPop")).toEqual(["R2"]);
    expect(teamPermOf(idx, ["R1", "R2"], perms, "OBJ_A", allowed, true).btn.get("search")).toEqual([]);
    const base = permBaseOf(perms.get("R1")?.get("OBJ_A"));
    const d = setPerm(new Map(), "R1", "OBJ_A", ["search", "delete"], [], base.ai, base);
    const view = overlayRolePerms(perms, [...d.values()]);
    expect(teamPermOf(idx, ["R1", "R2"], view, "OBJ_A", allowed, false).btn.get("delete")).toEqual(["R1"]);
  });
});

describe("사람 기준 역할 칸 — 팀 표준으로 받는 역할 잠금", () => {
  it("팀 표준 그룹이 주는 역할만 잠그고, 개인 소속 그룹으로도 받으면 겹침으로 단다", async () => {
    const idx = await load();
    const held = teamHeldRolesOf(idx, "u0007");
    expect(Object.fromEntries([...held].map(([r, v]) => [r, v]))).toEqual({
      ROLE_MDM_OWNER: { teamGroups: ["RG_MDM_TEAM"], overlap: true },
      ROLE_VIEWER: { teamGroups: ["RG_MDM_TEAM", "RG_PLAN_TEAM", "RG_MAINT"], overlap: true },
      ROLE_APS_PLANNER: { teamGroups: ["RG_PLAN_TEAM"], overlap: false },
      ROLE_MAINT: { teamGroups: ["RG_MAINT"], overlap: false },
    });
    expect(isTeamGroupOf(idx, "u0007", "RG_PLAN_TEAM")).toBe(true);
    expect(isTeamGroupOf(idx, "u0007", "RG_MDM_TEAM")).toBe(true);
    expect(isTeamGroupOf(idx, "u0007", "RG_QC_TEAM")).toBe(false);
    expect(isTeamGroupOf(idx, null, "RG_PLAN_TEAM")).toBe(false);
  });

  it("휴직 · 팀 없는 사람은 잠그지 않는다", async () => {
    const idx = await load();
    expect(teamHeldRolesOf(idx, "u0009").size).toBe(0);
    const noTeam = idx.users.find((u) => !idx.teams?.byUser.has(u.USER_ID))!.USER_ID;
    expect(teamHeldRolesOf(idx, noTeam).size).toBe(0);
    expect(teamHeldRolesOf(idx, null).size).toBe(0);
  });

  it("초안에서 팀 표준을 빼면 그 역할 잠금도 풀린다(넣으면 잠긴다)", async () => {
    const idx = await load();
    let d = setDeptGroup(new Map(), "MDM1", "RG_PLAN_TEAM", false, true);
    d = setDeptGroup(d, "MDM1", "RG_QC_LEAD", true, false);
    const held = teamHeldRolesOf(overlayBench(idx, d), "u0007");
    expect(held.has("ROLE_APS_PLANNER")).toBe(false);
    expect(held.get("ROLE_QC_MANAGER")).toEqual({ teamGroups: ["RG_QC_LEAD"], overlap: false });
  });
});

describe("팀 모드 빈 안내", () => {
  it("팀 없음 · 읽는 중 · 팀 표준 없음 · 역할 없음 · 보일 것 있음", () => {
    expect(teamEmptyText(null, true, 0, 0)).toBe("팀을 고릅니다.");
    expect(teamEmptyText("T1", false, 0, 0)).toBe("팀 표준을 읽는 중입니다.");
    expect(teamEmptyText("T1", true, 0, 0)).toBe("이 팀은 팀 표준이 없습니다.");
    expect(teamEmptyText("T1", true, 1, 0)).toBe("팀 표준 그룹에 든 역할이 없습니다.");
    expect(teamEmptyText("T1", true, 1, 2)).toBeNull();
  });
});

describe("previewTreesOf — 미리보기에 넘길 트리", () => {
  const cur = { name: "cur" };
  const draft = { name: "draft" };

  it("사람·역할 기준 서버 초안 보기(DRAFT)는 초안 트리를 보이고 현재 트리와 비교한다", () => {
    expect(previewTreesOf("DRAFT", false, cur, draft)).toEqual({ cmp: true, tree: draft, baseTree: cur });
  });

  it("현재 보기는 현재 트리만 넘긴다", () => {
    expect(previewTreesOf("CUR", false, cur, draft)).toEqual({ cmp: false, tree: cur, baseTree: undefined });
  });

  it("팀 모드는 저장한 초안을 「초안」으로 볼 때도 뼈대 트리를 넘긴다(서버 초안 트리가 없어 「메뉴를 읽는 중」에서 멈추던 문제)", () => {
    expect(previewTreesOf("DRAFT", true, cur, undefined)).toEqual({ cmp: false, tree: cur, baseTree: undefined });
  });
});
