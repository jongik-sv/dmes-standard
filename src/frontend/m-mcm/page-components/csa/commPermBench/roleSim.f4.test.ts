/** role-dedup F4 — 역할 칸 칩 판정, searchRoleSimilar 지연·1회 호출, 「이 화면을 가진 역할」 SYSADMIN 분리. */
import { describe, expect, it, vi } from "vitest";
import { loadRoleSim, roleSimChips, splitObjRoles, type ObjRoleRow, type RoleSimRow } from "./ObjRolesPanel";
import { PERM_SYSADMIN_ROLE_ID } from "./types";

const row = (p: Partial<RoleSimRow>): RoleSimRow => ({ ROLE_ID: "R1", SIM_ROLE_ID: "R2", SAME_PCT: null, SAME_YN: "N", FOLDER_CNT: 1, ...p });
const keys = (r: RoleSimRow) => roleSimChips(r).map((c) => c.text);

describe("roleSimChips", () => {
  it("동일 > 유사, 폴더는 따로 붙는다", () => {
    expect(keys(row({ SAME_YN: "Y", SAME_PCT: 100, FOLDER_CNT: 3 }))).toEqual(["동일 역할 있음", "폴더 3곳"]);
    expect(keys(row({ SAME_PCT: 92.34 }))).toEqual(["유사 92.3%"]);
    expect(keys(row({ SAME_PCT: 89.9, FOLDER_CNT: 2 }))).toEqual(["폴더 2곳"]);
    expect(keys(row({ SAME_PCT: 95, FOLDER_CNT: 1 }))).toEqual(["유사 95%"]);
    expect(keys(row({ SAME_PCT: 100, SAME_YN: "N" }))).toEqual(["동일 역할 있음"]);
  });
  it("SYSADMIN·자료 없음 = 칩 없음, 비슷한 역할 이름을 title 에 적는다", () => {
    expect(roleSimChips(row({ ROLE_ID: PERM_SYSADMIN_ROLE_ID, SAME_YN: "Y" }))).toEqual([]);
    expect(roleSimChips(undefined)).toEqual([]);
    expect(roleSimChips(row({ SAME_PCT: 91 }), () => "자재 담당")[0].title).toContain("자재 담당");
  });
});

describe("loadRoleSim", () => {
  it("api 하나당 한 번만 부르고, 실패하면 빈 Map 뒤 다시 시도한다", async () => {
    const ok = { searchRoleSimilar: vi.fn(async () => ({ roles: [row({ ROLE_ID: "A", SAME_PCT: 91 })] })) };
    const [m1, m2] = await Promise.all([loadRoleSim(ok), loadRoleSim(ok)]);
    expect(ok.searchRoleSimilar).toHaveBeenCalledTimes(1);
    expect(m1.get("A")?.SAME_PCT).toBe(91);
    expect(m2).toBe(m1);

    const bad = { searchRoleSimilar: vi.fn(async () => Promise.reject(new Error("x"))) };
    expect((await loadRoleSim(bad)).size).toBe(0);
    await loadRoleSim(bad);
    expect(bad.searchRoleSimilar).toHaveBeenCalledTimes(2);

    await loadRoleSim(ok, "after-apply");
    expect(ok.searchRoleSimilar).toHaveBeenCalledTimes(2);
  });
});

describe("splitObjRoles", () => {
  it("SYSADMIN 을 따로 빼고 나머지 순서는 그대로", () => {
    const r = (id: string, sys: "Y" | "N" = "N"): ObjRoleRow => ({ ROLE_ID: id, ROLE_NM: id, ROLE_USE_TP: "Y", BTN_PERM: "search", POPUP_PERM: null, SYSADMIN_YN: sys });
    const { admins, rest } = splitObjRoles([r("SYS", "Y"), r("B"), r("A")]);
    expect(admins.map((x) => x.ROLE_ID)).toEqual(["SYS"]);
    expect(rest.map((x) => x.ROLE_ID)).toEqual(["B", "A"]);
    expect(splitObjRoles([r("B")]).admins).toEqual([]);
  });
});
