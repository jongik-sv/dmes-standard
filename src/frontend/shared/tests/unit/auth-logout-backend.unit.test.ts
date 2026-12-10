import { afterEach, describe, expect, it, vi } from "vitest";
import { createPortalAuthKit } from "../../src/auth/server";

/**
 * 화면 로그아웃(signOut) 때 BE `/api/auth/logout` 을 부르는지(2026-12-10).
 * BE 가 LOGOUT 이력·권한 캐시 비우기·토큰 회수를 하려면 BFF 가 사용자 ID 와 BE 토큰을 넘겨야 한다.
 */
function makeKit(overrides: { backendApiUrl?: string } = {}) {
  return createPortalAuthKit({
    authSecret: "unit-test-secret",
    backendApiUrl: overrides.backendApiUrl ?? "http://be.test",
    backendClientKey: "client-key-1",
  });
}

async function fireSignOut(kit: ReturnType<typeof makeKit>, token: Record<string, unknown>) {
  const signOut = kit.authOptions.events?.signOut;
  expect(signOut).toBeTypeOf("function");
  await signOut!({ token, session: undefined as never } as never);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("signOut 이벤트 → BE 로그아웃", () => {
  it("사용자 ID·BE 토큰·클라이언트 키를 실어 /api/auth/logout 을 부른다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await fireSignOut(makeKit(), { sub: "u1", backendAccessToken: "be-token" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://be.test/api/auth/logout");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer be-token");
    expect(headers["X-Client-Key"]).toBe("client-key-1");
    expect(JSON.parse(String(init.body))).toEqual({ userId: "u1" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("BE 호출이 실패해도 로그아웃을 막지 않는다(예외를 던지지 않음)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    await expect(fireSignOut(makeKit(), { sub: "u1", backendAccessToken: "t" })).resolves.toBeUndefined();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 500 })));
    await expect(fireSignOut(makeKit(), { sub: "u1" })).resolves.toBeUndefined();
  });

  it("BE 주소가 없거나 토큰에 사용자 정보가 없으면 부르지 않는다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("BACKEND_API_URL", "");

    await fireSignOut(makeKit({ backendApiUrl: " " }), { sub: "u1" });
    await fireSignOut(makeKit(), {});

    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
