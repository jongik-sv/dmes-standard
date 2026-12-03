/** @vitest-environment happy-dom */

// TSK-08-03 design §3.2 — 열 설정 렌더 스모크(happy-dom). 순수 로직은 column-draft.test.ts 가 덮고, 여기서는 화면 연결만 본다:
// 초안 편집 → 검사 표시 → 적용 요청 본문(part COLUMNS, grids.rows.rows)·거부 시 요청 없음, 초안 dirty 면 표 저장 차단, 열 머리 하이라이트.
// 2026-11-26(547921a5b) 열 설정이 표 아래 접는 섹션에서 팝업(shared Modal)으로 옮겨졌다 — 팝업 내용은 document.body 의 포털에 그려지므로
// 팝업 안은 document 로 찾는다. 접기·펼치기 시험과 "열 머리를 누르면 펼친다" 시험은 없앴고, 지금 동작(닫아도 초안 유지·머리 클릭은 열지 않음)으로 바꿨다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

import { DecisionTableCard } from "../../../pages/dme/ruleEdit/decision-table/DecisionTableCard";
import { ColumnSettingsSection } from "../../../pages/dme/ruleEdit/sections/columns/ColumnSettingsSection";
import { ColumnDraftSharedContext, type ColumnDraftShared } from "../../../pages/dme/ruleEdit/sections/column-draft-context";
import { TABLE_SECTIONS } from "../../../pages/dme/ruleEdit/sections";
import { columnDraftStorageKey, draftFromView, newColumn, type ColumnDraftRow } from "../../../pages/dme/ruleEdit/sections/columns/column-draft";
import type { RuleEditCardProps } from "../../../pages/dme/ruleEdit/cards";
import type { RuleEditView } from "../../../pages/dme/ruleEdit/types";
import { findButton, flush, installDomStorage, jsonResponse, selectValue, settleGrid, typeInto, visibleText } from "../helpers/render";
import { ContractChangeNotice } from "../../../pages/dme/ruleEdit/sections/contract/ContractChangeNotice";
import { PROD_WGT_CALC, PROD_WGT_CALC_PV2 } from "../../fixtures/evalex-rules";
import { ast } from "../../helpers/parse-expr";
import { draftView, sourceOf } from "./fixtures";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
let bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
let writes = 0;
const notices: unknown[] = [];

const CANDIDATES = [
  { name: "COIL_THK", label: "두께", kind: "COLUMN" as const },
  { name: "COIL_WID", label: "폭", kind: "COLUMN" as const },
  { name: "SURF_GRD", label: "표면등급", kind: "COLUMN" as const },
];

function view(over: Partial<RuleEditView> = {}): RuleEditView {
  return {
    ...draftView("e2e_mdm_steward"),
    varCandidates: CANDIDATES,
    varMeta: [],
    ...over,
  };
}

function props(v: RuleEditView, canDo: (a: string) => boolean = () => true): RuleEditCardProps {
  return {
    view: v,
    me: v.me,
    editable: v.editable,
    reload: async () => {},
    selectVer: async () => {},
    notify: (n) => notices.push(n),
    runWrite: async (fn) => {
      const r = await fn();
      writes++;
      return r;
    },
    setDirty: () => {},
    canDo,
    busy: false,
  };
}

async function mount(node: ReturnType<typeof createElement>) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, node));
  });
  await flush();
}

/** 다시 그린다 — 같은 root 에 DmesUiProvider 로 감싸 넣는다. */
async function rerender(node: ReturnType<typeof createElement>) {
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, node));
  });
  await flush();
}

/** 열 설정 팝업은 포털(document.body)에 그려진다 — 팝업 안은 document 에서 찾는다. 팝업 밖(표 카드·계약 알림)도 한 번에 하나만 붙으므로 같이 쓴다. */
const q = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const popup = () => document.querySelector("[data-testid='rule-section-columns']");

/** 팝업이 그려지고(Portal 은 첫 렌더에 비어 있다) 그 안 열 설정 그리드가 조용해질 때까지 기다린다. */
async function waitPopup() {
  for (let i = 0; i < 20 && !popup(); i++) await flush();
  expect(popup()).not.toBeNull();
  await settleGrid(popup()!);
}

/** 닫은 뒤 퇴장 전환(약 200ms)이 끝나 팝업이 문서에서 빠질 때까지 기다린다. */
async function waitPopupGone() {
  for (let i = 0; i < 50 && popup(); i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  }
  expect(popup()).toBeNull();
}

/** 그리드 칸 편집 대신 같은 row_version 의 저장 초안을 넣어 두고 연다(섹션이 마운트할 때 되살린다). 칸 편집 → 초안 변경은 cellPatch 테스트가 덮는다. */
function seedDraft(v: RuleEditView, change: (rows: ColumnDraftRow[]) => ColumnDraftRow[]) {
  const sel = v.versions.find((x) => x.ver === v.selectedVer)!;
  globalThis.sessionStorage.setItem(columnDraftStorageKey(v.rule.maruRuleId, sel.ver), JSON.stringify({ rowVersion: sel.rowVersion, rows: change(draftFromView(v)) }));
}
function draftKeyOf(v: RuleEditView) {
  const sel = v.versions.find((x) => x.ver === v.selectedVer)!;
  return columnDraftStorageKey(v.rule.maruRuleId, sel.ver);
}
const relabel = (rows: ColumnDraftRow[]) => rows.map((r) => (r.key === "v1" ? { ...r, label: "바뀐 이름" } : r));
const gridRows = () => [...document.querySelectorAll("[data-testid='col-table'] .ag-center-cols-container .ag-row")];
const colRow = (id: string) => q(`[data-testid='col-table'] .ag-center-cols-container .ag-row[row-id='${id}']`);

/** 섹션 단독 렌더용 공유 상태 — 팝업 열림·닫기 요청을 엿본다. */
function sharedOf(over: Partial<ColumnDraftShared> = {}): ColumnDraftShared {
  return {
    colDirty: false,
    tableDirty: false,
    setColDirty: () => {},
    highlightVarId: null,
    setHighlightVarId: () => {},
    columnsOpen: true,
    setColumnsOpen: () => {},
    ...over,
  };
}
const withShared = (shared: ColumnDraftShared, v: RuleEditView = view()) =>
  createElement(ColumnDraftSharedContext.Provider, { value: shared }, createElement(ColumnSettingsSection, props(v)));

function unmountAll() {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  // 포털이 남아 다음 시험의 document 질의를 채우지 않게 비운다.
  document.body.innerHTML = "";
}
function cleanup() {
  unmountAll();
  globalThis.fetch = originalFetch;
}

describe("열 설정 팝업 렌더", () => {
  beforeEach(() => {
    installDomStorage();
    bodies = [];
    writes = 0;
    notices.length = 0;
    globalThis.sessionStorage?.clear();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      bodies.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
      if (url.includes("/oasis/ruleEdit/search")) {
        const yn = { domainId: 50, stdName: "USE_YN", domainName: "사용 여부", dataType: "STRING", length: 1 };
        const del = { domainId: 51, stdName: "DEL_YN", domainName: "삭제 여부", dataType: "STRING", length: 1 };
        const kw = String((bodies.at(-1)?.body as { params?: { keyword?: string } }).params?.keyword ?? "");
        return jsonResponse({ meta: { success: true }, data: { result: { rows: kw === "여부" ? [yn, del] : [yn] } } });
      }
      if (url.includes("/oasis/ruleEdit/save")) return jsonResponse({ meta: { success: true }, data: { result: { part: "COLUMNS", rowVersion: 4, rowIdMap: { "-1": 6 }, issues: [] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
  });

  afterEach(cleanup);

  it("열마다 한 줄, 처음에는 변경이 없어 적용·버리기가 꺼져 있다", async () => {
    await mount(createElement(ColumnSettingsSection, props(view())));
    await waitPopup();
    expect(popup()!.closest("[role='dialog']")).not.toBeNull(); // 팝업 안에 그린다
    expect(gridRows().map((r) => r.getAttribute("row-id"))).toEqual(["v1", "v2", "v3", "v4", "v5"]);
    expect(q("[data-testid='col-name-v1']").textContent).toBe("COIL_THK");
    expect(q<HTMLButtonElement>("[data-testid='col-apply']").disabled).toBe(true);
    expect(q<HTMLButtonElement>("[data-testid='col-discard']").disabled).toBe(true);
    expect(q("[data-testid='col-dirty']")).toBeNull();
  });

  it("도메인 찾기는 팝업으로 열리고, 고르면 그 줄의 값 타입·도메인 칸(이름)이 바로 바뀌고(그리드 칸 갱신) 팝업이 닫히며, 해제하면 되돌아간다", async () => {
    await mount(createElement(ColumnSettingsSection, props(view())));
    await waitPopup();
    await act(async () => q<HTMLButtonElement>("[data-testid='col-domain-open-v1']").click());
    await flush();
    const box = q("[data-testid='col-domain-v1']");
    expect(box).not.toBeNull();
    expect(box!.closest("[role='dialog']")).not.toBeNull();
    expect(box!.closest("[data-testid='rule-section-columns']")).toBeNull(); // 열 설정 창과 다른 창이다
    await act(async () => q<HTMLButtonElement>("[data-testid='col-domain-v1-search']").click());
    await flush();
    await act(async () => q<HTMLButtonElement>("[data-testid='col-domain-v1-pick-USE_YN']").click());
    await flush();
    expect(q("[data-testid='col-type-v1']").textContent).toBe("도메인 STRING");
    expect(q("[data-testid='col-domain-name-v1']").textContent).toBe("사용 여부");
    expect(q("[data-testid='col-table']").textContent).not.toContain("#50"); // 도메인 번호는 내부 키라 보이지 않는다
    await waitGone("[data-testid='col-domain-v1']");
    await act(async () => q<HTMLButtonElement>("[data-testid='col-table'] button[aria-label='도메인 해제']").click());
    await flush();
    expect(q("[data-testid='col-type-v1']").textContent).toBe("사전 NUMBER");
    expect(q("[data-testid='col-domain-name-v1']").textContent).toBe("");
  });

  /** 닫힌 창은 퇴장 전환 동안 남는다 — 빠질 때까지 기다린다. */
  async function waitGone(sel: string) {
    for (let i = 0; i < 50 && q(sel); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
    }
    expect(q(sel)).toBeNull();
  }

  /** 그리드 칸을 눌러 편집기를 열고 글자를 넣은 뒤 Enter 로 확정한다(singleClickEdit). */
  async function editGridCell(rowKey: string, colId: string, text: string) {
    const cell = q<HTMLElement>(`[data-testid='col-table'] .ag-row[row-id='${rowKey}'] [col-id='${colId}']`);
    await act(async () => {
      cell.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      cell.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    const input = cell.querySelector("input") as HTMLInputElement;
    expect(input).not.toBeNull();
    await typeInto(input, text);
    await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await flush();
    await flush();
  }

  it("도메인 칸에 도메인명·표준명을 직접 넣으면 하나로 정해질 때 바로 적용하고, 여럿이면 그 글자로 찾기 팝업을 연다", async () => {
    await mount(createElement(ColumnSettingsSection, props(view())));
    await waitPopup();
    await editGridCell("v1", "domain", "사용 여부");
    expect(q("[data-testid='col-domain-name-v1']").textContent).toBe("사용 여부");
    expect(q("[data-testid='col-type-v1']").textContent).toBe("도메인 STRING");
    expect(q("[data-testid='col-domain-v1']")).toBeNull();

    await editGridCell("v2", "domain", "use_yn"); // 표준명(대소문자 무시)
    expect(q("[data-testid='col-domain-name-v2']").textContent).toBe("사용 여부");

    await editGridCell("v3", "domain", "여부"); // 두 건 — 고르지 못한다
    expect(q("[data-testid='col-domain-name-v3']").textContent).toBe("");
    const box = q("[data-testid='col-domain-v3']");
    expect(box!.closest("[role='dialog']")).not.toBeNull();
    expect(q<HTMLInputElement>("[data-testid='col-domain-v3-keyword']").value).toBe("여부");
    expect(q("[data-testid='col-domain-v3-pick-DEL_YN']")).not.toBeNull();
    await act(async () => q<HTMLButtonElement>("[data-testid='col-domain-v3-pick-DEL_YN']").click());
    await flush();
    expect(q("[data-testid='col-domain-name-v3']").textContent).toBe("삭제 여부");
    await waitGone("[data-testid='col-domain-v3']");

    await editGridCell("v1", "domain", ""); // 비우면 해제
    expect(q("[data-testid='col-domain-name-v1']").textContent).toBe("");
    expect(q("[data-testid='col-type-v1']").textContent).toBe("사전 NUMBER");
  });

  it("읽기 전용(편집 불가)이면 편집 버튼 없이 표만 보인다", async () => {
    await mount(createElement(ColumnSettingsSection, props(draftView("other_user"))));
    await waitPopup();
    expect(q("[data-testid='col-readonly']")).not.toBeNull();
    expect(gridRows().length).toBeGreaterThan(0);
    expect(q("[data-testid='col-apply']")).toBeNull();
    expect(q("[data-testid='col-discard']")).toBeNull();
    expect(q("[data-testid='col-add-result']")).toBeNull();
    expect(q("[data-testid='col-table'] .ag-row-drag")).toBeNull(); // 읽기 전용이면 끌기 손잡이가 없다
    expect(q<HTMLButtonElement>("[data-testid='col-del-v1']").disabled).toBe(true);
  });

  it("값 타입 없는 프로그램 변수를 넣으면 줄 검사가 거부를 보이고, 적용을 눌러도 요청을 보내지 않으며 팝업도 닫지 않는다(원자)", async () => {
    const setColumnsOpen = vi.fn();
    seedDraft(view(), (rows) => rows.map((r) => (r.key === "v2" ? { ...r, varName: "MY_PROG_VAR" } : r)));
    await mount(withShared(sharedOf({ setColumnsOpen })));
    await waitPopup();
    expect(q("[data-testid='col-check-v2']").textContent).toContain("프로그램 변수는 값 타입을 선언해야 합니다");
    expect(q("[data-testid='col-reject-count']").textContent).toContain("거부 1건");
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='col-apply']").click();
    });
    await flush();
    expect(bodies.filter((b) => b.url.includes("/oasis/ruleEdit/save"))).toHaveLength(0);
    expect(q("[data-testid='col-apply-rejects']").textContent).toContain("아무 것도 반영되지 않음");
    expect(setColumnsOpen).not.toHaveBeenCalled();
  });

  it("결과 열을 추가해 적용하면 part COLUMNS 요청이 grids.rows.rows 로 가고 적중 정책은 싣지 않으며, 적용하면 팝업을 닫는다", async () => {
    // 결과 열 추가 버튼이 새 줄을 만든다.
    await mount(createElement(ColumnSettingsSection, props(view())));
    await waitPopup();
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='col-add-result']").click();
    });
    await flush();
    expect(gridRows().map((r) => r.getAttribute("row-id"))).toContain("n1");
    unmountAll();
    // 새 결과 열은 값 타입이 필요하다 — 이름·기본 타입을 넣은 초안으로 다시 연다. 적용에 성공하면 팝업을 닫는다(setColumnsOpen(false)).
    const setColumnsOpen = vi.fn();
    seedDraft(view(), (rows) => [...rows, { ...newColumn("RESULT", "n1"), varName: "NEW_RES", dataType: "STRING" }]);
    await mount(withShared(sharedOf({ setColumnsOpen })));
    await waitPopup();
    expect(q("[data-testid='col-type-n1']").textContent).toBe("STRING");
    expect(q("[data-testid='col-notices']").textContent).toContain("새 열 NEW_RES");
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='col-apply']").click();
    });
    await flush();
    const save = bodies.find((b) => b.url.includes("/oasis/ruleEdit/save"))!;
    const params = save.body.params as Record<string, unknown>;
    expect(params).toEqual({ part: "COLUMNS", maruRuleId: "QLTY_GRD_JDG", ver: "2.000", rowVersion: 3 });
    const rows = (save.body.grids as { rows: { rows: Array<Record<string, unknown>> } }).rows.rows;
    expect(rows).toHaveLength(6);
    expect(rows[5]).toMatchObject({ varId: -1, varKind: "RESULT", varName: "NEW_RES", dataType: "STRING" });
    expect(writes).toBe(1);
    expect(JSON.stringify(notices)).toContain("새 열 NEW_RES");
    expect(setColumnsOpen).toHaveBeenLastCalledWith(false);
  });

  it("초안 버리기는 변경을 되돌린다", async () => {
    seedDraft(view(), relabel);
    await mount(createElement(ColumnSettingsSection, props(view())));
    await waitPopup();
    expect(q("[data-testid='col-dirty']")).not.toBeNull();
    expect(q("[data-testid='col-label-v1']").textContent).toBe("바뀐 이름");
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='col-discard']").click();
    });
    await flush();
    expect(q("[data-testid='col-dirty']")).toBeNull();
    expect(q("[data-testid='col-label-v1']").textContent).toBe("두께");
  });

  // 2026-11-26 바뀜: 강조할 varId 가 정해져도 닫힌 팝업은 그리지 않고, 열 때 그 줄을 강조한다. 머리 클릭이 팝업을 열지 않는지는 아래 표 카드 시험이 본다.
  it("강조할 varId 가 있으면 팝업을 열 때 그 줄이 하이라이트된다", async () => {
    await mount(withShared(sharedOf({ highlightVarId: 3, columnsOpen: false })));
    for (let i = 0; i < 3; i++) await flush();
    expect(popup()).toBeNull();
    await rerender(withShared(sharedOf({ highlightVarId: 3, columnsOpen: true })));
    await waitPopup();
    expect(colRow("v3").classList.contains("ag-row-highlighted")).toBe(true);
    expect(colRow("v1").classList.contains("ag-row-highlighted")).toBe(false);
  });

  // 2026-11-26 바뀜: "접으면 본문만 숨기고 배지는 제목 줄에 남는다" 대신, 팝업을 닫아도 초안·dirty 알림이 남는지 본다(불변 13).
  it("팝업을 닫아도 초안과 초안 dirty 알림은 남고, 다시 열면 고친 값이 그대로다(불변 13)", async () => {
    const setColDirty = vi.fn();
    const shared = sharedOf({ setColDirty });
    seedDraft(view(), relabel);
    await mount(withShared(shared));
    await waitPopup();
    expect(setColDirty).toHaveBeenLastCalledWith(true);
    expect(q("[data-testid='col-dirty']")).not.toBeNull();
    await rerender(withShared({ ...shared, columnsOpen: false }));
    await waitPopupGone();
    expect(setColDirty).toHaveBeenLastCalledWith(true);
    expect(globalThis.sessionStorage.getItem(draftKeyOf(view()))).not.toBeNull();
    await rerender(withShared({ ...shared, columnsOpen: true }));
    await waitPopup();
    expect(q("[data-testid='col-dirty']")).not.toBeNull();
    expect(q("[data-testid='col-label-v1']").textContent).toBe("바뀐 이름");
  });

  it("[닫기] 는 공유 상태에 닫기를 요청한다", async () => {
    const setColumnsOpen = vi.fn();
    await mount(withShared(sharedOf({ setColumnsOpen })));
    await waitPopup();
    const dialog = popup()!.closest("[role='dialog']")!;
    await act(async () => {
      findButton(dialog, "닫기").click();
    });
    expect(setColumnsOpen).toHaveBeenLastCalledWith(false);
  });
});

describe("표 카드 + 열 설정 팝업(불변 13)", () => {
  beforeEach(() => {
    installDomStorage();
    globalThis.sessionStorage?.clear();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
  });
  afterEach(cleanup);

  const openButton = () => q<HTMLButtonElement>("[data-testid='dt-open-columns']");

  it("섹션 목록에 열 설정이 들어 있다", () => {
    expect(TABLE_SECTIONS.map((s) => s.id)).toContain("columns");
  });

  // 2026-11-26 바뀜: "처음에는 접혀 있다" 대신 — 열 설정은 처음에 닫혀 있고 표 머리 [열 설정] 으로 연다.
  it("열 설정 팝업은 처음에 닫혀 있고 [열 설정] 으로 연다", async () => {
    await mount(createElement(DecisionTableCard, { ...props(view()), extraSections: TABLE_SECTIONS }));
    for (let i = 0; i < 3; i++) await flush();
    expect(popup()).toBeNull();
    expect(visibleText(openButton())).toBe("열 설정");
    await act(async () => openButton().click());
    await waitPopup();
    expect(popup()!.closest("[role='dialog']")).not.toBeNull();
  });

  // 2026-11-26 바뀜: 예전에는 열 머리를 누르면 접힌 열 설정을 펼쳤다. 지금은 팝업을 열지 않고(표를 가리지 않게) 그 줄을 기억했다가 열 때 강조한다.
  it("표 열 머리를 누르면 팝업을 열지 않고, [열 설정] 으로 열면 그 열 줄이 하이라이트된다", async () => {
    await mount(createElement(DecisionTableCard, { ...props(view()), extraSections: TABLE_SECTIONS }));
    for (let i = 0; i < 3; i++) await flush();
    const head = q<HTMLElement>("[data-testid='dt-grid'] [data-testid='dt-var-header-3']");
    expect(head).not.toBeNull();
    await act(async () => head.click());
    for (let i = 0; i < 3; i++) await flush();
    expect(popup()).toBeNull();
    await act(async () => openButton().click());
    await waitPopup();
    expect(colRow("v3").classList.contains("ag-row-highlighted")).toBe(true);
    expect(colRow("v1").classList.contains("ag-row-highlighted")).toBe(false);
  });

  it("열 설정 초안이 dirty 이면 버튼이 알리고 표 저장이 꺼지며, 팝업을 닫아도 그대로이고, 초안을 버리면 다시 켜진다", async () => {
    seedDraft(view(), relabel);
    await mount(createElement(DecisionTableCard, { ...props(view()), extraSections: TABLE_SECTIONS }));
    for (let i = 0; i < 3; i++) await flush();
    // 초안을 되살려도 팝업을 저절로 열지 않는다 — 버튼 글자로 알린다.
    expect(popup()).toBeNull();
    expect(visibleText(openButton())).toBe("열 설정 · 초안 있음");
    await act(async () => {
      findButton(container, "행 추가").click();
    });
    expect(findButton(container, "표 저장").disabled).toBe(true);
    expect(visibleText(q("[data-testid='dt-col-block']"))).toContain("열 설정 초안이 있어");

    // 열었다 닫아도 초안·표 저장 막기는 남는다.
    await act(async () => openButton().click());
    await waitPopup();
    await act(async () => findButton(popup()!.closest("[role='dialog']")!, "닫기").click());
    await waitPopupGone();
    expect(visibleText(openButton())).toBe("열 설정 · 초안 있음");
    expect(findButton(container, "표 저장").disabled).toBe(true);

    await act(async () => openButton().click());
    await waitPopup();
    expect(q("[data-testid='col-label-v1']").textContent).toBe("바뀐 이름");
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='col-discard']").click();
    });
    await flush();
    expect(findButton(container, "표 저장").disabled).toBe(false);
    expect(q("[data-testid='dt-col-block']")).toBeNull();
    expect(visibleText(openButton())).toBe("열 설정");
  });

  it("적중 정책을 바꿔 열 설정과 어긋나면 [열 설정 보기] 가 열 설정 팝업을 열고 그 열 줄을 강조한다(D-133)", async () => {
    const base = view({ varMeta: [{ varId: 4, collectAgg: "SUM" }] });
    const v = { ...base, versions: base.versions.map((x) => (x.ver === "2.000" ? { ...x, hitPolicy: "COLLECT" as const } : x)) };
    await mount(createElement(DecisionTableCard, { ...props(v), extraSections: TABLE_SECTIONS }));
    for (let i = 0; i < 3; i++) await flush();
    expect(popup()).toBeNull();
    await selectValue(q<HTMLSelectElement>("[data-testid='dt-hit-policy']"), "FIRST");
    expect(q("[data-testid='dt-hit-policy-conflicts']").textContent).toContain("AGG_COLLECT");
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='dt-hit-policy-show-columns']").click();
    });
    await waitPopup();
    expect(colRow("v4").classList.contains("ag-row-highlighted")).toBe(true);
    // 닫았다가 다시 눌러도(같은 열) 연다.
    await act(async () => findButton(popup()!.closest("[role='dialog']")!, "닫기").click());
    await waitPopupGone();
    await act(async () => {
      q<HTMLButtonElement>("[data-testid='dt-hit-policy-show-columns']").click();
    });
    await waitPopup();
    expect(colRow("v4").classList.contains("ag-row-highlighted")).toBe(true);
  });
});

// ── 입력 계약 변경 알림(TSK-08-03 단계 6, 2026-09-29 표를 빼고 RELEASED 대비 변경만 남김) ──

function contractView(cur = PROD_WGT_CALC, base = PROD_WGT_CALC_PV2): RuleEditView {
  const c = sourceOf(cur).src;
  const b = sourceOf(base).src;
  const v = draftView("e2e_mdm_steward");
  return { ...v, rule: { ...v.rule, maruRuleId: "PROD_WGT_CALC" }, vars: c.vars, varMeta: c.meta, rows: c.rows, baseVars: b.vars, baseRows: b.rows };
}

describe("입력 계약 변경 알림", () => {
  beforeEach(() => {
    installDomStorage();
    bodies = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      const body = JSON.parse(String(init?.body ?? "{}")) as { params?: { text?: string } };
      bodies.push({ url, body: body as Record<string, unknown> });
      if (url.includes("/oasis/ruleEdit/validate")) {
        const text = body.params?.text ?? "";
        return jsonResponse({ meta: { success: true }, data: { result: { ast: ast(text), refVars: [], supported: true, problems: [] } } });
      }
      return jsonResponse({}, 404);
    }) as typeof fetch;
  });
  afterEach(cleanup);

  it("RELEASED 와 계약이 같으면 아무것도 그리지 않는다", async () => {
    await mount(createElement(ContractChangeNotice, props(contractView(PROD_WGT_CALC, PROD_WGT_CALC))));
    await flush();
    expect(container.querySelector("[data-testid='contract-notice']")).toBeNull();
  });

  it("RELEASED 가 없으면(최초 버전) 아무것도 그리지 않는다", async () => {
    const v = contractView();
    await mount(createElement(ContractChangeNotice, props({ ...v, baseVars: undefined, baseRows: undefined } as never)));
    await flush();
    expect(container.querySelector("[data-testid='contract-notice']")).toBeNull();
  });

  it("DRAFT 는 RELEASED 대비 변경을 한 줄씩 보인다: 필수 → 선택은 알림, 선택 → 필수는 경고", async () => {
    await mount(createElement(ContractChangeNotice, props(contractView(PROD_WGT_CALC_PV2, PROD_WGT_CALC))));
    expect(q("[data-testid='contract-diff-info']").textContent).toContain("필수 입력이 선택이 되었습니다: SPEC_GRAV");
    expect(container.querySelector("[data-testid='contract-diff-warning']")).toBeNull();
    act(() => root?.unmount());
    container.remove();
    await mount(createElement(ContractChangeNotice, props(contractView(PROD_WGT_CALC, PROD_WGT_CALC_PV2))));
    expect(q("[data-testid='contract-diff-warning']").textContent).toContain("선택 입력이 필수가 되었습니다: SPEC_GRAV");
  });

  it("열 조건 식은 서버 parseExpr 로 AST 를 받아 계약에 반영한다(화면 파서 없음) — 새 열 조건 변수는 필수가 늘어난 경고다", async () => {
    const v = contractView();
    const withGrp: RuleEditView = {
      ...v,
      vars: [...v.vars, { varId: 9, varKind: "RESULT", dispType: "Value", seq: 2, varName: "EXTRA", exprVar: false, dataType: "NUMBER", dateString: false, typeSource: "DECLARED" }],
      varMeta: [...(v.varMeta ?? []), { varId: 9, resGrp: "PROD_WGT", grpCond: 'TOP_RESIN_CD == "F"' }],
    };
    await mount(createElement(ContractChangeNotice, props(withGrp)));
    await flush();
    const called = bodies.filter((b) => b.url.includes("/oasis/ruleEdit/validate"));
    expect(called).toHaveLength(1);
    expect(q("[data-testid='contract-notice']").textContent).toContain("필수 입력이 늘었습니다: TOP_RESIN_CD");
  });

  it("열 조건 식이 여럿이면 앞 응답이 화면을 다시 그려도 뒤 응답을 버리지 않는다", async () => {
    const v = contractView();
    const extra = (varId: number, seq: number, varName: string) =>
      ({ varId, varKind: "RESULT", dispType: "Value", seq, varName, exprVar: false, dataType: "NUMBER", dateString: false, typeSource: "DECLARED" }) as const;
    const withGrp: RuleEditView = {
      ...v,
      vars: [...v.vars, extra(9, 2, "EXTRA1"), extra(10, 3, "EXTRA2")],
      varMeta: [
        ...(v.varMeta ?? []),
        { varId: 9, resGrp: "PROD_WGT", grpCond: 'TOP_RESIN_CD == "F"' },
        { varId: 10, resGrp: "PROD_WGT", grpCond: 'COAT_SIDE == "1"' },
      ],
    };
    // 응답을 하나씩 풀어 준다 — 첫 응답으로 화면이 다시 그려진 뒤에 둘째 응답이 온다(실제 네트워크 순서).
    const gates: Array<() => void> = [];
    const answer = globalThis.fetch;
    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/oasis/ruleEdit/validate") ? new Promise<Response>((res) => gates.push(() => void answer(input, init).then(res))) : answer(input, init),
    ) as typeof fetch;
    await mount(createElement(ContractChangeNotice, props(withGrp)));
    for (let i = 0; i < 2; i++) {
      await flush();
      await act(async () => gates.shift()?.());
      await flush();
    }
    expect(bodies.filter((b) => b.url.includes("/oasis/ruleEdit/validate"))).toHaveLength(2);
    expect(q("[data-testid='contract-notice']").textContent).toContain("필수 입력이 늘었습니다: TOP_RESIN_CD");
    expect(q("[data-testid='contract-notice']").textContent).toContain("필수 입력이 늘었습니다: COAT_SIDE");
    expect(container.querySelector("[data-testid='contract-pending']")).toBeNull();
  });

  it("validate 권한이 없으면 서버를 부르지 않고 파싱 대기 안내를 낸다", async () => {
    const v = contractView();
    const withGrp: RuleEditView = {
      ...v,
      varMeta: (v.varMeta ?? []).map((m) => (m.varId === 2 ? { ...m, resGrp: "PROD_WGT", grpCond: 'TOP_RESIN_CD == "F"' } : m)),
    };
    await mount(createElement(ContractChangeNotice, props(withGrp, (a) => a !== "validate")));
    await flush();
    expect(bodies.filter((b) => b.url.includes("/oasis/ruleEdit/validate"))).toHaveLength(0);
    expect(q("[data-testid='contract-pending']").textContent).toContain('TOP_RESIN_CD == "F"');
  });

  it("섹션 목록 순서는 열 설정 → 입력 계약 변경 알림이다", () => {
    expect(TABLE_SECTIONS.map((x) => x.id)).toEqual(["columns", "contract"]);
  });
});
