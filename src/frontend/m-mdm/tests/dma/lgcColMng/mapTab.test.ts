/** @vitest-environment happy-dom */

// lgcColMng 탭 ③ 컬럼 사전 대응 — 시안 3 배치(수치·대응 목록·같은 이름 다른 설명·저장할 때 하는 일·숫자 {N} 대체)가 보이고,
// P3 전이라 그리드는 비어 있고 단추는 모두 막혀 툴팁이 붙으며 API 를 부르지 않는다. 그리드는 그리지 않고 props 만 잡는다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import type { GridColumn } from "@dk-oasis/shared/grid";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grids[String(props.gridId)] = props;
      return null;
    },
  };
});

import { MapTab } from "../../../pages/dma/lgcColMng/MapTab";

import { flush, installDomStorage, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const fetchMock = vi.fn();

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(MapTab)));
  });
  for (let i = 0; i < 3; i += 1) await flush();
}

const headersOf = (gridId: string) => (mocks.grids[gridId]?.columns as GridColumn[]).map((c) => c.header);

describe("MapTab — 컬럼 사전 대응", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
  });

  it("그리드 3개가 빈 목록으로 그려지고 머리글은 시안 그대로", async () => {
    await render();
    expect(Object.keys(mocks.grids).sort()).toEqual(["mapList", "mapNum", "mapSameName"]);
    for (const id of ["mapList", "mapNum", "mapSameName"]) expect(mocks.grids[id].data).toEqual([]);
    expect(headersOf("mapList")).toEqual([
      "설명(다듬은 값)",
      "새 논리명",
      "새 물리명",
      "사전",
      "기존 컬럼명 (행 수)",
      "타입(최빈)",
      "도메인",
      "이름",
      "확인",
    ]);
    expect(headersOf("mapSameName")).toEqual(["기존 위치", "설명", "새 물리명", "처리"]);
    expect(headersOf("mapNum")).toEqual(["기존 컬럼(같은 틀)", "설명 예", "숫자 자리", "사전 컬럼(안)", "결과", "대체"]);
  });

  it("시안의 구역 문구가 보이고 수치는 비어 있다", async () => {
    await render();
    const text = visibleText(container);
    for (const label of [
      "대응 목록",
      "설명 하나 = 사전 컬럼 하나. 기존 컬럼은 여러 테이블에 걸칠 수 있음",
      "분해 끝난 새 물리명",
      "사전에 이미 있음",
      "기존 컬럼명 여러 개 → 하나",
      "기존 컬럼명과 같은 행",
      "같은 기존 컬럼명 · 다른 설명",
      "저장할 때 하는 일",
      "막는 조건",
      "숫자 붙은 컬럼 → {N} 대체",
      "숫자 든 기존 컬럼",
      "같은 틀 묶음(2개 이상)",
      "① 용어 뒤·가운데 숫자 → {N}",
      "④ 변환 규칙",
    ])
      expect(text).toContain(label);
    // 시안의 예시 수치는 싣지 않는다.
    for (const sample of ["2,932", "1,240", "2,618", "562종"]) expect(text).not.toContain(sample);
    expect(container.querySelector('[data-testid="lgc-map-next-phase"]')).not.toBeNull();
  });

  it("단추는 모두 막혀 있고 「다음 단계에서 열립니다」 툴팁이 붙는다", async () => {
    await render();
    const ids = ["lgc-map-btn-link", "lgc-map-btn-new", "lgc-map-btn-hold", "lgc-map-btn-domain", "lgc-map-btn-group"];
    const labels = ids.map((id) => {
      const btn = container.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
      expect(btn, id).not.toBeNull();
      expect(btn!.disabled).toBe(true);
      expect(btn!.title).toBe("다음 단계에서 열립니다");
      expect(container.querySelector<HTMLElement>(`[data-testid="${id}-wrap"]`)!.title).toBe("다음 단계에서 열립니다");
      return visibleText(btn!);
    });
    expect(labels).toEqual(["사전에 있는 것 일괄 연결", "새 컬럼 일괄 저장(가안 빼고)", "보류", "도메인 초안 등록", "같은 뜻으로 묶기"]);
  });

  it("숫자 {N} 행 단추 — 대체 전 [대체], 대체 뒤 [대체 취소], 모두 막힘", async () => {
    await render();
    const actCol = (mocks.grids.mapNum.columns as GridColumn[]).find((c) => c.key === "act")!;
    const host = document.createElement("div");
    const r = createRoot(host);
    for (const [replaced, label] of [
      [false, "대체"],
      [true, "대체 취소"],
    ] as const) {
      await act(async () => {
        r.render(createElement(DmesUiProvider, null, actCol.render!(null, { legacyGroup: "COIL_ID1 ~ COIL_ID5", replaced })));
      });
      const btn = host.querySelector("button")!;
      expect(visibleText(btn)).toBe(label);
      expect(btn.disabled).toBe(true);
      expect(btn.title).toBe("다음 단계에서 열립니다");
    }
    act(() => r.unmount());
  });

  it("API 를 부르지 않는다", async () => {
    await render();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
