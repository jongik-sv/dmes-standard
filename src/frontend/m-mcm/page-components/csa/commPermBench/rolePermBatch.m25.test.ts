/** @vitest-environment happy-dom */
/** m25 F1 — 역할 여러 개의 퍼미션 줄을 searchRolePerms 한 번으로 읽고 역할마다 캐시에 나눠 넣는다. JSX 없이 createElement 로 쓴다. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import { useBenchData, type BenchData } from "./useBenchData";
import type { PermBenchApi } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("useBenchData.ensureRolePerms — 역할 묶음 읽기(m25 F1)", () => {
  let root: Root;
  let host: HTMLElement;
  let data: BenchData;
  let api: PermBenchApi;
  const Probe = () => {
    data = useBenchData(api);
    return null;
  };
  const settle = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  const mount = async () => {
    await act(async () => {
      root.render(createElement(Probe));
    });
    await settle();
  };

  beforeEach(() => {
    api = createMockPermBenchApi({ latencyMs: 0 });
    host = document.createElement("div");
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  it("빠진 역할만 모아 한 번 부르고, 줄을 ROLE_ID 로 나눠 넣는다 — 줄 없는 역할도 빈 맵, 다시 고르면 부르지 않는다", async () => {
    const bench = await api.searchBench({});
    const withPerm = bench.roles.filter((r) => r.ROLE_ID !== "SYSADMIN" && r.PERM_CNT > 0).map((r) => r.ROLE_ID).slice(0, 3);
    expect(withPerm.length).toBe(3);
    const single = vi.spyOn(api, "searchRolePerm");
    const batch = vi.spyOn(api, "searchRolePerms");
    await mount();

    act(() => data.ensureRolePerms([withPerm[0], withPerm[1], withPerm[0], "", "NO_SUCH_ROLE"]));
    await settle();
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0].roleIds).toEqual([withPerm[0], withPerm[1], "NO_SUCH_ROLE"]);
    expect(single).not.toHaveBeenCalled();
    for (const id of withPerm.slice(0, 2)) {
      const want = (await api.searchRolePerms({ roleIds: [id], source: "CUR" })).perms;
      const got = data.rolePerms.get(id)!;
      expect([...got.keys()]).toEqual(want.map((r) => r.OBJECT_ID));
      expect([...got.values()].every((r) => r.ROLE_ID === id)).toBe(true);
    }
    expect(data.rolePerms.get("NO_SUCH_ROLE")?.size).toBe(0);

    batch.mockClear();
    act(() => data.ensureRolePerms([withPerm[1], withPerm[0], withPerm[2]]));
    await settle();
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0].roleIds).toEqual([withPerm[2]]);
  });

  it("실패하면 모은 역할마다 실패로 남기고 키를 풀어, 다시 요청하면 다시 부른다", async () => {
    const bench = await api.searchBench({});
    const [a, b] = bench.roles.filter((r) => r.ROLE_ID !== "SYSADMIN").map((r) => r.ROLE_ID);
    const orig = api.searchRolePerms.bind(api);
    const batch = vi.spyOn(api, "searchRolePerms").mockRejectedValueOnce(new Error("boom"));
    await mount();

    act(() => data.ensureRolePerms([a, b]));
    await settle();
    expect(data.hasFailed("p", a)).toBe(true);
    expect(data.hasFailed("p", b)).toBe(true);
    expect(data.error).toBe("boom");
    expect(data.rolePerms.has(a)).toBe(false);

    batch.mockImplementation(orig);
    act(() => data.ensureRolePerms([a, b]));
    await settle();
    expect(batch).toHaveBeenCalledTimes(2);
    expect(data.hasFailed("p", a)).toBe(false);
    expect(data.hasFailed("p", b)).toBe(false);
    expect(data.rolePerms.has(a) && data.rolePerms.has(b)).toBe(true);
  });
});
