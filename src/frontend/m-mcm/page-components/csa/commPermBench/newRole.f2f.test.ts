/** @vitest-environment happy-dom */
/** F2f — 새 역할이 처음 보이는 렌더의 조회가 source=CUR 로 나가지 않는다(조회 함수가 렌더 값 fresh 를 받아 그 자리에서 source 를 정한다). JSX 없이 createElement. */
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockPermBenchApi } from "./bench.fixture";
import { roleAddRow } from "./draft";
import { useBenchData, type FreshRoles } from "./useBenchData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("새 역할 첫 조회", () => {
  it("첫 커밋의 조회가 렌더 값으로 새 역할만 source=DRAFT 로 묻는다(일반 역할은 CUR)", async () => {
    const mock = createMockPermBenchApi();
    await mock.saveDraft({ grids: { changes: { rows: [roleAddRow("R_NEW", { roleNm: "새", roleDesc: "열 글자 넘는 목적 글" })] } } });
    const spy = vi.spyOn(mock, "searchRolePerms");
    const sources: string[] = [];
    const treeSpy = vi.spyOn(mock, "searchMenuTree");
    const fresh: FreshRoles = { has: (id) => id === "R_NEW", flush: async () => true };
    function Harness() {
      const data = useBenchData(mock);
      const { ensureRolePerms, ensureMenuTree } = data;
      // 조회 효과가 첫 커밋에서 렌더 값(fresh)을 그대로 넘긴다 — 레이아웃 효과·ref 묶기 없이도 새 역할이 DRAFT 로 나간다
      useEffect(() => {
        ensureRolePerms(["R_NEW", "ROLE_VIEWER"], "CUR", fresh);
        ensureMenuTree("r:R_NEW#WEB", "CUR", fresh);
      }, [ensureRolePerms, ensureMenuTree]);
      return null;
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => {
      createRoot(host).render(createElement(Harness));
    });
    for (const c of spy.mock.calls) sources.push(`${(c[0].roleIds ?? []).join("+")}:${c[0].source}`);
    expect(sources).toContain("R_NEW:DRAFT");
    expect(treeSpy.mock.calls.map((c) => c[0].source)).toEqual(["DRAFT"]);
    expect(sources).not.toContain("R_NEW+ROLE_VIEWER:CUR");
    expect(sources.some((s) => s.startsWith("ROLE_VIEWER") && s.endsWith(":CUR"))).toBe(true);
  });
});
