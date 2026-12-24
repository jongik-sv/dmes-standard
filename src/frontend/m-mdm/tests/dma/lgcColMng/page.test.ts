/** @vitest-environment happy-dom */

// lgcColMng 화면 — 첫 조회(autoSearch)로 목록·머리 건수가 채워지고, 행을 누르면 관련 테이블·상세를 부르고,
// 머리 단추는 탭 ① 것만, 탭 ③ 이름은 「등록 대상」. 그리드는 그리지 않고 props 만 잡는다. 탭 ②·③ 본문은 다른 작업이라 대역으로 둔다.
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

vi.mock("../../../pages/dma/lgcColMng/CandTab", () => ({
  CandTab: ({ focusWord }: { focusWord: string | null }) => createElement("div", { "data-testid": "cand-stub" }, focusWord ?? ""),
}));
vi.mock("../../../pages/dma/lgcColMng/MapTab", () => ({
  MapTab: () => createElement("div", { "data-testid": "map-stub" }),
}));

import LgcColMngPage from "../../../pages/dma/lgcColMng/page";

import { RBAC_STORE_KEY, answerConfirm, confirmBox, findButton, flush, installDomStorage, jsonResponse, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const calls: Array<{ action: string; params: Record<string, unknown> }> = [];

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

const ROW = {
  columnName: "COIL_ID",
  groupStat: "TERM_WAIT",
  mixed: true,
  tableCnt: 3,
  descCnt: 2,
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

const LOAD = { loadId: 3, loadKind: "COLUMN", fileName: "cols.xlsx", loadStat: "DONE", rowCnt: 2, newCnt: 2, chgCnt: 0, delCnt: 0, skipCnt: 1, dupCnt: 0, missCnt: 0, loadedAt: "2026-12-21T15:02:11" };

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(LgcColMngPage)));
  });
  for (let i = 0; i < 4; i += 1) await flush();
}

describe("LgcColMngPage", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        calls.push({ action: m[1], params: body.params ?? {} });
        if (m[1] === "search")
          return jsonResponse(
            ok({
              rows: [ROW],
              totalCount: 1,
              page: 1,
              pageSize: 200,
              stateCounts: { ALL: 7, NEW: 5, TERM_WAIT: 1, MIXED: 1 },
              rowStateCounts: { ALL: 20954, NEW: 20000, TERM_WAIT: 954 },
              tblGroups: [{ tblGrp: "M47", tableCnt: 10, rowCnt: 99 }],
              lastLoads: { COLUMN: LOAD, TYPE: null },
            }),
          );
        if (m[1] === "split") {
          const p = body.params ?? {};
          if (p.columnNames)
            return jsonResponse(
              ok({ checked: true, checkedRows: 4, processed: 3, termWaitRows: 1, splitRows: 2, newCands: 1, skippedRows: 1, skipped: { HOLD: 1 }, notCleaned: 0, orphansRemoved: 0, remaining: 0, done: true }),
            );
          if (p.dryRun) return jsonResponse(ok({ targetRows: 20954 }));
          return jsonResponse(ok({ processed: 7, remaining: 0, done: true, termWaitRows: 1, splitRows: 6, newCands: 0, notCleaned: 0 }));
        }
        if (m[1] === "upload") return jsonResponse(ok({ ...LOAD, done: true, chunk: { read: 2, newCnt: 2, chgCnt: 0, skipCnt: 1, dupCnt: 0 } }));
        if (m[1] === "tables")
          return jsonResponse(
            ok({
              columnName: "COIL_ID",
              counts: { ALL: 1, DESC_DIFF: 1, TYPE_DIFF: 0, EXCL_CAND: 0 },
              rows: [{ lgcColId: 11, srcSys: "MES", owner: "MESAPUSER", tableName: "TB_A", procStat: "TERM_WAIT", descDiff: true, typeText: "VARCHAR2(20)", pkSeq: 3 }],
            }),
          );
        if (m[1] === "view")
          return jsonResponse(
            ok({
              columnName: "COIL_ID",
              found: true,
              tableCnt: 3,
              descCnt: 1,
              groupStat: "TERM_WAIT",
              mixed: false,
              rep: {
                cleanCmt: "코일 약품",
                comments: "코일약품",
                cleanEdited: false,
                rowCnt: 3,
                lgcColIds: [11],
                tables: ["MESAPUSER.TB_A"],
                procStat: "TERM_WAIT",
                propPhys: "COIL_***",
                placeholder: true,
                split: {
                  mode: "FORWARD",
                  tokens: [
                    { seq: 1, surface: "코일", status: "MATCHED", abbr: "COIL", numeric: false },
                    { seq: 2, surface: "약품", status: "UNKNOWN", abbr: null, numeric: false },
                  ],
                },
              },
              descs: [],
              refs: [{ refId: 1, srcName: "유니업", word: "약품", engName: "Chemical", abbr: "CHM", category: "MES" }],
              nextAction: "용어 대상 약품 등록 뒤 다시 분해하세요.",
            }),
          );
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints"))
        return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  it("첫 조회 — 1쪽 200행, 목록·머리 회차·상태 건수", async () => {
    await render();
    const search = calls.find((c) => c.action === "search");
    expect(search?.params).toEqual({ page: 1, pageSize: 200 });
    expect(mocks.grids.legacyList.data).toEqual([ROW]);
    // 최근 적재·상태별 건수는 [적재·상태] 를 눌러야 보인다
    expect(container.querySelector('[data-testid="lgc-head-panel"]')).toBeNull();
    await act(async () => container.querySelector<HTMLElement>('[data-testid="lgc-head-trigger"]')!.click());
    const head = document.body.querySelector('[data-testid="lgc-head-body"]')!;
    expect(visibleText(head)).toContain("최근 적재: 컬럼 목록 회차 3 · cols.xlsx · 2행 · 2026-12-21 15:02");
    expect(visibleText(container.querySelector('[data-testid="lgc-head-result"]')!)).toBe("조회 결과 20,954행 · 컬럼명 7종");
    expect(visibleText(head)).toContain("미처리 5");
    expect(visibleText(head)).toContain("용어 대기 1");
  });

  it("조회조건 — 모두 고르기 칸(라디오 없음), 등록 대상·맵핑 조건을 params 로 보낸다", async () => {
    await render();
    expect(container.querySelectorAll('.search-field input[type="radio"]')).toHaveLength(0);
    const fieldSelect = (label: string) => {
      const field = Array.from(container.querySelectorAll(".search-field")).find(
        (f) => visibleText(f.querySelector(".search-field__label")!) === label,
      );
      return field?.querySelector("select") ?? null;
    };
    const src = fieldSelect("원천 시스템");
    const split = fieldSelect("분해 결과");
    expect(Array.from(src!.options).map((o) => o.text)).toEqual(["전체", "MES", "APS", "DMES"]);
    expect(Array.from(split!.options).map((o) => o.text)).toEqual(["전체", "확정 용어만", "검토 전 용어 포함", "모르는 낱말 남음", "설명 없음"]);
    expect(split!.closest(".search-field")!.classList.contains("span-2")).toBe(false);
    const tgt = fieldSelect("등록 대상")!;
    const map = fieldSelect("맵핑")!;
    expect(Array.from(tgt.options).map((o) => o.text)).toEqual(["전체", "대상", "대상 아님"]);
    expect(Array.from(map.options).map((o) => o.text)).toEqual(["전체", "맵핑 안 됨", "가안", "확정", "여러 개"]);
    await act(async () => {
      tgt.value = "Y";
      tgt.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      map.value = "DRAFT";
      map.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => findButton(container, "조회").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "search").at(-1)?.params).toEqual({ page: 1, pageSize: 200, regTarget: "Y", mapStat: "DRAFT" });
  });

  it("조회조건은 접힌 채 열린다 — 접힌 채로도 첫 조회를 하고, 펼쳐서 바꾼 조건은 접으면 요약에 보인다", async () => {
    await render();
    expect(calls.filter((c) => c.action === "search")).toHaveLength(1);
    const toggle = () => container.querySelector<HTMLElement>('[data-testid="search-fold-toggle"]')!;
    const summary = () => container.querySelector('[data-testid="search-fold-summary"]');
    const fold = () => document.getElementById(toggle().getAttribute("aria-controls")!)!;
    expect(fold().querySelector(".search-area")).not.toBeNull();
    expect(fold().hasAttribute("inert")).toBe(true);
    expect(summary()!.textContent).toBe("조건 없음");

    await act(async () => toggle().click());
    expect(fold().hasAttribute("inert")).toBe(false);
    expect(summary()).toBeNull();
    const map = Array.from(fold().querySelectorAll<HTMLSelectElement>("select")).at(-1)!;
    await act(async () => {
      map.value = "DRAFT";
      map.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => toggle().click());
    expect(summary()!.textContent).toBe("맵핑: 가안");
    // 접었다 펴는 것만으로는 다시 조회하지 않는다.
    expect(calls.filter((c) => c.action === "search")).toHaveLength(1);
  });

  it("컬럼 목록 — 상태는 전체 이름 배지 하나 + 섞임 표시, 가안 배지는 물리명 앞", async () => {
    await render();
    type Col = { key: string; render?: (v: unknown, row: Record<string, unknown>) => unknown; tooltip?: unknown };
    const cols = mocks.grids.legacyList.columns as Col[];
    const draw = (key: string, row: Record<string, unknown>) => {
      const col = cols.find((c) => c.key === key)!;
      const host = document.createElement("div");
      const r = createRoot(host);
      act(() => {
        r.render(col.render!(row[key], row) as ReturnType<typeof createElement>);
      });
      const badges = Array.from(host.querySelectorAll(".cm-grid-badge")).map((b) => visibleText(b));
      const text = visibleText(host);
      act(() => r.unmount());
      return { badges, text };
    };
    expect(draw("groupStat", ROW).badges).toEqual(["용어 대기", "섞임"]);
    expect(draw("groupStat", { ...ROW, mixed: false }).badges).toEqual(["용어 대기"]);
    const phys = draw("propPhys", { ...ROW, propPhys: "COIL_***", physCnt: 14, placeholder: true });
    expect(phys.badges).toEqual(["가안"]);
    expect(phys.text.startsWith("가안")).toBe(true);
    expect(phys.text).toContain("여러 개(14)");
    const physCol = cols.find((c) => c.key === "propPhys")!;
    expect((physCol.tooltip as (v: unknown, r: Record<string, unknown>) => string)("COIL_***", { physCnt: 1, placeholder: true })).toBe("COIL_*** (가안)");
  });

  it("행을 누르면 관련 테이블·상세·낱말 유사도를 부르고 칩을 보인다", async () => {
    await render();
    await act(async () => {
      (mocks.grids.legacyList.onRowClick as (r: Record<string, unknown>) => void)(ROW);
    });
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.find((c) => c.action === "tables")?.params).toEqual({ columnName: "COIL_ID", filter: "ALL" });
    expect(visibleText(container)).toContain("설명 다름 1");
    expect(calls.find((c) => c.action === "view")?.params).toEqual({ columnName: "COIL_ID" });
    expect(mocks.grids.legacyTables.data).toHaveLength(1);
    expect((mocks.grids.legacyTables.data as Record<string, unknown>[])[0].checks).toBe("설명 다름");
    expect(calls.find((c) => c.action === "tokenSim")?.params).toEqual({ columnName: "COIL_ID" });
    expect(container.querySelector('[data-testid="lgc-detail-next"]')).toBeNull();
    const chips = visibleText(container.querySelector('[data-testid="lgc-detail-chips"]')!);
    expect(chips).toContain("코일 COIL");
    expect(chips).toContain("약품 ***");
    // 참고사항은 기본 접힘 — 제목에 출처와 건수
    const refs = container.querySelector<HTMLDetailsElement>('[data-testid="lgc-detail-refs"] details')!;
    expect(refs.open).toBe(false);
    expect(refs.querySelector("summary")!.textContent).toBe("참고사항 — 유니업 (1)");
    expect(refs.textContent).toContain("약품 · Chemical · 약어 CHM(참고) · MES");
  });

  it("머리 단추는 조회·올리기·다듬기·분해, 보류·제외·되돌리기는 탭 줄에서 관련 테이블 체크 뒤 켜진다", async () => {
    await render();
    const order = ["조회", "엑셀 올리기", "타입 파일 올리기", "설명 다듬기", "경계 제안(LLM)", "용어 대조 실행", "숫자 {N} 대체"];
    const tabRow = () => container.querySelector('[data-testid="lgc-tab-buttons"]') as HTMLElement;
    // 머리 단추에 보류·제외·되돌리기·엑셀 내려받기는 없다(탭 줄에만).
    const header = [...container.querySelectorAll("button")].filter((b) => !tabRow().contains(b) && !b.closest('[role="tablist"]'));
    expect(header.map((b) => b.textContent?.trim())).not.toContain("되돌리기");
    const labels = [...container.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "").filter((t) => order.includes(t));
    expect(labels.slice(0, order.length)).toEqual(order);
    expect(findButton(container, "숫자 {N} 대체").disabled).toBe(true);
    // 설명 경계 제안은 BE 가 없어 늘 비활성 — 탭 ① 은 inferStart·inferStatus·inferStop 을 호출하지 않는다.
    expect(findButton(container, "경계 제안(LLM)").disabled).toBe(true);
    expect(findButton(tabRow(), "보류").disabled).toBe(true);
    await act(async () => {
      (mocks.grids.legacyList.onRowClick as (r: Record<string, unknown>) => void)(ROW);
    });
    for (let i = 0; i < 3; i += 1) await flush();
    await act(async () => {
      (mocks.grids.legacyTables.onRowSelect as (ids: unknown[]) => void)([11]);
    });
    await flush();
    expect(findButton(tabRow(), "보류").disabled).toBe(false);
    expect(findButton(tabRow(), "제외").disabled).toBe(false);
    await act(async () => {
      findButton(tabRow(), "보류").click();
    });
    await flush();
    expect(document.body.textContent).toContain("보류: 체크한 테이블 1건");
    expect(calls.some((c) => /^(boundaryStart|infer)/.test(c.action))).toBe(false);
  });

  it("용어 대조 실행 — 목록 체크가 있으면 [용어 대조 실행 n] 으로 그 컬럼명만, 건너뛴 행을 알린다", async () => {
    await render();
    expect(findButton(container, "용어 대조 실행")).toBeTruthy();
    await act(async () => {
      (mocks.grids.legacyList.onRowSelect as (ids: unknown[]) => void)(["COIL_ID"]);
    });
    await flush();
    const btn = findButton(container, "용어 대조 실행 1");
    await act(async () => btn.click());
    for (let i = 0; i < 4; i += 1) await flush();
    expect(calls.filter((c) => c.action === "split").map((c) => c.params)).toEqual([{ columnNames: ["COIL_ID"] }]);
    const text = document.body.textContent ?? "";
    expect(text).toContain("체크한 컬럼 1개(4행) 중 3행을 다시 분해했습니다. 용어 대기 1행 · 분해 끝 2행 · 새 용어 대상 1개");
    expect(text).toContain("건너뛴 행: 보류 1");
  });

  it("용어 대조 실행 — 체크가 없으면 전체 행 수로 확인 창을 띄우고, 확인하면 전체를 처음부터 다시 분해한다", async () => {
    await render();
    await act(async () => findButton(container, "용어 대조 실행").click());
    for (let i = 0; i < 3; i += 1) await flush();
    expect(calls.filter((c) => c.action === "split").map((c) => c.params)).toEqual([{ dryRun: true }]);
    expect(confirmBox("체크한 행이 없습니다. 전체 20,954행을 다시 분해할까요?")).not.toBeNull();
    await answerConfirm("체크한 행이 없습니다. 전체 20,954행을 다시 분해할까요?", true);
    for (let i = 0; i < 4; i += 1) await flush();
    expect(calls.filter((c) => c.action === "split").map((c) => c.params)).toEqual([{ dryRun: true }, { chunkSize: 500, restart: true }]);
  });

  it("관련 테이블 머리·상세(시안 1-B) — 원천 시스템별 수, 등록 판정, 용어 대상 탭으로", async () => {
    await render();
    await act(async () => {
      (mocks.grids.legacyList.onRowClick as (r: Record<string, unknown>) => void)(ROW);
    });
    for (let i = 0; i < 3; i += 1) await flush();
    expect(visibleText(container)).toContain("관련 테이블 — COIL_ID 을 쓰는 테이블");
    expect(visibleText(container.querySelector('[data-testid="lgc-tbl-src"]')!)).toBe("(MES 1 · APS 0)");
    expect((mocks.grids.legacyTables.columns as { key: string }[]).some((c) => c.key === "pkSeq")).toBe(false);
    const detail = container.querySelector('[data-testid="lgc-detail"]')!;
    expect(visibleText(detail)).toContain("선택한 컬럼 · COIL_ID");
    expect(visibleText(container.querySelector('[data-testid="lgc-detail-gate"]')!)).toBe("컬럼 등록 불가 — 미등록 낱말 1개");
    // tokenSim 이 실패해도(대역 404) 카드는 그대로 보인다.
    expect(visibleText(detail)).toContain("낱말별 유사도를 불러오지 못했습니다");
    await act(async () => {
      findButton(container.querySelector('[data-testid="lgc-detail-judge"]') as HTMLElement, "용어 대상 탭에서 보기").click();
    });
    await flush();
    const selectedTab = [...container.querySelectorAll('[role="tab"][aria-selected="true"]')].map((t) => t.textContent?.trim());
    expect(selectedTab).toContain("용어 대상·내용 유추");
    expect(visibleText(container.querySelector('[data-testid="cand-stub"]')!)).toBe("약품");
  });

  it("엑셀 올리기 — 머리 줄·행을 그대로 보내고 회차 누계로 알린다", async () => {
    await render();
    const input = container.querySelector('[data-testid="lgc-upload-file"]') as HTMLInputElement;
    const file = new File(["OWNER,TABLE_NAME,COLUMN_NAME,COMMENTS\nMESAPUSER,TB_A,COIL_ID,코일ID\nMESAPUSER,,X,빈 키\n"], "cols.csv");
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    // 파일 읽기(xlsx 동적 import)는 몇 틱 뒤에 끝난다.
    await vi.waitFor(async () => {
      await flush();
      expect(document.body.textContent).toContain("2행을 읽었습니다.");
    }, { timeout: 5000 });
    const up = calls.filter((c) => c.action === "upload");
    expect(up).toHaveLength(1);
    expect(up[0].params).toEqual({
      fileName: "cols.csv",
      headers: ["OWNER", "TABLE_NAME", "COLUMN_NAME", "COMMENTS"],
      rows: [
        { OWNER: "MESAPUSER", TABLE_NAME: "TB_A", COLUMN_NAME: "COIL_ID", COMMENTS: "코일ID" },
        { OWNER: "MESAPUSER", TABLE_NAME: "", COLUMN_NAME: "X", COMMENTS: "빈 키" },
      ],
      last: true,
    });
    expect(document.body.textContent).toContain("2행을 읽었습니다. 새로 2 · 바뀜 0 · 원본에 없음 0");
    expect(document.body.textContent).toContain("빈 값이 있는 행 1개는 건너뛰었습니다.");
  });

  it("엑셀 올리기 창 — 적은 원천 시스템 이름을 대문자로 싣고, 모양이 틀리면 파일을 고를 수 없다", async () => {
    await render();
    const byText = (t: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === t) as HTMLButtonElement;
    await act(async () => byText("엑셀 올리기").click());
    await flush();
    const name = document.body.querySelector('input[aria-label="원천 시스템 이름"]') as HTMLInputElement;
    const type = async (v: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, v);
        name.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    await type("ERP 1");
    expect(byText("파일 고르기").disabled).toBe(true);
    await type("erp");
    expect(byText("파일 고르기").disabled).toBe(false);
    await act(async () => byText("파일 고르기").click());
    const input = container.querySelector('[data-testid="lgc-upload-file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File(["OWNER,TABLE_NAME,COLUMN_NAME\nERPUSER,TB_A,ID\n"], "erp.csv")], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(async () => {
      await flush();
      expect(calls.some((c) => c.action === "upload")).toBe(true);
    }, { timeout: 5000 });
    expect(calls.find((c) => c.action === "upload")?.params?.srcSys).toBe("ERP");
  });

  it("탭 이름 — ③ 은 「등록 대상」. 탭 ②·③ 에는 머리 단추가 없다", async () => {
    await render();
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((el) => el.textContent?.trim());
    expect(tabs.slice(0, 3)).toEqual(["기존 컬럼", "용어 대상·내용 유추", "등록 대상"]);
    for (const name of ["용어 대상·내용 유추", "등록 대상"]) {
      const tab = [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent?.trim() === name);
      await act(async () => {
        (tab as HTMLElement).click();
      });
      await flush();
      const labels = [...container.querySelectorAll("button")].map((b) => b.textContent?.trim());
      expect(labels).not.toContain("엑셀 올리기");
      expect(labels).not.toContain("조회");
    }
    expect(container.querySelector('[data-testid="map-stub"]')).not.toBeNull();
  });
});
