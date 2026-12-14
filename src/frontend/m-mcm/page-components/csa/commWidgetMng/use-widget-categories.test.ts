import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 조회는 shared `@dk-oasis/shared/master-code`(dist 번들, 안에 http 사본)가 한다 — `@dk-oasis/shared/http` 를 vi.mock 해도
 * 번들 안 호출은 가로채지 못한다. 그래서 apiLovMaster → apiRequest 가 마지막에 부르는 전역 fetch 를 대역으로 바꾼다.
 */
const fetchMock = vi.fn();
const ok = (body: unknown) => ({ ok: true, status: 200, statusText: "OK", headers: new Headers(), json: async () => body });

import {
  WIDGET_CATEGORY_TIMEOUT_MS,
  fetchWidgetCategories,
  resetWidgetCategoriesCache,
} from "./use-widget-categories";

const ROWS = {
  data: [
    { value: "TOOL", displayValue: "도구" },
    { value: "INFO", displayValue: "외부 정보" },
  ],
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  resetWidgetCategoriesCache();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchWidgetCategories", () => {
  it("WIDGET_CTG 행을 value/label 로 바꾼다", async () => {
    fetchMock.mockResolvedValueOnce(ok(ROWS));
    const out = await fetchWidgetCategories();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/mcm/lov/master/WIDGET_CTG");
    expect(out).toEqual([
      { value: "TOOL", label: "도구" },
      { value: "INFO", label: "외부 정보" },
    ]);
  });

  it("성공한 결과는 보관해 다시 조회하지 않는다", async () => {
    fetchMock.mockResolvedValueOnce(ok(ROWS));
    await fetchWidgetCategories();
    await fetchWidgetCategories();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("빈 결과는 보관하지 않아 다음 조회에서 다시 가져온다", async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: [] })).mockResolvedValueOnce(ok(ROWS));
    expect(await fetchWidgetCategories()).toEqual([]);
    const second = await fetchWidgetCategories();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(second).toHaveLength(2);
  });

  it("실패는 빈 목록으로 돌려주고 보관하지 않는다", async () => {
    fetchMock.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(ok(ROWS));
    expect(await fetchWidgetCategories()).toEqual([]);
    expect(await fetchWidgetCategories()).toHaveLength(2);
  });

  it("응답이 멈추면 시간 초과로 빈 목록을 돌려주고 다음 조회에서 다시 시도한다", async () => {
    vi.useFakeTimers();
    fetchMock.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(ok(ROWS));
    const first = fetchWidgetCategories();
    await vi.advanceTimersByTimeAsync(WIDGET_CATEGORY_TIMEOUT_MS + 1);
    expect(await first).toEqual([]);
    expect(await fetchWidgetCategories()).toHaveLength(2);
  });
});
