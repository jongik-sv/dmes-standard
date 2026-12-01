/**
 * BFF 권한 캐시 — perm-keys 응답의 roles(S34)와 만료 캐시 폴백 상한(S34b), 2026-12-01.
 *  S34: 세션 쿠키 roles 는 로그인 때 값이라 역할 그룹 소속이 끝나도 남는다 → perm-keys 의 지금 받는 역할을 권한키와 같은 항목·같은 60초로 담는다.
 *  S34b: 옛 동작은 BE 조회가 계속 실패하면 만료 캐시를 끝없이 썼다 → 만료 뒤 5분까지만, 넘으면 권한키 [] · 역할 null(쿠키 roles).
 * BE fetch 만 모의로 바꾼다. 시계는 가짜 시계로 움직인다. 사용자마다 다른 userId 를 써서 모듈 캐시가 시험끼리 섞이지 않게 한다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.BACKEND_CLIENT_KEY = "test-client-key";
  process.env.MCM_WAS_URL = "http://be.test";
});

import { getUserAccess, getUserPerms, getUserRoles, resolveRoles } from "@/lib/auth/api-permission-cache";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);
vi.spyOn(console, "warn").mockImplementation(() => {});

const T0 = new Date("2026-12-01T09:00:00+09:00").getTime();
const MIN = 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  fetchMock.mockReset();
});

function beReturns(data: Record<string, unknown>): void {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ success: true, data }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
}

function beFails(): void {
  fetchMock.mockResolvedValue(new Response("down", { status: 503 }));
}

describe("roles — perm-keys 의 지금 받는 역할", () => {
  it("권한키와 함께 담고 ROLE_ 접두를 뗀다(쿠키 roles 와 같은 표기, 중복 없음)", async () => {
    beReturns({ permKeys: ["mcm/a/search"], roles: ["ROLE_USER", "ROLE_PLANNER", "ROLE_USER"] });

    expect(await getUserAccess("r1", { roles: ["SYSADMIN"] })).toEqual({
      perms: ["mcm/a/search"],
      roles: ["USER", "PLANNER"],
    });
    // 첫 조회 헤더 = 쿠키 roles, 사용자 = userId (BE 는 userId 로만 계산한다)
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(fetchMock.mock.calls[0][0]).toBe("http://be.test/api/sec/perm-keys");
    expect(headers["X-Authenticated-User"]).toBe("r1");
    expect(headers["X-Authenticated-Role"]).toBe("SYSADMIN");
  });

  it("역할이 다 끝난 사람은 빈 목록(null 아님) — 호출부가 쿠키 roles 로 채우지 않는다", async () => {
    beReturns({ permKeys: [], roles: [] });

    expect(await getUserRoles("r2")).toEqual([]);
    expect(resolveRoles([], ["SYSADMIN"])).toEqual([]);
  });

  it("roles 를 주지 않는 옛 BE 면 null → 쿠키 roles", async () => {
    beReturns({ permKeys: ["mcm/a/search"] });

    expect(await getUserRoles("r3")).toBeNull();
    expect(resolveRoles(null, ["USER"])).toEqual(["USER"]);
  });

  it("60초 안에는 BE 를 다시 부르지 않고, 지나면 다시 불러 바뀐 역할을 본다", async () => {
    beReturns({ permKeys: ["mcm/a/search"], roles: ["ROLE_SYSADMIN", "ROLE_USER"] });
    expect(await getUserRoles("r4")).toEqual(["SYSADMIN", "USER"]);

    vi.setSystemTime(T0 + 59 * 1000);
    expect(await getUserRoles("r4")).toEqual(["SYSADMIN", "USER"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 소속 종료일이 지나 BE 가 SYSADMIN 을 빼고 준다
    beReturns({ permKeys: ["mcm/a/search"], roles: ["ROLE_USER"] });
    vi.setSystemTime(T0 + 61 * 1000);
    expect(await getUserRoles("r4")).toEqual(["USER"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("같은 사용자 동시 요청은 BE 1회", async () => {
    beReturns({ permKeys: ["k"], roles: ["ROLE_USER"] });

    const [a, b] = await Promise.all([getUserPerms("r5"), getUserRoles("r5")]);

    expect(a).toEqual(["k"]);
    expect(b).toEqual(["USER"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("로드 실패 — 만료 캐시 폴백 상한 5분(S34b)", () => {
  it("캐시가 없으면 권한키 [](fail-closed) · 역할 null(쿠키 roles)", async () => {
    beFails();

    expect(await getUserAccess("f1")).toEqual({ perms: [], roles: null });
  });

  it("만료 뒤 5분 안이면 만료 캐시(권한키·역할)를 쓴다", async () => {
    beReturns({ permKeys: ["mcm/a/search"], roles: ["ROLE_USER"] });
    await getUserAccess("f2");

    beFails();
    vi.setSystemTime(T0 + 1 * MIN + 5 * MIN); // 만료(1분) 뒤 정확히 5분
    expect(await getUserAccess("f2")).toEqual({ perms: ["mcm/a/search"], roles: ["USER"] });
  });

  it("만료 뒤 5분이 넘으면 권한키 [] · 역할 null — 만료 캐시를 끝없이 쓰지 않는다", async () => {
    beReturns({ permKeys: ["mcm/a/search"], roles: ["ROLE_SYSADMIN"] });
    await getUserAccess("f3");

    beFails();
    vi.setSystemTime(T0 + 1 * MIN + 5 * MIN + 1);
    expect(await getUserAccess("f3")).toEqual({ perms: [], roles: null });
  });

  it("실패 뒤 BE 가 돌아오면 다음 요청이 다시 채운다(실패는 캐시에 넣지 않는다)", async () => {
    beFails();
    expect(await getUserPerms("f4")).toEqual([]);

    beReturns({ permKeys: ["k"], roles: ["ROLE_USER"] });
    expect(await getUserAccess("f4")).toEqual({ perms: ["k"], roles: ["USER"] });
  });

  it("연결 오류(fetch 예외)도 같은 규칙", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

    expect(await getUserAccess("f5")).toEqual({ perms: [], roles: null });
  });
});
