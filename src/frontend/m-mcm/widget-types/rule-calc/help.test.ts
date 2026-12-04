import { beforeEach, describe, expect, it, vi } from "vitest";

import * as typeMeta from "./type.meta";

const { getCurrentUser } = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("@dk-oasis/shared/portal-shell", () => ({ getCurrentUser, useUserButtonRbac: () => ({}), canDoButton: () => true }));

const TEXT = "# 업무 화면과 위젯 값 연결 안내\n\n## 1. 사용자 편\n";
const DENIED = "볼 수 있는 도움말에는 없습니다. IT 담당자에게 문의하세요.";
const calls: { url: string; body: unknown }[] = [];

/** 사용자마다 문서 기억이 따로라 시험마다 사용자 ID 를 바꾼다. */
function server(userId: string, rows: { objId: string; action: string }[], result: unknown) {
  getCurrentUser.mockResolvedValue({ ok: true, user: { id: userId, name: null } });
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const payload = url.endsWith("myButtonEndpoints") ? { grids: { buttons: { rows } } } : { meta: { success: true }, data: { result } };
    return { ok: true, status: 200, json: async () => payload };
  });
}

beforeEach(() => {
  calls.length = 0;
});

describe("룰 계산기 「?」 도움말", () => {
  it("사용자 문서(widget:rule-calc)를 서버에서 받는다", async () => {
    server("u1", [{ objId: "helpDoc", action: "read" }], { found: true, ref: "widget:rule-calc", name: "룰 계산기", text: TEXT });
    expect(typeMeta.meta.help?.title).toBe("업무 화면과 위젯 값 연결 안내");
    await expect(typeMeta.meta.help?.loadMarkdown()).resolves.toBe(TEXT);
    expect(calls[1]).toEqual({
      url: "/api/mcm/oasis/helpDoc/read",
      body: { meta: { menuId: "helpDoc" }, params: { kind: "doc", ref: "widget:rule-calc" } },
    });
  });

  it("read 권한이 없으면 부르지 않고 안내 문구를 준다", async () => {
    server("u2", [{ objId: "helpDoc", action: "readIt" }], {});
    await expect(typeMeta.meta.help?.loadMarkdown()).resolves.toBe(DENIED);
    expect(calls.map((c) => c.url)).toEqual(["/api/mcm/oasis/secUser/myButtonEndpoints"]);
  });

  it("없는 문서는 안내 문구, 서버 실패는 던져 모달이 오류를 보인다", async () => {
    server("u3", [{ objId: "*", action: "*" }], { found: false });
    await expect(typeMeta.meta.help?.loadMarkdown()).resolves.toBe(DENIED);
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 500, json: async () => null }));
    await expect(typeMeta.meta.help?.loadMarkdown()).rejects.toThrow();
  });
});
