/** @vitest-environment happy-dom */

// lgcColMng 탭 ③ 등록 대상(시안 3-B) — 처음 열면 targetSearch, 상태 탭 수·열 머리, 미등록 행만 tokenSim 을 불러 추천 [적용],
// 설명 칸의 모르는 낱말 표시, 등록 판정 조건, 선택 일괄 등록 확인 창 → mapSaveBatch → 결과·요약 → 같은 물리명 강제 연결(force),
// 맵핑 해제·대상에서 빼기, 아래 숫자 {N} 구역은 그대로 막힘. 그리드는 그리지 않고 props 만 잡는다.
import { createElement, act, type ReactElement } from "react";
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

import { RBAC_STORE_KEY, answerConfirm, confirmBox, findButton, flush, installDomStorage, jsonResponse, selectValue, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const calls: Array<{ action: string; params: Record<string, unknown> }> = [];

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

const base = {
  comments: null,
  rowCnt: 2,
  tableCnt: 2,
  placeholder: false,
  unknownWords: [] as string[],
  dictColId: null as number | null,
  dictStat: "NEW",
  mapColId: null,
  mapColName: null,
  mapColPhys: null,
  mapStat: null as string | null,
  typeText: "NUMBER(3)",
};

const ROWS = [
  { ...base, key: "COIL_ID\n코일 ID", columnName: "COIL_ID", cleanCmt: "코일 ID", descKey: "코일 ID", rowCnt: 200, lgcColIds: [1, 2], propLogical: "코일 ID", propPhys: "COIL_ID", dictColId: 7, dictStat: "EXISTS", mapStat: "DRAFT", mapColId: 7, mapColName: "코일 ID", mapColPhys: "COIL_ID" },
  { ...base, key: "ABS_CHM_SLP_AMT\n탈지 약품 보급 량", columnName: "ABS_CHM_SLP_AMT", cleanCmt: "탈지 약품 보급 량", descKey: "탈지 약품 보급 량", lgcColIds: [3, 4], propLogical: "탈지 약품 보급 량", propPhys: "ABS_***_PRVS_***", placeholder: true, unknownWords: ["약품", "량"] },
  { ...base, key: "CFM_DH\n확정 일시", columnName: "CFM_DH", cleanCmt: "확정 일시", descKey: "확정 일시", rowCnt: 1, lgcColIds: [5], propLogical: "확정 일시", propPhys: "CFM_DH" },
  { ...base, key: "ACCESS_IP\n접근 IP", columnName: "ACCESS_IP", cleanCmt: "접근 IP", descKey: "접근 IP", lgcColIds: [6], propLogical: "접근 IP", propPhys: "ACCESS_IP", mapStat: "CONFIRMED", mapColId: 8, mapColName: "접근 IP", mapColPhys: "ACCESS_IP" },
];

const COUNTS = { ALL: 4, UNMAPPED: 2, DRAFT: 1, CONFIRMED: 1, MIXED: 0 };

const SIM = {
  columnName: "ABS_CHM_SLP_AMT",
  cleanCmt: "탈지 약품 보급 량",
  encoderEnabled: true,
  tokens: [
    { surface: "탈지", status: "MATCHED", abbr: "ABS", candidates: [] },
    { surface: "약품", status: "UNKNOWN", abbr: "***", candidates: [{ termId: 1, termName: "약제", abbr: "AGNT", score: 0.91 }] },
    { surface: "보급", status: "MATCHED", abbr: "PRVS", candidates: [] },
    { surface: "량", status: "UNKNOWN", abbr: "***", candidates: [{ termId: 2, termName: "수량", abbr: "QTY", score: 0.85 }] },
  ],
};

const CONFLICT = "물리명 COIL_ID 은(는) 사전에 「코일 번호」(으)로 있습니다. 그 컬럼에 그대로 이으려면 강제 연결을 고르세요.";

let searchRows: Array<Record<string, unknown>> = ROWS;

let batchReply: (items: Array<Record<string, unknown>>) => unknown = () => ok({ results: [], okCount: 0, failCount: 0 });

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(MapTab)));
  });
  for (let i = 0; i < 6; i += 1) await flush();
}

const grid = () => mocks.grids.mapTarget;
const gridRows = () => grid().data as Array<Record<string, unknown>>;
const col = (key: string) => (grid().columns as GridColumn[]).find((c) => c.key === key)!;
const count = (action: string) => calls.filter((c) => c.action === action).length;
const last = (action: string) => calls.filter((c) => c.action === action).at(-1)!.params;

/** 칸 렌더 함수를 따로 그려 본다. */
async function renderCell(key: string, rowKey: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const r = createRoot(host);
  const data = gridRows().find((x) => x.key === rowKey)!;
  await act(async () => {
    r.render(createElement(DmesUiProvider, null, col(key).render!(data[key], data) as ReactElement));
  });
  return { host, unmount: () => act(() => r.unmount()) };
}

async function select(keys: string[]) {
  await act(async () => {
    (grid().onRowSelect as (ids: unknown[]) => void)(keys);
  });
  await flush();
}

describe("MapTab — 등록 대상", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    batchReply = () => ok({ results: [], okCount: 0, failCount: 0 });
    searchRows = ROWS;
    globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
      const url = String(inp);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        const params = body.params ?? {};
        calls.push({ action: m[1], params });
        if (m[1] === "targetSearch") return jsonResponse(ok({ rows: searchRows, totalCount: searchRows.length, page: 1, pageSize: 100, counts: COUNTS }));
        if (m[1] === "tokenSim") return jsonResponse(ok(SIM));
        if (m[1] === "mapSaveBatch") return jsonResponse(batchReply(params.items as Array<Record<string, unknown>>));
        if (m[1] === "mapCancel") return jsonResponse(ok({ canceled: 2 }));
        if (m[1] === "targetRemove") return jsonResponse(ok({ removed: 1 }));
        if (m[1] === "dictSearch") return jsonResponse(ok({ rows: [] }));
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container?.remove();
    document.body.innerHTML = "";
    globalThis.fetch = originalFetch;
  });

  it("처음 열면 첫 쪽을 조회하고, 상태 탭 수·열 머리·단추가 시안 그대로", async () => {
    await render();
    expect(last("targetSearch")).toEqual({ page: 1, pageSize: 100 });
    expect((grid().columns as GridColumn[]).map((c) => c.header)).toEqual([
      "COLUMN_NAME",
      "설명(다듬음)",
      "행",
      "새 논리명",
      "새 물리명",
      "사전 컬럼",
      "등록 판정",
      "결과",
    ]);
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim());
    expect(tabs).toEqual(["전체 4", "맵핑 안 됨 2", "가안 1", "확정 1", "여러 개 0"]);
    const sel = container.querySelector<HTMLSelectElement>('[data-testid="lgc-target-gate-filter"] select, select[data-testid="lgc-target-gate-filter"]')!;
    expect([...sel.options].map((o) => o.text)).toEqual(["전체", "등록 가능", "사전에 있음", "미등록 낱말"]);
    for (const label of ["등록 가능한 것 모두 등록", "사전에 있는 것 일괄 연결", "맵핑 해제", "대상에서 빼기", "엑셀 내려받기"]) findButton(container, label);
    const text = visibleText(container);
    expect(text).toContain("등록 판정 순서");
    expect(text).toContain("저장 규칙");
    expect(text).toContain("숫자 붙은 컬럼 → {N} 대체");
    expect(mocks.grids.mapNum).toBeDefined();
    // 행마다 판정
    expect(gridRows().map((r) => r.gate)).toEqual(["사전에 있음 → 연결", "미등록 낱말: 약품, 량", "등록 가능 — 새 컬럼", "확정 — 변경 불가"]);
    expect((grid().isRowSelectable as (r: unknown) => boolean)(gridRows()[3])).toBe(false);
    expect(grid().acceptScreenApply).toBe(true);
  });

  it("[조회]·상태 탭은 검색어·맵핑 상태를 보낸다", async () => {
    await render();
    const kw = container.querySelector<HTMLInputElement>('input[data-testid="lgc-target-keyword"], [data-testid="lgc-target-keyword"] input')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(kw, "ABS");
      kw.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => findButton(container, "조회").click());
    await flush();
    expect(last("targetSearch")).toEqual({ keyword: "ABS", page: 1, pageSize: 100 });
    const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.includes("가안"))!;
    await act(async () => tab.click());
    await flush();
    expect(last("targetSearch")).toEqual({ keyword: "ABS", mapStat: "DRAFT", page: 1, pageSize: 100 });
  });

  it("미등록 행만 tokenSim 을 부르고, 추천 [적용] 으로 이름과 판정이 바뀐다", async () => {
    await render();
    expect(count("tokenSim")).toBe(1);
    expect(last("tokenSim")).toEqual({ columnName: "ABS_CHM_SLP_AMT", cleanCmt: "탈지 약품 보급 량" });
    const cell = await renderCell("gate", ROWS[1].key);
    expect(visibleText(cell.host)).toContain("추천 약제·수량 → ABS_AGNT_PRVS_QTY");
    await act(async () => findButton(cell.host, "적용").click());
    await flush();
    cell.unmount();
    const r = gridRows().find((x) => x.key === ROWS[1].key)!;
    expect([r.logical, r.phys, r.gate]).toEqual(["탈지 약제 보급 수량", "ABS_AGNT_PRVS_QTY", "등록 가능(추천 적용)"]);
  });

  it("미등록 행이 여럿이면 응답이 와도 멈추지 않고 모두 tokenSim 을 부른다(3개씩)", async () => {
    searchRows = Array.from({ length: 5 }, (_, i) => ({ ...ROWS[1], key: `U${i}`, columnName: `UNK_${i}` }));
    await render();
    for (let i = 0; i < 4; i += 1) await flush();
    expect(calls.filter((c) => c.action === "tokenSim").map((c) => c.params.columnName).sort()).toEqual(["UNK_0", "UNK_1", "UNK_2", "UNK_3", "UNK_4"]);
    expect(gridRows().every((r) => (r as { _sug?: unknown })._sug != null)).toBe(true);
    expect((grid().getRowHeight as (r: unknown) => number | undefined)(gridRows()[0])).toBe(60);
  });

  it("설명 칸은 용어 사전에 없는 낱말을 주황 점선으로 표시한다", async () => {
    await render();
    const cell = await renderCell("cleanCmt", ROWS[1].key);
    const marks = [...cell.host.querySelectorAll<HTMLElement>('[data-unknown="true"]')];
    expect(marks.map((m) => m.textContent)).toEqual(["약품", "량"]);
    expect(marks[0].title).toBe("용어 사전에 없음");
    expect(marks[0].style.color).toMatch(/a63c06|166, 60, 6/i);
    expect(marks[0].style.borderBottom).toContain("dashed");
    cell.unmount();
  });

  it("이름 칸을 고치면 판정이 바뀌고, 확정 행은 고칠 수 없다", async () => {
    await render();
    const editable = col("phys").editable as (r: Record<string, unknown>) => boolean;
    expect(editable(gridRows()[3])).toBe(false);
    expect(editable(gridRows()[1])).toBe(true);
    await act(async () => {
      (grid().onCellValueChanged as (p: unknown) => void)({ rowKey: ROWS[1].key, field: "phys", newValue: "abs_agnt_prvs_qty", oldValue: "" });
    });
    await flush();
    const r = gridRows().find((x) => x.key === ROWS[1].key)!;
    expect(r.phys).toBe("ABS_AGNT_PRVS_QTY");
    expect(r.gate).toBe("등록 가능 — 새 컬럼");
  });

  it("등록 판정 조건은 받아 둔 쪽에만 건다(서버를 다시 부르지 않음)", async () => {
    await render();
    const before = count("targetSearch");
    const sel = container.querySelector<HTMLSelectElement>('[data-testid="lgc-target-gate-filter"] select, select[data-testid="lgc-target-gate-filter"]')!;
    await selectValue(sel, "UNKNOWN");
    await flush();
    expect(gridRows().map((r) => r.columnName)).toEqual(["ABS_CHM_SLP_AMT"]);
    await selectValue(sel, "DICT");
    await flush();
    expect(gridRows().map((r) => r.columnName)).toEqual(["COIL_ID"]);
    expect(count("targetSearch")).toBe(before);
  });

  it("선택 일괄 등록 — 확인 창(보냄·연결·새 컬럼·빠지는 행) → mapSaveBatch → 결과 칸·요약 → 같은 물리명은 강제 연결로 다시", async () => {
    await render();
    await select([ROWS[0].key, ROWS[1].key, ROWS[2].key]);
    expect(visibleText(findButton(container, "선택 일괄 등록 3").parentElement ?? container)).toContain("선택 일괄 등록 3");
    batchReply = (items) =>
      items[0]?.force
        ? ok({ results: [{ index: 0, ok: true, colId: 7, created: false, mapped: 2, message: null }], okCount: 1, failCount: 0 })
        : ok({
            results: [
              { index: 0, ok: false, colId: null, created: false, mapped: 0, message: CONFLICT },
              { index: 1, ok: true, colId: 30, created: true, mapped: 1, message: null },
            ],
            okCount: 1,
            failCount: 1,
          });
    await act(async () => findButton(container, "선택 일괄 등록 3").click());
    await flush();
    const box = document.querySelector('[data-testid="lgc-target-batch"]')!;
    const text = visibleText(box);
    expect(text).toContain("보냄 2행 — 사전 컬럼에 연결 1 · 새 컬럼 만들고 연결 1");
    expect(text).toContain("빠지는 행 1개 — 미등록 낱말이 있고 사전 컬럼을 고르지 않음");
    expect(text).toContain("ABS_CHM_SLP_AMT — 미등록 낱말 약품, 량");

    await act(async () => (document.querySelector('[data-testid="lgc-target-batch-run"]') as HTMLButtonElement).click());
    for (let i = 0; i < 4; i += 1) await flush();
    expect(last("mapSaveBatch")).toEqual({
      items: [
        { lgcColIds: [1, 2], target: { logical: "코일 ID", phys: "COIL_ID" } },
        { lgcColIds: [5], target: { logical: "확정 일시", phys: "CFM_DH" } },
      ],
    });
    expect(gridRows().find((r) => r.key === ROWS[2].key)!.result).toBe("새 컬럼 만들고 1행 맵핑");
    expect(gridRows().find((r) => r.key === ROWS[0].key)!.result).toBe(CONFLICT);
    expect(visibleText(container.querySelector('[data-testid="lgc-target-summary"]')!)).toBe(
      "성공 1행 · 실패 1행 · 빠짐 1행 — 빠진 행은 추천 적용·[찾기]·용어 등록 뒤 다시 등록",
    );
    expect(count("targetSearch")).toBe(2);

    expect(confirmBox("그 사전 컬럼에 그대로 연결할까요?")).not.toBeNull();
    await answerConfirm("그 사전 컬럼에 그대로 연결할까요?", true);
    for (let i = 0; i < 3; i += 1) await flush();
    expect(last("mapSaveBatch")).toEqual({ items: [{ lgcColIds: [1, 2], target: { logical: "코일 ID", phys: "COIL_ID" }, force: true }] });
    expect(gridRows().find((r) => r.key === ROWS[0].key)!.result).toBe("2행 맵핑(가안)");
    expect(visibleText(container.querySelector('[data-testid="lgc-target-summary"]')!)).toBe(
      "성공 2행 · 빠짐 1행 — 빠진 행은 추천 적용·[찾기]·용어 등록 뒤 다시 등록",
    );
  });

  it("사람 지정 이름(탭 ① 에서 담은 이름)이 있으면 그 이름으로 시작하고 배지를 보이며 그 이름으로 등록한다", async () => {
    searchRows = [{ ...ROWS[1], regLogical: "탈지 약제 보급 수량", regPhys: "ABS_AGNT_PRVS_QTY", regCnt: 2 }];
    await render();
    const row = gridRows()[0];
    expect(row.logical).toBe("탈지 약제 보급 수량");
    expect(row.phys).toBe("ABS_AGNT_PRVS_QTY");
    expect(row.gate).toBe("등록 가능 — 새 컬럼");
    const cell = await renderCell("logical", ROWS[1].key);
    expect(visibleText(cell.host)).toBe("탈지 약제 보급 수량사람 지정 이름");
    cell.unmount();
    expect(count("tokenSim")).toBe(0);
    await select([ROWS[1].key]);
    await act(async () => findButton(container, "선택 일괄 등록 1").click());
    await flush();
    await act(async () => (document.querySelector('[data-testid="lgc-target-batch-run"]') as HTMLButtonElement).click());
    for (let i = 0; i < 4; i += 1) await flush();
    expect(last("mapSaveBatch")).toEqual({ items: [{ lgcColIds: [3, 4], target: { logical: "탈지 약제 보급 수량", phys: "ABS_AGNT_PRVS_QTY" } }] });
  });

  it("사람이 고른 사전 컬럼은 colId 로 보낸다", async () => {
    await render();
    const cell = await renderCell("dictCol", ROWS[2].key);
    await act(async () => findButton(cell.host, "찾기").click());
    await flush();
    cell.unmount();
    expect(document.querySelector('[data-testid="column-pick-modal"]')).not.toBeNull();
    // 열자마자 조회조건에 새 물리명(*** 없음)을 넣고 조회한다(2026-12-21)
    expect((document.querySelector('[data-testid="column-pick-keyword"]') as HTMLInputElement).value).toBe("CFM_DH");
    expect(last("dictSearch")).toEqual({ keyword: "CFM_DH", limit: 200 });
  });

  it("맵핑 해제는 가안 행만, 대상에서 빼기는 고른 행의 ID 로 부른다", async () => {
    await render();
    await select([ROWS[0].key, ROWS[2].key]);
    await act(async () => findButton(container, "맵핑 해제").click());
    await answerConfirm("맵핑을 해제할까요?", true);
    expect(last("mapCancel")).toEqual({ lgcColIds: [1, 2] });

    await select([ROWS[2].key]);
    await act(async () => findButton(container, "대상에서 빼기").click());
    await answerConfirm("등록 대상에서 뺄까요?", true);
    expect(last("targetRemove")).toEqual({ lgcColIds: [5] });
  });
});
