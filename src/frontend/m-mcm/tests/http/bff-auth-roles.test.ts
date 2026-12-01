/**
 * getBffAuthContext 의 역할(S34, 2026-12-01) — OASIS 프록시가 X-Authenticated-Role 로 보내는 값.
 *  세션 쿠키 roles(로그인 때 값) 대신 권한 캐시의 지금 받는 역할. 모르면(캐시 없음 + BE 실패 · 옛 BE) 쿠키 roles·role.
 *  캐시 역할을 알면 role 을 비운다 — shared oasis-proxy 는 roles 가 비면 role 로 헤더를 채우기 때문이다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const token = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("next-auth/jwt", () => ({
  getToken: vi.fn(async () => token.value),
}));
const getUserRoles = vi.hoisted(() => vi.fn(async (): Promise<string[] | null> => null));
vi.mock("@/lib/auth/api-permission-cache", () => ({ getUserRoles }));

import { NextRequest } from "next/server";
import { getBffAuthContext } from "@/lib/http/bff-auth";

afterEach(() => {
  getUserRoles.mockReset();
});

const req = () => new NextRequest("http://bff.test/api/mcm/oasis/x/search", { method: "POST" });

describe("getBffAuthContext — 역할(S34)", () => {
  it("캐시 역할이 있으면 그것을 쓰고 쿠키 대표 역할은 넘기지 않는다", async () => {
    token.value = { sub: "u1", roles: ["SYSADMIN", "USER"], role: "sysadmin", name: "홍길동" };
    getUserRoles.mockResolvedValue(["USER"]);

    const ctx = await getBffAuthContext(req());

    expect(ctx).toEqual({ userId: "u1", role: undefined, roles: ["USER"], userName: "홍길동" });
    expect(getUserRoles).toHaveBeenCalledWith("u1", { roles: ["SYSADMIN", "USER"] });
  });

  it("캐시 역할이 빈 목록이면 빈 목록 그대로(role 로 채우지 않는다)", async () => {
    token.value = { sub: "u1", roles: ["SYSADMIN"], role: "sysadmin" };
    getUserRoles.mockResolvedValue([]);

    const ctx = await getBffAuthContext(req());

    expect(ctx?.roles).toEqual([]);
    expect(ctx?.role).toBeUndefined();
  });

  it("캐시 역할을 모르면 지금처럼 쿠키 roles·role", async () => {
    token.value = { sub: "u1", roles: ["PLANNER"], role: "viewer" };
    getUserRoles.mockResolvedValue(null);

    const ctx = await getBffAuthContext(req());

    expect(ctx?.roles).toEqual(["PLANNER"]);
    expect(ctx?.role).toBe("viewer");
  });
});
