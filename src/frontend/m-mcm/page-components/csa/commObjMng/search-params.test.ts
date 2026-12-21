import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ bodies: [] as unknown[] }));
vi.mock("@/lib/http/json-api-client", () => ({
  createJsonApiClient: () => ({
    request: async (_url: string, init: { body: unknown }) => {
      h.bodies.push(init.body);
      return { data: { ds_main: [] } };
    },
  }),
}));

import { searchCommObjMng } from "./api";
import type { CommObjMngFilters } from "./types";

const base: CommObjMngFilters = {
  edt_OBJECT_ID: "",
  cbo_USE_TP: "",
  menuFolderId: "",
  cbo_SYSTEM_CODE: "",
  edt_OBJECT_TYPE: "",
  cbo_ACCESS_TP: "",
  cbo_PERM_YN: "",
};

describe("OBJECT 관리 조회조건 「퍼미션」(2026-12-19)", () => {
  beforeEach(() => {
    h.bodies.length = 0;
  });

  it("「없음」을 고르면 cboPERMYN=N 으로 조회한다", async () => {
    await searchCommObjMng({ ...base, cbo_PERM_YN: "N" });
    expect((h.bodies[0] as { params: Record<string, unknown> }).params).toMatchObject({ cboPERMYN: "N" });
  });

  it("「전체」는 빈 값으로 조회한다", async () => {
    await searchCommObjMng(base);
    expect((h.bodies[0] as { params: Record<string, unknown> }).params).toMatchObject({ cboPERMYN: "" });
  });
});
