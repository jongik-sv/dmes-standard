/** @vitest-environment happy-dom */

// lgcColMng 탭 ① 「선택한 컬럼」(시안 1-B) — 맵핑(제안 값·새 이름/사전 컬럼 고르기·체크한 행/컬럼명 전체·*** 막음·강제 맵핑·옛 → 새 확인),
// 낱말별 유사도(tokenSim)·등록 판정 단추, 등록 대상 넣기, 용어 대상으로, 다듬은 설명 기본값, 관련 테이블 「맵핑」 열, 오른쪽 위 상세 배치.
// 그리드는 그리지 않고 props 만 잡는다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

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

// 탭 ② 는 다른 작업에서 만든다 — 넘긴 낱말(focusWord)만 본다.
vi.mock("../../../pages/dma/lgcColMng/CandTab", () => ({
  CandTab: ({ focusWord }: { focusWord: string | null }) => createElement("div", { "data-testid": "cand-stub" }, focusWord ?? ""),
}));

import LgcColMngPage from "../../../pages/dma/lgcColMng/page";

import { clearToasts } from "../../helpers/toasts";
import { RBAC_STORE_KEY, answerConfirm, confirmBox, findButton, flush, installDomStorage, jsonResponse, typeInto, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const calls: Array<{ action: string; params: Record<string, unknown> }> = [];

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });
const reject = (message: string, code: string | null = null) => ({ meta: { success: false, message, code } });

const ROW = {
  columnName: "COIL_ID",
  groupStat: "SPLIT",
  mixed: false,
  tableCnt: 3,
  descCnt: 1,
  comments: "코일ID",
  cleanCmt: "코일ID",
  propLogical: "코일 ID",
  propPhys: "COIL_ID",
  physCnt: 1,
  placeholder: false,
  typeText: "VARCHAR2(20)",
  typeCnt: 1,
  exclCandCnt: 0,
  dictStat: "EXISTS",
};

const TABLES = [
  { lgcColId: 11, srcSys: "MES", owner: "MESAPUSER", tableName: "TB_A", procStat: "NAMED", colId: 7, colName: "코일 ID", colPhys: "COIL_ID", mapStat: "DRAFT" },
  { lgcColId: 12, srcSys: "MES", owner: "MESAPUSER", tableName: "TB_B", procStat: "SPLIT", colId: null, colName: null, colPhys: null, mapStat: null },
  { lgcColId: 13, srcSys: "APS", owner: "APSUSER", tableName: "TB_C", procStat: "EXCLUDED", colId: null, colName: null, colPhys: null, mapStat: null },
];

/** 시험마다 바꾸는 응답. */
let suggest: Record<string, unknown> = { logical: "코일 ID", phys: "COIL_ID", dictColId: null, placeholder: false };
let maps: Record<string, unknown>[] = [{ lgcColId: 11, owner: "MESAPUSER", tableName: "TB_A", colId: 7, colName: "코일 ID", colPhys: "COIL_ID", mapStat: "DRAFT" }];
let mapSaveReply: (params: Record<string, unknown>) => unknown = () => ok({ colId: 7, created: false, mapped: 1 });
let tokens: Record<string, unknown>[] = [];
let regName: { logical: string; phys: string; rowCnt: number } | null = null;
let simReply: () => unknown = () => ok({ tokens: [], encoderEnabled: true, model: "KURE" });
let cleanSuggestReply: (p: Record<string, unknown>) => unknown = (p) => ok({ status: "DONE", text: p.text, suggestion: p.text });
let dictRows: Record<string, unknown>[] = [];

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(LgcColMngPage)));
  });
  for (let i = 0; i < 4; i += 1) await flush();
}

async function openColumn() {
  await act(async () => {
    (mocks.grids.legacyList.onRowClick as (r: Record<string, unknown>) => void)(ROW);
  });
  for (let i = 0; i < 3; i += 1) await flush();
}

async function check(ids: number[]) {
  await act(async () => {
    (mocks.grids.legacyTables.onRowSelect as (ids: unknown[]) => void)(ids);
  });
  await flush();
}

const mapPart = () => container.querySelector('[data-testid="lgc-detail-map"]') as HTMLElement;
const input = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLInputElement;
const count = (action: string) => calls.filter((c) => c.action === action).length;
const buttonTexts = (el: Element) => [...el.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");

/** 맵핑 방법 단추 묶음(새 이름으로 등록 · 사전 컬럼 고르기). */
async function pickMode(value: "new" | "pick") {
  const radio = container.querySelector(`[data-testid="lgc-map-mode"] input[value="${value}"]`) as HTMLInputElement;
  await act(async () => radio.click());
  await flush();
}

describe("lgcColMng 맵핑", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    suggest = { logical: "코일 ID", phys: "COIL_ID", dictColId: null, placeholder: false };
    regName = null;
    maps = [
      { lgcColId: 11, owner: "MESAPUSER", tableName: "TB_A", procStat: "NAMED", colId: 7, colName: "코일 ID", colPhys: "COIL_ID", mapStat: "DRAFT" },
      { lgcColId: 12, owner: "MESAPUSER", tableName: "TB_B", procStat: "SPLIT", colId: null, colName: null, colPhys: null, mapStat: null },
      { lgcColId: 13, owner: "APSUSER", tableName: "TB_C", procStat: "EXCLUDED", colId: null, colName: null, colPhys: null, mapStat: null },
    ];
    tokens = [];
    simReply = () => ok({ tokens: [], encoderEnabled: true, model: "KURE" });
    dictRows = [];
    mapSaveReply = () => ok({ colId: 7, created: false, mapped: 1 });
    globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
      const url = String(inp);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        const params = body.params ?? {};
        calls.push({ action: m[1], params });
        if (m[1] === "search")
          return jsonResponse(ok({ rows: [ROW], totalCount: 1, page: 1, pageSize: 200, stateCounts: { ALL: 1 }, rowStateCounts: { ALL: 3 }, tblGroups: [], lastLoads: { COLUMN: null, TYPE: null } }));
        if (m[1] === "tables") return jsonResponse(ok({ columnName: "COIL_ID", counts: { ALL: 3 }, rows: TABLES }));
        if (m[1] === "view")
          return jsonResponse(
            ok({
              columnName: "COIL_ID",
              found: true,
              tableCnt: 3,
              descCnt: 1,
              groupStat: "SPLIT",
              rep: {
                cleanCmt: "코일ID",
                comments: "코일ID",
                cleanEdited: false,
                rowCnt: 3,
                lgcColIds: [11, 12, 13],
                tables: [],
                procStat: "SPLIT",
                propPhys: "COIL_ID",
                placeholder: false,
                split: { mode: "FORWARD", tokens },
              },
              descs: [{ cleanCmt: "코일ID", comments: "코일ID", rowCnt: 3, lgcColIds: [11, 12, 13], tables: [], procStat: "SPLIT", split: { mode: "FORWARD", tokens } }],
              refs: [],
              maps,
              suggest,
              regName,
            }),
          );
        if (m[1] === "tokenSim") return jsonResponse(simReply());
        if (m[1] === "dictSearch")
          return jsonResponse(ok({ rows: [{ colId: 42, columnName: "모코일 ID", physName: "MO_COIL_ID", domainId: 3, domainName: "ID", dataType: "VARCHAR2", length: 20, scale: null }, ...dictRows] }));
        if (m[1] === "mapSave") return jsonResponse(mapSaveReply(params));
        if (m[1] === "mapCancel") return jsonResponse(ok({ canceled: 1 }));
        if (m[1] === "targetAdd") return jsonResponse(ok({ added: 2 }));
        if (m[1] === "targetRemove") return jsonResponse(ok({ removed: 2 }));
        if (m[1] === "candAdd") return jsonResponse(ok({ added: 1 }));
        if (m[1] === "editClean") return jsonResponse(ok({ updated: 3, termWaitRows: 0, splitRows: 3, rows: [] }));
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    clearToasts();
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    document.body.innerHTML = "";
    globalThis.fetch = originalFetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  it("배치 — 왼쪽 컬럼 목록, 오른쪽 위 「선택한 컬럼」(용어 분해 → 등록 판정 → 맵핑), 오른쪽 아래 「관련 테이블」", async () => {
    await render();
    await openColumn();
    const detail = container.querySelector('[data-testid="lgc-detail"]')!;
    const tblTitle = Array.from(container.querySelectorAll(".content-panel")).find((p) => visibleText(p).includes("관련 테이블 — COIL_ID"))!;
    const listPanel = Array.from(container.querySelectorAll(".content-panel")).find((p) => visibleText(p).includes("컬럼 — 컬럼명 하나에 한 행"))!;
    expect(tblTitle).toBeTruthy();
    const right = detail.closest(".content-panel")!.parentElement!.closest("[class*='content-body']")!;
    expect(right.contains(tblTitle)).toBe(true);
    expect(right.contains(listPanel)).toBe(false);
    expect(detail.compareDocumentPosition(tblTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const text = visibleText(detail);
    const order = ["용어 분해 · 낱말별 유사도(KURE)", "등록 판정", "맵핑 — 사전 컬럼에 연결", "설명 고치기"].map((h) => text.indexOf(h));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // 「다음 할 일」 칸은 없다(등록 판정이 대신한다).
    expect(text).not.toContain("다음 할 일");
  });

  it("새 논리명·물리명을 view.suggest 로 채우고 지금 맵핑을 사전 컬럼별로 보인다(맵핑 안 됨 행 포함)", async () => {
    maps = [...maps, { lgcColId: 14, owner: "MESAPUSER", tableName: "TB_D", procStat: "SPLIT", colId: 42, colName: "모코일 ID", colPhys: "MO_COIL_ID", mapStat: "CONFIRMED" }];
    await render();
    await openColumn();
    expect(input("lgc-map-logical").value).toBe("코일 ID");
    expect(input("lgc-map-phys").value).toBe("COIL_ID");
    const groups = visibleText(container.querySelector('[data-testid="lgc-map-groups"]')!);
    expect(groups).toContain("COIL_ID → 코일 ID COIL_ID 가안 1행");
    expect(groups).toContain("COIL_ID → 모코일 ID MO_COIL_ID 확정 1행");
    // 제외 행은 세지 않는다.
    expect(groups).toContain("COIL_ID → — 맵핑 안 됨 1행");
    const scope = visibleText(mapPart());
    expect(scope).toContain("관련 테이블에서 체크한 행 0개");
    expect(scope).toContain("이 컬럼명 전체 3행");
  });

  it("관련 테이블 「맵핑」 열 — 사전 컬럼 이름·물리명과 가안·확정 배지, 없으면 「맵핑 안 됨」", async () => {
    await render();
    await openColumn();
    type Col = { key: string; header: string; render?: (v: unknown, row: Record<string, unknown>) => unknown };
    const cols = mocks.grids.legacyTables.columns as Col[];
    expect(cols.map((c) => c.header)).toEqual(["OWNER", "TABLE_NAME", "설명(원문)", "타입", "맵핑", "확인"]);
    expect(mocks.grids.legacyTables.selectable).toBe(true);
    const col = cols.find((c) => c.key === "colPhys")!;
    const host = document.createElement("div");
    const r = createRoot(host);
    act(() => {
      r.render(col.render!("COIL_ID", { colName: "코일 ID", mapStat: "CONFIRMED" }) as ReturnType<typeof createElement>);
    });
    expect(Array.from(host.querySelectorAll(".cm-grid-badge")).map((b) => visibleText(b))).toEqual(["확정"]);
    expect(visibleText(host)).toContain("코일 ID COIL_ID");
    act(() => {
      r.render(col.render!(null, {}) as ReturnType<typeof createElement>);
    });
    expect(visibleText(host)).toBe("맵핑 안 됨");
    act(() => r.unmount());
  });

  it("*** 가 든 새 이름이면 경고를 보이고 [컬럼 등록 대상으로]는 이름 없이 담는다(targetAdd)", async () => {
    suggest = { logical: "코일 ***", phys: "COIL_***", dictColId: null, placeholder: true };
    await render();
    await openColumn();
    expect(visibleText(container.querySelector('[data-testid="lgc-map-placeholder"]')!)).toContain("*** 자리는 미등록 낱말");
    expect(buttonTexts(mapPart())).not.toContain("맵핑 등록");
    expect(visibleText(container.querySelector('[data-testid="lgc-map-stage-help"]')!)).toContain("이름 없이 담습니다");
    await act(async () => findButton(mapPart(), "컬럼 등록 대상으로").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "targetAdd").map((c) => c.params)).toEqual([{ columnNames: ["COIL_ID"] }]);
    expect(count("mapSave")).toBe(0);
  });

  it("직접 입력이 비면 이름 없이 담는다", async () => {
    await render();
    await openColumn();
    await typeInto(input("lgc-map-phys"), "");
    expect(buttonTexts(mapPart())).not.toContain("맵핑 등록");
    expect(visibleText(container.querySelector('[data-testid="lgc-map-stage-help"]')!)).toContain("이름 없이 담습니다");
  });

  it("새 물리명이 사전에 있으면 「사전에 같은 물리명 … 있음」 을 알린다", async () => {
    await render();
    await openColumn();
    await typeInto(input("lgc-map-phys"), "MO_COIL_ID");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    for (let i = 0; i < 3; i += 1) await flush();
    expect(visibleText(container.querySelector('[data-testid="lgc-map-exists"]')!)).toBe(
      "사전에 같은 물리명 「모코일 ID (MO_COIL_ID)」 있음 — 논리명이 달라 담을 때 한 번 더 확인(그 컬럼에 강제 연결 가능)",
    );
  });

  it("[사전 컬럼 고르기] → 찾기로 고르면 colId 로 체크한 행에 맵핑하고, 옛 → 새 확인 뒤 다시 조회한다", async () => {
    mapSaveReply = () => ok({ colId: 42, created: false, mapped: 1 });
    await render();
    await openColumn();
    await pickMode("pick");
    expect(container.querySelector('[data-testid="lgc-map-logical"]')).toBeNull();
    await act(async () => findButton(mapPart(), "사전 컬럼 찾기").click());
    await flush();
    await typeInto(document.querySelector('[data-testid="column-pick-keyword"]') as HTMLInputElement, "모코일");
    await act(async () => (document.querySelector('[data-testid="column-pick-search"]') as HTMLButtonElement).click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "dictSearch" && c.params.keyword === "모코일")?.params).toEqual({ keyword: "모코일", limit: 200 });
    const pickGrid = mocks.grids["modal-lgcDictPick"];
    const row = (pickGrid.data as Record<string, unknown>[])[0];
    await act(async () => (pickGrid.onRowDoubleClick as (r: unknown) => void)(row));
    for (let i = 0; i < 3; i += 1) await flush();
    const picked = visibleText(container.querySelector('[data-testid="lgc-map-picked"]')!);
    expect(picked).toContain("모코일 ID");
    expect(picked).toContain("MO_COIL_ID");

    await check([11]);
    expect(visibleText(mapPart())).toContain("관련 테이블에서 체크한 행 1개");
    const before = { search: count("search"), tables: count("tables"), view: count("view") };
    await act(async () => findButton(mapPart(), "맵핑 등록").click());
    await flush();
    const box = confirmBox("사전 컬럼: 모코일 ID (MO_COIL_ID)")!;
    expect(box.textContent).toContain("관련 테이블에서 체크한 행 1행");
    expect(box.textContent).toContain("- 코일 ID (COIL_ID) 1행 → 모코일 ID (MO_COIL_ID)");
    await answerConfirm("사전 컬럼: 모코일 ID (MO_COIL_ID)", true);
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "mapSave").map((c) => c.params)).toEqual([{ lgcColIds: [11], target: { colId: 42 } }]);
    expect(document.body.textContent).toContain("사전 컬럼 「모코일 ID」에 1행을 맵핑했습니다");
    expect(count("search")).toBe(before.search + 1);
    expect(count("tables")).toBe(before.tables + 1);
    expect(count("view")).toBe(before.view + 1);
  });

  it("[새 이름으로 등록] 으로 돌아가면 입력 칸이 그대로 있다", async () => {
    await render();
    await openColumn();
    await pickMode("pick");
    await pickMode("new");
    expect(input("lgc-map-logical").value).toBe("코일 ID");
  });

  it("새 이름 — 사전 컬럼을 만들지 않고 이름과 함께 등록 대상에 담는다(columnName 으로 보냄)", async () => {
    mapSaveReply = () => ok({ colId: null, created: false, mapped: 0, staged: 2, regLogical: "코일 번호", regPhys: "COIL_NO", warnings: [] });
    await render();
    await openColumn();
    await typeInto(input("lgc-map-logical"), "코일 번호");
    await typeInto(input("lgc-map-phys"), "COIL_NO");
    expect(buttonTexts(mapPart())).not.toContain("맵핑 등록");
    expect(visibleText(container.querySelector('[data-testid="lgc-map-stage-help"]')!)).toBe(
      "새 이름은 「등록 대상」 탭 [모두 등록]에서 한 번에 사전 컬럼으로 만들고 맵핑합니다",
    );
    await act(async () => findButton(mapPart(), "컬럼 등록 대상으로").click());
    await flush();
    const box = confirmBox("새 이름: 코일 번호 (COIL_NO)")!;
    expect(box.textContent).toContain("COIL_ID 전체(제외·보류 빼고) 2행");
    expect(box.textContent).toContain("「등록 대상」 탭 [모두 등록]");
    await answerConfirm("새 이름: 코일 번호 (COIL_NO)", true);
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "mapSave").map((c) => c.params)).toEqual([
      { columnName: "COIL_ID", target: { logical: "코일 번호", phys: "COIL_NO" } },
    ]);
    expect(count("targetAdd")).toBe(0);
    expect(document.body.textContent).toContain("새 이름 「코일 번호 (COIL_NO)」으로 2행을 「등록 대상」에 담았습니다");
  });

  it("담아 둔 사람 지정 이름이 있으면 그 이름으로 채우고 배지를 보인다", async () => {
    regName = { logical: "코일 식별 번호", phys: "COIL_IDNT_NO", rowCnt: 2 };
    await render();
    await openColumn();
    expect(input("lgc-map-logical").value).toBe("코일 식별 번호");
    expect(input("lgc-map-phys").value).toBe("COIL_IDNT_NO");
    expect(visibleText(container.querySelector('[data-testid="lgc-map-regname"]')!)).toBe("사람 지정 이름코일 식별 번호 (COIL_IDNT_NO)· 등록 대상에 2행 담김");
  });

  it("제안이 사전 컬럼을 가리키면 [사전 컬럼 고르기] 로 열고 colId 로 보낸다", async () => {
    suggest = { logical: "코일 ID", phys: "COIL_ID", dictColId: 7, placeholder: false };
    await render();
    await openColumn();
    expect(visibleText(container.querySelector('[data-testid="lgc-map-picked"]')!)).toContain("COIL_ID");
    await act(async () => findButton(mapPart(), "맵핑 등록").click());
    await answerConfirm("사전 컬럼: 코일 ID (COIL_ID)", true);
    expect(calls.find((c) => c.action === "mapSave")?.params).toEqual({ columnName: "COIL_ID", target: { colId: 7 } });
  });

  it("대상 행이 모두 확정 맵핑이면 [맵핑 등록]을 막는다", async () => {
    maps = [
      { lgcColId: 11, owner: "O", tableName: "TB_A", procStat: "RULED", colId: 7, colName: "코일 ID", colPhys: "COIL_ID", mapStat: "CONFIRMED" },
      { lgcColId: 13, owner: "O", tableName: "TB_C", procStat: "EXCLUDED", colId: null, colName: null, colPhys: null, mapStat: null },
    ];
    await render();
    await openColumn();
    expect(findButton(mapPart(), "컬럼 등록 대상으로").disabled).toBe(true);
    await pickMode("pick");
    expect(findButton(mapPart(), "맵핑 등록").disabled).toBe(true);
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-gate"]')!)).toBe("맵핑 확정됨 — 바꾸려면 변환 규칙에서 확정 해제");
  });

  it("같은 물리명·다른 논리명이면 담은 뒤 경고(MDM019)로 강제 맵핑을 묻고 force 로 다시 보낸다", async () => {
    mapSaveReply = (p) =>
      p.force
        ? ok({ colId: 7, created: false, mapped: 1 })
        : ok({ colId: null, created: false, mapped: 0, staged: 1, warnings: [{ code: "MDM019", message: "물리명 COIL_ID 은(는) 사전에 「코일 아이디」(으)로 있습니다.", dictColId: 7 }] });
    await render();
    await openColumn();
    await check([12]);
    await typeInto(input("lgc-map-logical"), "코일 식별자");
    await act(async () => findButton(mapPart(), "컬럼 등록 대상으로").click());
    await answerConfirm("새 이름: 코일 식별자 (COIL_ID)", true);
    for (let i = 0; i < 3; i += 1) await flush();
    expect(document.body.textContent).toContain("1행을 「등록 대상」에 담았습니다");
    await answerConfirm("같은 물리명 컬럼 「COIL_ID」에 강제로 맵핑할까요?", true);
    expect(calls.filter((c) => c.action === "mapSave").map((c) => c.params)).toEqual([
      { lgcColIds: [12], target: { logical: "코일 식별자", phys: "COIL_ID" } },
      { lgcColIds: [12], target: { logical: "코일 식별자", phys: "COIL_ID" }, force: true },
    ]);
    expect(document.body.textContent).toContain("사전 컬럼 「코일 식별자」에 1행을 맵핑했습니다");
  });

  it("맵핑 해제 — 같은 대상 고르기로 mapCancel", async () => {
    await render();
    await openColumn();
    await check([11, 12]);
    await act(async () => findButton(mapPart(), "맵핑 해제").click());
    await answerConfirm("관련 테이블에서 체크한 행의 맵핑 1행을 해제할까요?", true);
    expect(calls.find((c) => c.action === "mapCancel")?.params).toEqual({ lgcColIds: [11, 12] });
    expect(document.body.textContent).toContain("1행의 맵핑을 해제했습니다");
  });

  it("맵핑 칸 [컬럼 등록 대상으로](사전 컬럼 고르기) — 이름 없이, 체크한 행이면 lgcColIds, 아니면 columnName", async () => {
    await render();
    await openColumn();
    await pickMode("pick");
    await act(async () => findButton(mapPart(), "컬럼 등록 대상으로").click());
    for (let i = 0; i < 3; i += 1) await flush();
    await check([12]);
    await pickMode("pick"); // 다시 조회하면 처음 모드로 돌아간다
    await act(async () => findButton(mapPart(), "컬럼 등록 대상으로").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "targetAdd").map((c) => c.params)).toEqual([{ columnNames: ["COIL_ID"] }, { lgcColIds: [12] }]);
    expect(document.body.textContent).toContain("2행을 등록 대상에 담았습니다");
  });
});

describe("lgcColMng 탭 ① 목록·탭 줄 단추", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
      const url = String(inp);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        calls.push({ action: m[1], params: body.params ?? {} });
        if (m[1] === "search")
          return jsonResponse(ok({ rows: [ROW, { ...ROW, columnName: "ABS_TEM" }], totalCount: 2, page: 1, pageSize: 200, stateCounts: { ALL: 2 }, rowStateCounts: { ALL: 4 }, tblGroups: [], lastLoads: { COLUMN: null, TYPE: null } }));
        if (m[1] === "targetAdd") return jsonResponse(ok({ added: 5 }));
        if (m[1] === "targetRemove") return jsonResponse(ok({ removed: 5 }));
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    clearToasts();
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    document.body.innerHTML = "";
    globalThis.fetch = originalFetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  it("작업 흐름 4단계, 목록 체크 열·맵핑·대상 열, 체크한 컬럼명으로 targetAdd·targetRemove", async () => {
    await render();
    const flow = visibleText(container.querySelector('[data-testid="lgc-flow"]')!);
    expect(flow).toContain("작업 흐름");
    expect(flow).toContain("④ 변환 규칙에서 확정");
    const list = mocks.grids.legacyList;
    expect(list.selectable).toBe(true);
    expect(list.multiSelect).toBe(true);
    const headers = (list.columns as { header: string }[]).map((c) => c.header);
    expect(headers.slice(-2)).toEqual(["맵핑", "대상"]);
    const tabRow = container.querySelector('[data-testid="lgc-tab-buttons"]') as HTMLElement;
    expect([...tabRow.querySelectorAll("button")].map((b) => b.textContent?.trim())).toEqual([
      "컬럼 등록 대상으로 0",
      "대상에서 빼기",
      "보류",
      "제외",
      "되돌리기",
      "낱말로 자르기",
      "낱말 합치기",
      "엑셀 내려받기",
    ]);
    expect(findButton(tabRow, "컬럼 등록 대상으로 0").disabled).toBe(true);
    await act(async () => {
      (list.onRowSelect as (ids: unknown[]) => void)(["COIL_ID", "ABS_TEM"]);
    });
    await flush();
    await act(async () => findButton(tabRow, "컬럼 등록 대상으로 2").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "targetAdd")?.params).toEqual({ columnNames: ["COIL_ID", "ABS_TEM"] });
    expect(document.body.textContent).toContain("5행을 등록 대상에 담았습니다 — 「등록 대상」 탭에서 한 번에 처리");
    // 다시 조회하면 체크를 비운다.
    expect(findButton(tabRow, "컬럼 등록 대상으로 0")).toBeTruthy();
    await act(async () => {
      (mocks.grids.legacyList.onRowSelect as (ids: unknown[]) => void)(["ABS_TEM"]);
    });
    await flush();
    await act(async () => findButton(tabRow, "대상에서 빼기").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "targetRemove")?.params).toEqual({ columnNames: ["ABS_TEM"] });
  });

  it("목록 칸 — 설명의 모르는 낱말 표시, 맵핑·대상 배지", async () => {
    await render();
    type Col = { key: string; render?: (v: unknown, row: Record<string, unknown>) => unknown };
    const cols = mocks.grids.legacyList.columns as Col[];
    const host = document.createElement("div");
    const r = createRoot(host);
    const show = (key: string, row: Record<string, unknown>) => {
      const c = cols.find((x) => x.key === key)!;
      act(() => {
        r.render(c.render!(row[key], row) as ReturnType<typeof createElement>);
      });
      return host;
    };
    const desc = show("propLogical", { propLogical: "탈지 *** 보급", tokens: [{ surface: "탈지", status: "MATCHED" }, { surface: "약품", status: "UNKNOWN" }, { surface: "보급", status: "MATCHED" }] });
    expect(visibleText(desc)).toBe("탈지 약품 보급");
    const marks = [...desc.querySelectorAll("[data-unknown-word]")];
    expect(marks.map((m) => m.textContent)).toEqual(["약품"]);
    expect(marks[0].getAttribute("title")).toBe("용어 사전에 없음");
    expect(visibleText(show("propLogical", { propLogical: "탈지약품", unknownWords: ["약품"] }))).toBe("탈지약품");
    expect(host.querySelectorAll("[data-unknown-word]")).toHaveLength(1);
    expect(visibleText(show("mappedCnt", { mappedCnt: 2, mapColCnt: 2 }))).toBe("여러 개");
    expect(visibleText(show("mappedCnt", { mappedCnt: 0 }))).toBe("맵핑 안 됨");
    expect(visibleText(show("regTarget", { regTarget: "PART" }))).toBe("일부 대상");
    act(() => r.unmount());
  });
});

describe("lgcColMng 선택한 컬럼 — 낱말 유사도·등록 판정·용어 대상·다듬은 설명", () => {
  let candWords: Record<string, unknown>[] = [];

  beforeEach(() => {
    candWords = [];
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    suggest = { logical: "탈지 *** 보급 ***", phys: "ABS_***_PRVS_***", dictColId: null, placeholder: true };
    maps = [{ lgcColId: 11, owner: "O", tableName: "TB_A", procStat: "TERM_WAIT", colId: null, colName: null, colPhys: null, mapStat: null }];
    tokens = [
      { seq: 1, surface: "탈지", status: "MATCHED", termName: "탈지", abbr: "ABS", numeric: false },
      { seq: 2, surface: "약품", status: "UNKNOWN", termName: null, abbr: null, numeric: false },
      { seq: 3, surface: "보급", status: "MATCHED", termName: "보급", abbr: "PRVS", numeric: false },
      { seq: 4, surface: "량", status: "UNKNOWN", termName: null, abbr: null, numeric: false },
    ];
    const t = (seq: number, surface: string, status: string, matchScore: number | null, candidates: unknown[]) => ({ seq, surface, status, termId: null, termName: null, abbr: null, matchScore, candidates });
    simReply = () =>
      ok({
        encoderEnabled: true,
        model: "KURE",
        tokens: [
          t(1, "탈지", "MATCHED", 0.99, [{ termId: 1, termName: "탈지 탱크", abbr: "ABS_TNK", score: 0.82 }, { termId: 2, termName: "건조", abbr: "DRY", score: 0.6 }]),
          t(2, "약품", "UNKNOWN", null, [{ termId: 3, termName: "약제", abbr: "AGNT", score: 0.81 }, { termId: 4, termName: "약액", abbr: "SOLN", score: 0.77 }]),
          t(3, "보급", "MATCHED", 0.97, []),
          t(4, "량", "UNKNOWN", null, [{ termId: 5, termName: "수량", abbr: "QTY", score: 0.84 }]),
        ],
      });
    dictRows = [];
    globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
      const url = String(inp);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        const params = body.params ?? {};
        calls.push({ action: m[1], params });
        if (m[1] === "search")
          return jsonResponse(ok({ rows: [{ ...ROW, regTarget: "Y" }], totalCount: 1, page: 1, pageSize: 200, stateCounts: { ALL: 1 }, rowStateCounts: { ALL: 1 }, tblGroups: [], lastLoads: { COLUMN: null, TYPE: null } }));
        if (m[1] === "tables")
          return jsonResponse(ok({ columnName: "COIL_ID", counts: { ALL: 1 }, rows: [{ lgcColId: 11, srcSys: "MES", owner: "O", tableName: "TB_A", procStat: "TERM_WAIT", comments: "탈지약품보급량", cleanCmt: "탈지약품보급량" }] }));
        if (m[1] === "view")
          return jsonResponse(
            ok({
              columnName: "COIL_ID",
              found: true,
              tableCnt: 1,
              descCnt: 1,
              groupStat: "TERM_WAIT",
              typeText: "NUMBER(3)",
              rep: { cleanCmt: "탈지약품보급량", comments: "탈지약품보급량", cleanEdited: false, rowCnt: 1, lgcColIds: [11], tables: [], procStat: "TERM_WAIT", split: { mode: "FORWARD", tokens } },
              descs: [{ descKey: "탈지약품보급량", cleanCmt: "탈지약품보급량", comments: "탈지약품보급량", rowCnt: 1, lgcColIds: [11], tables: [], procStat: "TERM_WAIT", split: { mode: "FORWARD", tokens } }],
              refs: [],
              candWords,
              maps,
              suggest,
            }),
          );
        if (m[1] === "tokenSim") return jsonResponse(simReply());
        if (m[1] === "dictSearch") return jsonResponse(ok({ rows: dictRows }));
        if (m[1] === "candAdd") return jsonResponse(ok({ added: 1 }));
        if (m[1] === "editClean") return jsonResponse(ok({ updated: 1, termWaitRows: 1, splitRows: 0, rows: [] }));
        if (m[1] === "cleanSuggest") return jsonResponse(cleanSuggestReply(params));
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    clearToasts();
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    document.body.innerHTML = "";
    globalThis.fetch = originalFetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  const detail = () => container.querySelector('[data-testid="lgc-detail"]') as HTMLElement;

  it("머리 줄 — 등록 대상 배지와 설명의 모르는 낱말 표시", async () => {
    await render();
    await openColumn();
    const head = container.querySelector('[data-testid="lgc-detail-head"]') as HTMLElement;
    expect(visibleText(head)).toContain("등록 대상");
    expect([...head.querySelectorAll("[data-unknown-word]")].map((m) => m.textContent)).toEqual(["약품", "량"]);
    // 관련 테이블 설명도 같은 설명 묶음의 모르는 낱말을 받는다.
    expect((mocks.grids.legacyTables.data as Record<string, unknown>[])[0].unknownWords).toEqual(["약품", "량"]);
  });

  it("칩 점수·비슷한 용어 표(5줄 높이 스크롤), 칩을 누르면 그 낱말 표로 바뀐다", async () => {
    await render();
    await openColumn();
    expect(calls.find((c) => c.action === "tokenSim")?.params).toEqual({ columnName: "COIL_ID" });
    const chips = visibleText(container.querySelector('[data-testid="lgc-detail-chips"]')!);
    expect(chips).toContain("탈지 ABS 0.99");
    expect(chips).toContain("약품 *** → 약제 0.81");
    // 처음엔 첫 미등록 낱말(약품)이 골라져 있다.
    const sim = () => visibleText(container.querySelector('[data-testid="lgc-detail-sim"]')!);
    expect(sim()).toContain("낱말 「약품」 — 미등록 낱말 · 비슷한 등록 용어 순위");
    expect(sim()).toContain("같은 뜻 후보");
    const chipBtn = [...container.querySelectorAll('[data-testid="lgc-detail-chips"] button')].find((b) => b.textContent?.startsWith("탈지")) as HTMLButtonElement;
    await act(async () => chipBtn.click());
    expect(sim()).toContain("낱말 「탈지」 — 등록된 용어와 일치 0.99 · 비슷한 다른 용어");
    const rows = [...container.querySelectorAll('[data-testid="lgc-detail-sim-table"] tbody tr')].map((tr) => visibleText(tr));
    expect(container.querySelector<HTMLElement>('[data-testid="lgc-detail-sim-scroll"]')!.style.maxHeight).toBe("156px");
    expect(rows).toEqual(["1탈지 탱크ABS_TNK0.82같은 뜻 후보", "2건조DRY0.60"]);
  });

  it("등록 판정 — 불가 한 줄, [추천으로 이름 고치기] 가 맵핑 새 이름을 채운다", async () => {
    await render();
    await openColumn();
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-gate"]')!)).toBe("컬럼 등록 불가 — 미등록 낱말 2개");
    const judge = container.querySelector('[data-testid="lgc-detail-judge"]') as HTMLElement;
    expect(visibleText(judge)).toContain("임베딩 추천: 약품 → 약제(0.81), 량 → 수량(0.84)");
    expect(visibleText(container.querySelector('[data-testid="lgc-map-stage-help"]')!)).toContain("이름 없이 담습니다");
    await act(async () => findButton(judge, "추천으로 이름 고치기").click());
    await flush();
    expect(input("lgc-map-logical").value).toBe("탈지 약제 보급 수량");
    expect(input("lgc-map-phys").value).toBe("ABS_AGNT_PRVS_QTY");
    expect(visibleText(container.querySelector('[data-testid="lgc-map-stage-help"]')!)).toContain("「등록 대상」 탭 [모두 등록]");
    expect(findButton(mapPart(), "컬럼 등록 대상으로").disabled).toBe(false);
  });

  it("추천 이름이 사전에 있으면 [이 사전 컬럼에 맵핑] 이 그 컬럼을 고른다", async () => {
    dictRows = [{ colId: 77, columnName: "탈지 약제 보급 수량", physName: "ABS_AGNT_PRVS_QTY", domainId: 1, domainName: "수량", dataType: "NUMBER", length: 3, scale: null }];
    await render();
    await openColumn();
    for (let i = 0; i < 3; i += 1) await flush();
    const judge = container.querySelector('[data-testid="lgc-detail-judge"]') as HTMLElement;
    await act(async () => findButton(judge, "이 사전 컬럼에 맵핑").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(visibleText(container.querySelector('[data-testid="lgc-map-picked"]')!)).toContain("ABS_AGNT_PRVS_QTY");
  });

  it("모르는 낱말이 모두 확인함 — 용어 사전 등록만 남았다고 알리고 [용어 대상으로] 를 보이지 않는다", async () => {
    candWords = [{ word: "약품", candId: 1, candStat: "CONFIRMED" }, { word: "량", candId: 2, candStat: "CONFIRMED" }];
    await render();
    await openColumn();
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-gate"]')!)).toBe("용어 사전 등록만 남음 — 확인함 낱말 2개");
    const judge = container.querySelector('[data-testid="lgc-detail-judge"]') as HTMLElement;
    expect(visibleText(judge)).toContain("[확인함 일괄 등록]");
    expect(visibleText(judge)).not.toContain("임베딩 추천");
    const sim = container.querySelector('[data-testid="lgc-detail-sim"]') as HTMLElement;
    expect(visibleText(sim)).toContain("낱말 「약품」 — 확인함(용어 사전 등록 전)");
    for (const box of [judge, sim]) {
      const labels = [...box.querySelectorAll("button")].map((b) => b.textContent?.trim());
      expect(labels).toContain("용어 대상 탭에서 보기");
      expect(labels).not.toContain("용어 대상으로");
    }
  });

  it("[용어 대상으로] 는 그 낱말을 이 컬럼의 행과 함께 candAdd, [용어 대상 탭에서 보기] 는 탭 ② 로", async () => {
    await render();
    await openColumn();
    const sim = container.querySelector('[data-testid="lgc-detail-sim"]') as HTMLElement;
    await act(async () => findButton(sim, "용어 대상으로").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "candAdd")?.params).toEqual({ words: ["약품"], lgcColIds: [11] });
    const judge = container.querySelector('[data-testid="lgc-detail-judge"]') as HTMLElement;
    await act(async () => findButton(judge, "용어 대상으로").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "candAdd").map((c) => c.params.words)).toEqual([["약품"], ["약품", "량"]]);
    await act(async () => findButton(judge, "용어 대상 탭에서 보기").click());
    await flush();
    const selectedTab = [...container.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.textContent?.trim());
    expect(selectedTab).toContain("용어 대상·내용 유추");
    expect(visibleText(container.querySelector('[data-testid="cand-stub"]')!)).toBe("약품");
  });

  it("인코더가 꺼지면 한 줄 안내만, tokenSim 이 실패해도 카드는 그대로", async () => {
    simReply = () => ok({ encoderEnabled: false, model: null, tokens: [] });
    await render();
    await openColumn();
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-sim-off"]')!)).toBe("임베딩 모델이 꺼져 있어 유사도를 표시하지 않습니다");
    act(() => root?.unmount());
    container.remove();
    simReply = () => reject("인코더 오류");
    await render();
    await openColumn();
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-chips"]')!)).toContain("약품 ***");
    expect(visibleText(detail())).toContain("낱말별 유사도를 불러오지 못했습니다");
    expect(document.body.textContent).not.toContain("인코더 오류");
  });

  it("LLM 띄어쓰기 제안 — 넣고(retry) 끝날 때까지 다시 묻고, [칸에 넣기] 뒤 고친 설명 저장", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let n = 0;
      cleanSuggestReply = (p) =>
        ok(n++ === 0 ? { status: "RUNNING", text: p.text } : { status: "DONE", text: p.text, suggestion: "탈지 약품 보급량", model: "m" });
      await render();
      await openColumn();
      const box = container.querySelector('[data-testid="lgc-clean-suggest"]') as HTMLElement;
      await act(async () => findButton(box, "LLM 띄어쓰기 제안").click());
      await act(async () => {
        vi.advanceTimersByTime(1600);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(calls.filter((c) => c.action === "cleanSuggest").map((c) => c.params)).toEqual([
        { text: "탈지 약품 보급 량", retry: true },
        { text: "탈지 약품 보급 량" },
      ]);
      expect(visibleText(container.querySelector('[data-testid="lgc-clean-suggest-text"]')!)).toBe("탈지 약품 보급량");
      await act(async () => findButton(box, "칸에 넣기").click());
      expect(input("lgc-detail-clean").value).toBe("탈지 약품 보급량");
      await act(async () => findButton(detail(), "고친 설명 저장").click());
      for (let i = 0; i < 3; i += 1) await flush();
      expect(calls.find((c) => c.action === "editClean")?.params).toEqual({ ids: [11], cleanCmt: "탈지 약품 보급량", revert: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("LLM 띄어쓰기 제안 — 칸 글이 바뀌면 받은 제안을 지운다(다른 글에 넣지 않음)", async () => {
    cleanSuggestReply = (p) => ok({ status: "DONE", text: p.text, suggestion: "탈지 약품 보급량" });
    await render();
    await openColumn();
    const box = container.querySelector('[data-testid="lgc-clean-suggest"]') as HTMLElement;
    await act(async () => findButton(box, "LLM 띄어쓰기 제안").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(container.querySelector('[data-testid="lgc-clean-suggest-text"]')).not.toBeNull();
    await typeInto(input("lgc-detail-clean"), "다른 설명");
    await flush();
    expect(container.querySelector('[data-testid="lgc-clean-suggest-text"]')).toBeNull();
    expect(visibleText(box)).not.toContain("칸에 넣기");
  });

  it("LLM 띄어쓰기 제안 실패는 까닭을 보인다", async () => {
    cleanSuggestReply = (p) => ok({ status: "FAILED", text: p.text, error: "제안이 설명 글자를 바꿨습니다: x" });
    await render();
    await openColumn();
    const box = container.querySelector('[data-testid="lgc-clean-suggest"]') as HTMLElement;
    await act(async () => findButton(box, "LLM 띄어쓰기 제안").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(visibleText(box)).toContain("글자를 바꿨습니다");
  });

  it("다듬은 설명은 낱말을 띄운 글로 시작하고 그대로 저장할 수 있다", async () => {
    await render();
    await openColumn();
    expect(input("lgc-detail-clean").value).toBe("탈지 약품 보급 량");
    await act(async () => findButton(detail(), "고친 설명 저장").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "editClean")?.params).toEqual({ ids: [11], cleanCmt: "탈지 약품 보급 량", revert: false });
  });
});
