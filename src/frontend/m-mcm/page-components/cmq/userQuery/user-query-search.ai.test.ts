/** @vitest-environment happy-dom */
/**
 * 맞춤 레포트 조회의 두 조회 영역(13j J1) — 왼쪽 「쿼리 목록」 과 오른쪽 「쿼리 결과」.
 * AI 의 search() 는 이름 없이 부르면 거절하고, search("쿼리 결과") 는 고른 쿼리를 실행한다.
 * 머리 [조회] 와 목록 [조회] 는 자리가 달라 단추 목록에서 갈린다.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabPageContext } from "@dk-oasis/shared";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const api = vi.hoisted(() => ({
  listMyUserQueries: vi.fn(),
  getUserQueryRunDef: vi.fn(),
  runUserQuery: vi.fn(),
}));
vi.mock("../../_userq/api", () => api);
vi.mock("../../_userq/use-usrq-categories", () => ({ useUsrqCategories: () => ({ options: [], titles: {} }) }));
vi.mock("../../../widget-types/_query/use-code-options", async (orig) => ({
  ...(await orig<object>()),
  useCodeLabels: () => ({}),
  useCodeOptions: () => [],
}));

import UserQueryPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = "uq";
const QUERY = { queryId: "SAMPLE_RUN_HIST", queryNm: "[견본] 실행 이력", categoryCd: "SAMPLE", queryDesc: null, moduleCd: "MCM" };
const DEF = {
  ...QUERY,
  params: [{ name: "jobId", type: "text", label: "작업 ID" }],
  columns: [{ field: "JOB_ID", header: "작업 ID" }],
  maxRowCnt: 1000,
};

/** 실제처럼 갱신이 기다리는 중에도 반영되게 act 밖에서 돌린다. */
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

describe("맞춤 레포트 조회 — 조회 영역 둘(13j J1)", () => {
  let root: Root | null = null;
  let host: HTMLDivElement;
  beforeEach(() => {
    // 화면 밖 요청(로그인 사용자 /api/auth/me)은 서버 없이 끝낸다.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    api.listMyUserQueries.mockReset().mockResolvedValue([QUERY]);
    api.getUserQueryRunDef.mockReset().mockResolvedValue(DEF);
    api.runUserQuery.mockReset().mockResolvedValue({ columns: ["JOB_ID"], rows: [{ JOB_ID: "J1" }, { JOB_ID: "J2" }], truncated: false, maxRowCnt: 1000 });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    host.remove();
    vi.unstubAllGlobals();
  });

  const render = async (queryId = "SAMPLE_RUN_HIST") => {
    await act(async () =>
      root!.render(
        createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: { pageId: "mcm:cmq/userQuery", serviceId: "", tabId: TAB } }, createElement(UserQueryPage))),
      ),
    );
    // 목록 자동 조회 → (AI 처럼) 목록에서 쿼리를 연다 → 정의 받기.
    await act(async () => new Promise((r) => setTimeout(r, 400)));
    const s = createScreenSession(() => screenOpsStore.get(TAB));
    await during(() => s.openRow("list", queryId));
    await act(async () => new Promise((r) => setTimeout(r, 200)));
    return s;
  };

  it("두 [조회] 는 자리가 다르고, 조회 영역 이름이 describe 에 오른다", async () => {
    const s = await render();
    expect(api.getUserQueryRunDef).toHaveBeenCalledWith("SAMPLE_RUN_HIST");
    const d = s.describe();
    expect(d?.searchAreas).toEqual(["쿼리 목록", "쿼리 결과"]);
    const search = d?.buttons.filter((b) => b.label === "조회").map((b) => b.place);
    expect(search).toEqual(["맞춤 레포트 조회", "쿼리 목록"]);
    expect(new Set(search).size).toBe(2);
  });

  it('조건이 없는 쿼리도 「쿼리 결과」 영역이 오른다 — search() 는 거절하고 search("쿼리 결과") 가 실행한다(13j 고침 1회 #1)', async () => {
    const mine = { ...QUERY, queryId: "SAMPLE_MY_INFO", queryNm: "[견본] 내 정보" };
    api.listMyUserQueries.mockResolvedValue([mine]);
    api.getUserQueryRunDef.mockResolvedValue({ ...mine, params: [], columns: [{ field: "USER_ID", header: "사용자 ID" }], maxRowCnt: 100 });
    api.runUserQuery.mockResolvedValue({ columns: ["USER_ID"], rows: [{ USER_ID: "U1" }], truncated: false, maxRowCnt: 100 });
    const s = await render("SAMPLE_MY_INFO");
    // 조건 칸이 없으니 사람에게 보이는 조회 상자도 없다.
    expect(host.querySelectorAll(".uq-run .search-area")).toHaveLength(0);
    expect(s.describe()?.searchAreas).toEqual(["쿼리 목록", "쿼리 결과"]);
    await expect(during(() => s.search())).rejects.toThrow('조회 영역이 둘 이상입니다: 쿼리 목록, 쿼리 결과 — search("<이름>") 로 고르세요');
    expect(api.runUserQuery).not.toHaveBeenCalled();
    const r = await during(() => s.search("쿼리 결과"));
    expect(api.runUserQuery).toHaveBeenCalledTimes(1);
    expect(api.runUserQuery.mock.calls[0][0]).toBe("SAMPLE_MY_INFO");
    expect(r.grids).toContainEqual({ gridId: "query-SAMPLE_MY_INFO", count: 1 });
  });

  it('이름 없는 search() 는 거절하고, search("쿼리 결과") 는 고른 쿼리를 실행한다', async () => {
    const s = await render();
    const listCalls = api.listMyUserQueries.mock.calls.length;
    await expect(during(() => s.search())).rejects.toThrow('조회 영역이 둘 이상입니다: 쿼리 목록, 쿼리 결과 — search("<이름>") 로 고르세요');
    expect(api.runUserQuery).not.toHaveBeenCalled();
    const r = await during(() => s.search("쿼리 결과"));
    expect(api.runUserQuery).toHaveBeenCalledTimes(1);
    expect(api.runUserQuery.mock.calls[0][0]).toBe("SAMPLE_RUN_HIST");
    expect(api.listMyUserQueries.mock.calls.length).toBe(listCalls);
    expect(r.grids).toContainEqual({ gridId: "query-SAMPLE_RUN_HIST", count: 2 });
  });
});
