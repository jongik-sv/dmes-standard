/** @vitest-environment happy-dom */
/**
 * 마스터 코드 조회(`@dk-oasis/shared/master-code`) — 보관·시간 상한·빈 결과/실패 미보관·fallback 이름·그룹 키.
 * apiLovMaster → apiRequest → fetch 를 그대로 타게 fetch 만 대역으로 바꾼다.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MASTER_CODE_TIMEOUT_MS,
  fetchMasterCode,
  masterCodeLabels,
  resetMasterCodeCache,
  useMasterCode,
  type MasterCodeState,
  type UseMasterCodeOptions,
} from "../../src/master-code";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROWS = {
  success: true,
  data: [
    { value: "TOOL", displayValue: "도구" },
    { value: "INFO", displayValue: "외부 정보" },
  ],
};

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, statusText: "", headers: new Headers(), json: async () => body };
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  // apiRequest 가 토큰을 localStorage 에서 읽는다. Node 25 의 빈 전역 localStorage 가 happy-dom 것을 가린다.
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  resetMasterCodeCache();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchMasterCode", () => {
  it("행을 value/label 로 바꾸고 표시 이름이 비면 코드를 쓴다", async () => {
    fetchMock.mockResolvedValueOnce(json({ data: [...ROWS.data, { value: "ETC", displayValue: "" }, { value: "", displayValue: "빈 값" }] }));
    const out = await fetchMasterCode("mcm", "WIDGET_CTG");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/mcm/lov/master/WIDGET_CTG");
    expect(out).toEqual([
      { value: "TOOL", label: "도구" },
      { value: "INFO", label: "외부 정보" },
      { value: "ETC", label: "ETC" },
    ]);
  });

  it("동시에 부르면 약속 하나를 함께 보고, 성공한 결과는 보관한다", async () => {
    fetchMock.mockResolvedValue(json(ROWS));
    const [a, b] = await Promise.all([fetchMasterCode("mcm", "WIDGET_CTG"), fetchMasterCode("mcm", "WIDGET_CTG")]);
    expect(a).toBe(b);
    await fetchMasterCode("mcm", "WIDGET_CTG");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("보관 키에 모듈·코드·그룹이 들어간다(그룹 없음과 빈 그룹은 같다)", async () => {
    fetchMock.mockResolvedValue(json(ROWS));
    await fetchMasterCode("mcm", "DEPT");
    await fetchMasterCode("mcm", "DEPT", "");
    await fetchMasterCode("mcm", "DEPT", "G1");
    await fetchMasterCode("mdm", "DEPT");
    await fetchMasterCode("mcm", "DEPT", "G1");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/api/mcm/lov/master/DEPT",
      "/api/mcm/lov/master/DEPT/G1",
      "/api/mdm/lov/master/DEPT",
    ]);
  });

  it("빈 결과는 보관하지 않아 다음 조회에서 다시 가져온다", async () => {
    fetchMock.mockResolvedValueOnce(json({ data: [] })).mockResolvedValueOnce(json(ROWS));
    expect(await fetchMasterCode("mcm", "WIDGET_CTG")).toEqual([]);
    expect(await fetchMasterCode("mcm", "WIDGET_CTG")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("실패는 빈 목록으로 돌려주고 보관하지 않는다", async () => {
    fetchMock.mockResolvedValueOnce(json({ message: "오류" }, 500)).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(json(ROWS));
    expect(await fetchMasterCode("mcm", "WIDGET_CTG")).toEqual([]);
    expect(await fetchMasterCode("mcm", "WIDGET_CTG")).toEqual([]);
    expect(await fetchMasterCode("mcm", "WIDGET_CTG")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("응답이 멈추면 시간 상한 뒤 빈 목록을 돌려주고 다음 조회에서 다시 시도한다", async () => {
    vi.useFakeTimers();
    fetchMock.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(json(ROWS));
    const first = fetchMasterCode("mcm", "WIDGET_CTG");
    await vi.advanceTimersByTimeAsync(MASTER_CODE_TIMEOUT_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(await first).toEqual([]);
    expect(await fetchMasterCode("mcm", "WIDGET_CTG")).toHaveLength(2);
    expect(MASTER_CODE_TIMEOUT_MS).toBe(8000);
  });

  it("다른 이름·속성은 값이 있을 때만 선택지에 싣는다(빈 칸·문자열이 아닌 값은 버린다)", async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { value: "NORMAL", displayValue: "일반", attrs: { ATTR01: "neutral", ATTR02: " ", ATTR03: 3 } },
          { value: "URGENT", displayValue: "긴급", alterName: "Urgent", attrs: { ATTR01: "danger" } },
          { value: "MAINT", displayValue: "점검", alterName: " ", attrs: {} },
          { value: "ETC", displayValue: "기타", attrs: null },
        ],
      }),
    );
    expect(await fetchMasterCode("mcm", "NOTICE_CTG")).toEqual([
      { value: "NORMAL", label: "일반", attrs: { ATTR01: "neutral" } },
      { value: "URGENT", label: "긴급", alterName: "Urgent", attrs: { ATTR01: "danger" } },
      { value: "MAINT", label: "점검" },
      { value: "ETC", label: "기타" },
    ]);
  });

  it("masterCodeLabels 는 선택지를 코드 → 이름 표로 바꾼다", () => {
    expect(masterCodeLabels([{ value: "A", label: "가" }])).toEqual({ A: "가" });
  });
});

describe("useMasterCode", () => {
  let root: Root | null = null;
  let host: HTMLElement | null = null;
  const seen: MasterCodeState[] = [];

  function Probe(props: { module: string; code: string | undefined; opts?: UseMasterCodeOptions }) {
    seen.push(useMasterCode(props.module, props.code, props.opts));
    return null;
  }

  async function render(props: { module: string; code: string | undefined; opts?: UseMasterCodeOptions }) {
    if (!root) {
      host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
    }
    await act(async () => {
      root!.render(createElement(Probe, props));
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  const last = () => seen[seen.length - 1];

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    seen.length = 0;
  });

  it("조회 결과로 선택지·이름 표·labelOf 를 준다", async () => {
    fetchMock.mockResolvedValue(json(ROWS));
    await render({ module: "mcm", code: "WIDGET_CTG" });
    expect(seen[0].loading).toBe(true);
    expect(last().loading).toBe(false);
    expect(last().options).toEqual([
      { value: "TOOL", label: "도구" },
      { value: "INFO", label: "외부 정보" },
    ]);
    expect(last().labels).toEqual({ TOOL: "도구", INFO: "외부 정보" });
    expect(last().labelOf("INFO")).toBe("외부 정보");
    expect(last().labelOf("NONE")).toBe("NONE");
    expect(last().labelOf(null)).toBe("");
    expect(last().fromFallback).toBe(false);
  });

  it("조회가 실패하면 fallback 이름을 보여 주고, 렌더마다 새 fallback 객체여도 참조가 같다", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await render({ module: "mcm", code: "WIDGET_CTG", opts: { fallback: { TOOL: "도구(기본)" } } });
    const first = last();
    expect(first.loading).toBe(false);
    expect(first.fromFallback).toBe(true);
    expect(first.options).toEqual([{ value: "TOOL", label: "도구(기본)" }]);
    expect(first.labelOf("TOOL")).toBe("도구(기본)");
    await render({ module: "mcm", code: "WIDGET_CTG", opts: { fallback: { TOOL: "도구(기본)" } } });
    expect(last().options).toBe(first.options);
    expect(last().labels).toBe(first.labels);
    expect(last()).toBe(first);
  });

  it("빈 결과면 fallback 배열을 쓰고, 조회 결과가 있으면 조회 결과가 이긴다", async () => {
    const fallback = [
      { value: "TOOL", label: "도구(기본)" },
      { value: "OLD", label: "옛 분류" },
    ];
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    await render({ module: "mcm", code: "WIDGET_CTG", opts: { fallback } });
    expect(last().options).toEqual(fallback);
    expect(last().fromFallback).toBe(true);
    // 빈 결과는 보관하지 않으므로 다른 화면(다시 마운트)은 다시 조회해 서버 값을 받는다.
    act(() => root?.unmount());
    host?.remove();
    root = null;
    fetchMock.mockResolvedValueOnce(json(ROWS));
    await render({ module: "mcm", code: "WIDGET_CTG", opts: { fallback } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(last().options.map((o) => o.value)).toEqual(["TOOL", "INFO"]);
    expect(last().labelOf("TOOL")).toBe("도구");
    expect(last().labelOf("OLD")).toBe("옛 분류");
    expect(last().fromFallback).toBe(false);
  });

  it("code 가 비면 조회하지 않는다", async () => {
    await render({ module: "mcm", code: undefined });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(last().loading).toBe(false);
    expect(last().options).toEqual([]);
  });

  it("group 이 바뀌면 새 키로 다시 조회한다", async () => {
    fetchMock.mockResolvedValueOnce(json(ROWS)).mockResolvedValueOnce(json({ data: [{ value: "X", displayValue: "엑스" }] }));
    await render({ module: "mdm", code: "DEPT", opts: { group: "A" } });
    await render({ module: "mdm", code: "DEPT", opts: { group: "B" } });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/mdm/lov/master/DEPT/A", "/api/mdm/lov/master/DEPT/B"]);
    expect(last().options).toEqual([{ value: "X", label: "엑스" }]);
  });

  it("attrOf 는 조회 결과의 속성을 주고, 모르는 코드·빈 칸·fallback 은 undefined 다", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ data: [{ value: "URGENT", displayValue: "긴급", attrs: { ATTR01: "danger" } }, { value: "MAINT", displayValue: "점검" }] }),
    );
    await render({ module: "mcm", code: "NOTICE_CTG", opts: { fallback: { URGENT: "긴급" } } });
    expect(last().attrOf("URGENT", "ATTR01")).toBe("danger");
    expect(last().attrOf("URGENT", "ATTR02")).toBeUndefined();
    expect(last().attrOf("MAINT", "ATTR01")).toBeUndefined();
    expect(last().attrOf("NONE", "ATTR01")).toBeUndefined();
    expect(last().attrOf(null, "ATTR01")).toBeUndefined();

    // 조회 실패 — fallback 이름은 보이지만 속성은 없다(화면이 기본 값을 정한다).
    act(() => root?.unmount());
    host?.remove();
    root = null;
    resetMasterCodeCache();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await render({ module: "mcm", code: "NOTICE_CTG", opts: { fallback: { URGENT: "긴급" } } });
    expect(last().fromFallback).toBe(true);
    expect(last().labelOf("URGENT")).toBe("긴급");
    expect(last().attrOf("URGENT", "ATTR01")).toBeUndefined();
  });
});
