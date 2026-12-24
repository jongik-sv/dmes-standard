/** @vitest-environment happy-dom */

// lgcColMng 탭 ② 용어 대상·내용 유추 — candSearch 목록·상태 탭·머리, candView 상세·확인 저장·사람 수정, KURE 별칭 등록·취소,
// 유추 시작·2초 조회·끝나면 다시 조회, LLM 꺼짐, 일괄 등록·결과, 탭 ① 에서 넘어온 낱말, 모르는 낱말 모으기, 추천 합성어.
// 목록·합성어 그리드는 그리지 않고 props 만 잡는다. KURE 그리드만 칸(render)을 그려 단추를 누른다.
import { createElement, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  const { createElement: h } = await import("react");
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grids[String(props.gridId)] = props;
      if (props.gridId !== "candKure") return null;
      const cols = props.columns as Array<{ key: string; render?: (v: unknown, row: Record<string, unknown>) => ReactNode }>;
      const rows = (props.data as Record<string, unknown>[]) ?? [];
      return h(
        "div",
        { "data-testid": "kure-rows" },
        rows.map((r, i) => h("div", { key: i }, cols.map((c) => h("span", { key: c.key }, c.render ? c.render(r[c.key], r) : String(r[c.key] ?? ""))))),
      );
    },
  };
});

const shell = vi.hoisted(() => ({ openMdmPage: vi.fn() }));
vi.mock("@/shell", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/shell")>()), openMdmPage: shell.openMdmPage }));

import { CandTab } from "../../../pages/dma/lgcColMng/CandTab";

import { clearToasts } from "../../helpers/toasts";
import { RBAC_STORE_KEY, answerConfirm, findButton, flush, installDomStorage, jsonResponse, selectValue, typeInto, visibleText } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
const calls: Array<{ action: string; params: Record<string, unknown> }> = [];

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

const ROWS = [
  { candId: 1, word: "매수", stat: "INFERRED", srcColCnt: 38, srcRowCnt: 120, aiTermName: "매수", aiAbbr: "SHT_CNT", aiAction: "COMPOUND", aiConfidence: "H", inferErr: null, abbrHint: "SHT", abbrHintRows: 93, wordContext: "Cutting매수" },
  { candId: 2, word: "화학", stat: "CONFIRMED", srcColCnt: 30, srcRowCnt: 39, aiTermName: "케미컬", aiAbbr: "CHM", aiAction: "ALIAS", aiConfidence: "H", inferErr: null },
  { candId: 3, word: "해제", stat: "NEW", srcColCnt: 8, srcRowCnt: 23, inferErr: "시간 초과" },
];
const COUNTS = { ALL: 3, NEW: 1, INFERRED: 1, CONFIRMED: 1, REGISTERED: 0, HOLD: 0, REJECTED: 0 };

const VIEW_1 = {
  cand: { candId: 1, word: "매수", stat: "INFERRED", srcRowCnt: 120, termId: null },
  ai: {
    action: "COMPOUND",
    termName: "매수",
    engAbbr: "SHT_CNT",
    engName: "Sheet Count",
    definition: "시트(판) 단위로 센 수.",
    repTermId: null,
    partAbbrs: ["SHT", "CNT"],
    confidence: "H",
    reason: "120행 중 93행이 SHT_CNT",
    model: "qwen3",
    at: "2026-12-21 10:00",
    checks: [{ field: "engAbbr", code: "ABBR_DERIVED", level: "WARN", message: "합성어 약어를 구성 약어로 바꿨습니다: SHT_CNT" }],
  },
  fix: null,
  sources: [{ columnName: "ENT_CUT_SHT_CNT_TOP", cleanCmt: "입측Cutting매수Top", srcSys: "MES", owner: "M47", tableName: "TB_CUT" }],
  descCount: 38,
  kure: [
    { termId: 70, termName: "수", abbr: "CNT", score: 0.5, reason: "글자" },
    { termId: 71, termName: "시트", abbr: "SHT", score: 0.7, reason: "의미" },
  ],
  refs: [{ srcName: "제미나이", word: "매수", engName: "Sheet Count", category: "03. 제품·소재", matchKind: "표준어" }],
  checks: [{ code: "XV-105", ok: true, message: "구성 용어 등록됨" }],
};

/** 시험마다 바꾸는 응답. */
let searchRows: Record<string, unknown>[] = ROWS;
/** 검색어가 있을 때 싣는 등록 판정·상태별 수. */
let keywordInfo: Record<string, unknown> | null = null;
let foundTerms: Record<string, unknown>[] = [];
let searchCounts: Record<string, number> = COUNTS;
let view: Record<string, unknown> = VIEW_1;
let status: Record<string, unknown> = { enabled: true, model: "qwen3", running: false, jobId: null, done: 0, left: 0, failed: 0, current: null };
let collectReplies: Record<string, unknown>[] = [];
let startReply: Record<string, unknown> | null = null;
let deleteReply: Record<string, unknown> = { deleted: [], skipped: [] };

const count = (action: string) => calls.filter((c) => c.action === action).length;
const last = (action: string) => [...calls].reverse().find((c) => c.action === action)?.params ?? null;

async function render(focusWord: string | null = null) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(CandTab, { focusWord })));
  });
  for (let i = 0; i < 5; i += 1) await flush();
}

async function click(label: string, scope: ParentNode = document.body) {
  const b = findButton(scope, label);
  expect(b.disabled, label).toBe(false);
  await act(async () => b.click());
  for (let i = 0; i < 4; i += 1) await flush();
}

async function openRow(candId: number) {
  const row = (mocks.grids.candList.data as Record<string, unknown>[]).find((r) => r.candId === candId)!;
  await act(async () => {
    (mocks.grids.candList.onRowClick as (r: Record<string, unknown>) => void)(row);
  });
  for (let i = 0; i < 3; i += 1) await flush();
}

async function check(ids: number[]) {
  await act(async () => {
    (mocks.grids.candList.onRowSelect as (ids: unknown[]) => void)(ids);
  });
  await flush();
}

/** [선택 유추 실행] → 힌트 창 → (힌트) → [실행]. */
async function inferSelected(hint?: string) {
  await click("선택 유추 실행");
  if (hint !== undefined) await typeInto(document.body.querySelector('[aria-label="선택 유추 힌트"]') as HTMLTextAreaElement, hint);
  await click("실행");
}

const detail = () => container.querySelector('[data-testid="lgc-cand-detail-panel"]') as HTMLElement;
const fixInput = (label: string) => container.querySelector(`[aria-label="${label} 확정 값"]`) as HTMLInputElement;

describe("CandTab (탭 ② 용어 대상·내용 유추)", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    calls.length = 0;
    searchRows = ROWS;
    keywordInfo = null;
    foundTerms = [];
    searchCounts = COUNTS;
    view = VIEW_1;
    status = { enabled: true, model: "qwen3", running: false, jobId: null, done: 0, left: 0, failed: 0, current: null };
    collectReplies = [];
    startReply = null;
    deleteReply = { deleted: [], skipped: [] };
    globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
      const url = String(inp);
      const m = url.match(/\/oasis\/lgcColMng\/(\w+)/);
      if (m) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
        const params = body.params ?? {};
        calls.push({ action: m[1], params });
        switch (m[1]) {
          case "candSearch": {
            const rows = params.stat ? searchRows.filter((r) => r.stat === params.stat) : params.keyword ? searchRows.filter((r) => r.word === params.keyword) : searchRows;
            return jsonResponse(ok({ rows, totalCount: rows.length, counts: searchCounts, progress: { unknownLeft: 2, colsBlocked: 340 }, keywordInfo: params.keyword ? keywordInfo : null, terms: params.keyword ? foundTerms : [] }));
          }
          case "candView":
            return jsonResponse(ok(view));
          case "inferStatus":
            return jsonResponse(ok(status));
          case "inferStart":
            if (startReply) return jsonResponse(ok(startReply));
            status = { ...status, running: true, jobId: "INF1", done: 0, left: 1, current: "매수" };
            return jsonResponse(ok({ jobId: "INF1", queued: 1, skipped: 0 }));
          case "inferStop":
            status = { ...status, running: false };
            return jsonResponse(ok({ stopped: 1 }));
          case "candRegister":
            return jsonResponse(ok({ results: [{ candId: 2, ok: true }], okCount: 1, failCount: 0 }));
          case "candDelete":
            return jsonResponse(ok(deleteReply));
          case "candCollect":
            return jsonResponse(ok(collectReplies.shift() ?? { done: true }));
          case "compoundSuggest":
            return jsonResponse(ok({ rows: [{ word: "매수", abbrGroup: "SHT_CNT", parts: [{ termName: "시트", abbr: "SHT" }, { termName: "수", abbr: "CNT" }], hitRows: 93, totalRows: 120 }] }));
          default:
            return jsonResponse(ok({}));
        }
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

  it("첫 조회 — candSearch 1쪽, 상태 탭 건수, 머리 글, 목록 행(시안 열), 모델 이름", async () => {
    await render();
    expect(last("candSearch")).toEqual({ page: 1, pageSize: 200 });
    const text = visibleText(container);
    expect(text).toContain("남은 낱말 2 / 3");
    expect(text).toContain("모델: qwen3");
    expect(text).not.toContain("다음 단계에서 열립니다");
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((el) => el.textContent?.trim());
    expect(tabs).toEqual(["전체 3", "유추 전 1", "유추됨 1", "확인함 1", "등록 끝 0", "보류 0", "반려 0", "나눔 0"]);

    const headers = (mocks.grids.candList.columns as Array<{ header: string }>).map((c) => c.header);
    expect(headers).toEqual(["낱말", "옛 약어", "주변 말", "출처", "걸린 설명·행", "상태", "조치", "유추 결과", "신뢰도", "검사"]);
    const data = mocks.grids.candList.data as Record<string, unknown>[];
    expect(data[0]).toMatchObject({ word: "매수", srcText: "38 · 120", candStat: "INFERRED", action: "합성어", aiResult: "매수 · SHT_CNT", confidence: "높음" });
    expect(data[0]).toMatchObject({ abbrHint: "SHT", wordContext: "Cutting매수", abbrHintTip: "기존 컬럼명 조각 SHT · 93행" });
    expect(data[1]).toMatchObject({ action: "대체(별칭)", aiResult: "→ 케미컬 · CHM", abbrHint: "", wordContext: "" });
    expect(data[2]).toMatchObject({ checks: "유추 실패: 시간 초과", aiResult: "—" });
    for (const label of ["선택 유추 실행", "유추 전 전체 실행", "확인함 일괄 등록", "모르는 낱말 모으기", "다시 분해(전체)", "참고 사전 올리기", "추천 찾기 실행", "합성어 직접 추가"]) {
      expect(findButton(container, label).disabled, label).toBe(false);
    }
  });

  it("진행 현황과 진행 순서는 접힌 채 열리고, 한 단추로 함께 펴고 접는다. 접어도 작업 단추는 남는다", async () => {
    await render();
    const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const shown = () => [q("lgc-cand-goal-text") != null, q("lgc-cand-steps") != null];
    expect(shown()).toEqual([false, false]);
    expect(q("lgc-cand-goal-toggle")!.getAttribute("aria-expanded")).toBe("false");
    expect(findButton(container, "모르는 낱말 모으기")).toBeTruthy();

    await act(async () => q("lgc-cand-goal-toggle")!.click());
    expect(shown()).toEqual([true, true]);
    expect(visibleText(q("lgc-cand-goal-text")!)).toBe("남은 한글 모르는 낱말 2 / 3 · 모르는 낱말로 막힌 기존 컬럼 340");
    expect(visibleText(container)).not.toContain("남은 낱말 2 / 3");
    expect(q("lgc-cand-goal-toggle")!.textContent).toBe("현황·순서 접기");

    await act(async () => q("lgc-cand-goal-toggle")!.click());
    expect(shown()).toEqual([false, false]);
  });

  it("상태 탭 — 그 상태로 다시 조회", async () => {
    await render();
    const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) => el.textContent?.startsWith("확인함"))!;
    await act(async () => tab.click());
    await flush();
    expect(last("candSearch")).toEqual({ stat: "CONFIRMED", page: 1, pageSize: 200 });
  });

  it("한 쪽 행 수 — 100~2,000 고르기, 바꾸면 지금 조건으로 1쪽부터 다시 조회", async () => {
    await render();
    const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) => el.textContent?.startsWith("확인함"))!;
    await act(async () => tab.click());
    await flush();
    const sel = [...container.querySelectorAll<HTMLSelectElement>("select")].find((el) => el.closest("label")?.textContent?.includes("페이지당"))!;
    expect([...sel.options].map((o) => o.value)).toEqual(["100", "200", "500", "1000", "2000"]);
    expect(sel.value).toBe("200");
    await selectValue(sel, "1000");
    await flush();
    expect(last("candSearch")).toEqual({ stat: "CONFIRMED", page: 1, pageSize: 1000 });
    expect(sel.value).toBe("1000");
  });

  it("상세 — 유추 값·확정 칸 미리 채움, 고치면 「사람 수정」, 확인 저장은 고친 값으로 candSave", async () => {
    await render();
    await openRow(1);
    expect(last("candView")).toEqual({ candId: 1 });
    const text = visibleText(detail());
    for (const s of ["「매수」", "설명 38종 · 120행 · 유추 2026-12-21 10:00", "참고 용어집", "모델 qwen3"]) {
      expect(text, s).toContain(s);
    }
    // 근거 — 설명 | 기존 컬럼명 표, LLM 근거 줄과 신뢰도 표지(상·중·하), 입력 항목 표지, 걸린 검사는 목록
    const evRows = [...container.querySelectorAll('[data-testid="lgc-cand-evidence-table"] tbody tr')].map((tr) =>
      [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim()),
    );
    expect(evRows).toEqual([["입측Cutting매수Top", "ENT_CUT_SHT_CNT_TOP", "MES M47.TB_CUT"]]);
    expect(container.querySelector('[data-testid="lgc-cand-evidence-tables"]')?.getAttribute("title")).toBe("M47.TB_CUT");
    const reason = container.querySelector('[data-testid="lgc-cand-reason"]')?.textContent ?? "";
    expect(reason).toContain("LLM 근거");
    expect(reason).toContain("120행 중 93행이 SHT_CNT");
    expect(reason).toContain("신뢰도 상");
    expect(container.querySelector('[data-testid="lgc-cand-inputs"]')?.textContent).toContain("약어 단서(기존 컬럼명)");
    // 옛 약어 단서가 없으면 「없음」
    expect(container.querySelector('[data-testid="lgc-cand-abbr-hints"]')?.textContent).toBe("옛 약어 단서없음");
    expect(container.querySelectorAll('[data-testid="lgc-cand-checks"] li')).toHaveLength(1);
    // 단추 줄은 상세 머리 바로 아래(본문 첫 줄), 확인 저장이 오른쪽 끝
    const bar = container.querySelector('[data-testid="lgc-cand-detail-buttons"]') as HTMLElement;
    expect(bar.parentElement?.firstElementChild).toBe(bar);
    expect([...bar.querySelectorAll("button")].map((b) => b.textContent?.trim()).at(-1)).toBe("확인 저장");
    expect(container.querySelector('[data-testid="lgc-cand-checks"]')?.textContent).toContain("합성어 약어를 구성 약어로 바꿨습니다");
    expect(container.querySelector('[data-testid="lgc-cand-ai-action"]')?.textContent).toBe("합성어");
    expect(container.querySelector('[data-testid="lgc-cand-sysuse"]')?.textContent).toBe("MES");
    expect(fixInput("용어명").value).toBe("매수");
    expect(fixInput("구성 용어").value).toBe("SHT + CNT");
    expect(text).not.toContain("사람 수정");

    await typeInto(fixInput("용어명"), "시트 수");
    expect(visibleText(detail())).toContain("사람 수정");
    await click("확인 저장", detail());
    expect(last("candSave")).toEqual({
      candId: 1,
      fix: {
        action: "COMPOUND",
        termName: "시트 수",
        engAbbr: "SHT_CNT",
        engName: "Sheet Count",
        definition: "시트(판) 단위로 센 수.",
        aliases: [],
        synonyms: [],
        repTermId: null,
        repCandId: null,
        partAbbrs: ["SHT", "CNT"],
        parts: [],
      },
    });
    // 저장 뒤 목록·상세를 다시 읽는다
    expect(count("candSearch")).toBe(2);
    expect(count("candView")).toBe(2);
  });

  it("별칭·동의어 — 항목 표 두 줄, 유추 값을 칩으로 채우고, 칩을 더하면 「사람 수정」, 확인 저장에 싣는다", async () => {
    view = {
      ...VIEW_1,
      cand: { candId: 1, word: "ANN", stat: "INFERRED", srcRowCnt: 3, termId: null },
      ai: { ...VIEW_1.ai, action: "NEW_TERM", termName: "소둔", engAbbr: "ANN", partAbbrs: [], aliases: ["어닐링"], synonyms: ["ANN"] },
    };
    await render();
    await openRow(1);
    const labels = [...detail().querySelectorAll('[data-testid="lgc-cand-detail"] th[scope="row"]')].map((th) => th.textContent);
    expect(labels).toContain("별칭(MES 안 다른 말)");
    expect(labels).toContain("동의어(다른 시스템 말)");
    expect(container.querySelector('[data-testid="lgc-cand-ai-aliases"]')?.textContent).toBe("어닐링");
    expect(container.querySelector('[data-testid="lgc-cand-ai-synonyms"]')?.textContent).toBe("ANN");
    expect(container.querySelector('[data-testid="lgc-cand-fix-synonyms-chip-ANN"]')).not.toBeNull();
    expect(visibleText(detail())).not.toContain("사람 수정");

    const input = container.querySelector('[data-testid="lgc-cand-fix-synonyms-input"]') as HTMLInputElement;
    await typeInto(input, "Annealing");
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(container.querySelector('[data-testid="lgc-cand-fix-synonyms-chip-Annealing"]')).not.toBeNull();
    expect(visibleText(detail())).toContain("사람 수정");
    await click("확인 저장", detail());
    expect(last("candSave")).toMatchObject({ candId: 1, fix: { action: "NEW_TERM", aliases: ["어닐링"], synonyms: ["ANN", "Annealing"] } });
    view = VIEW_1;
  });

  it("유추 값 그대로 확인은 accept=true, 조치·대표 용어는 고르기", async () => {
    await render();
    await openRow(1);
    await selectValue(container.querySelector('[aria-label="조치 확정 값"]') as unknown as HTMLSelectElement, "ALIAS");
    await selectValue(container.querySelector('[aria-label="대표 용어 확정 값"]') as unknown as HTMLSelectElement, "71");
    await click("확인 저장", detail());
    expect(last("candSave")).toMatchObject({ fix: { action: "ALIAS", repTermId: 71 } });
    await click("유추 값 그대로 확인", detail());
    expect(last("candSave")).toMatchObject({ candId: 1, accept: true, fix: { action: "COMPOUND", termName: "매수" } });
  });

  it("보류는 메모와 함께, 반려는 확인 뒤, 보류·반려면 되돌리기", async () => {
    await render();
    await openRow(1);
    await click("보류", detail());
    await typeInto(document.querySelector('[aria-label="보류 메모"]') as HTMLTextAreaElement, "정전 뜻 확인");
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find((d) => d.textContent?.includes("보류 메모") || d.textContent?.includes("메모"))!;
    await click("보류", dlg);
    expect(last("candHold")).toEqual({ candIds: [1], memo: "정전 뜻 확인" });

    await click("반려(용어 아님)", detail());
    await answerConfirm("반려(용어 아님)합니다", true);
    expect(last("candReject")).toEqual({ candIds: [1] });

    view = { ...VIEW_1, cand: { ...VIEW_1.cand, stat: "HOLD" } };
    await openRow(1);
    await click("되돌리기", detail());
    expect(last("candRelease")).toEqual({ candIds: [1] });
  });

  it("삭제 — 걸린 행이 있거나 등록 끝·나눔이면 막고, 걸린 행 0 이면 확인 뒤 지우고 상세를 비운다", async () => {
    await render();
    await openRow(1);
    expect(findButton(detail(), "삭제").disabled).toBe(true); // 걸린 행 120

    view = { ...VIEW_1, cand: { ...VIEW_1.cand, word: "용자", stat: "REJECTED", srcRowCnt: 0 } };
    await openRow(1);
    deleteReply = { deleted: [{ candId: 1, word: "용자" }], skipped: [], deletedCount: 1, skippedCount: 0 };
    await click("삭제", detail());
    await answerConfirm("「용자」 용어 대상을 지웁니다. 유추 값·확정 값도 지워집니다.", true);
    expect(last("candDelete")).toEqual({ candIds: [1] });
    expect(visibleText(detail())).toContain("왼쪽 목록에서 낱말을 고르면");

    for (const stat of ["REGISTERED", "SPLIT"]) {
      view = { ...VIEW_1, cand: { ...VIEW_1.cand, stat, srcRowCnt: 0 } };
      await openRow(1);
      expect(findButton(detail(), "삭제").disabled, stat).toBe(true);
    }
  });

  it("선택 삭제 n — 체크한 대상을 모두 보내고, 건너뛴 대상은 까닭을 알린다", async () => {
    await render();
    expect(findButton(container, "선택 삭제").disabled).toBe(true);
    await check([1, 3]);
    deleteReply = { deleted: [{ candId: 3, word: "해제" }], skipped: [{ candId: 1, word: "매수", reason: "걸린 행 120" }] };
    await click("선택 삭제 2");
    await answerConfirm("체크한 용어 대상 2건을 지웁니다.", true);
    expect(last("candDelete")).toEqual({ candIds: [1, 3] });
    expect(visibleText(document.body)).toContain("용어 대상 1건을 지웠습니다. 건너뜀 1건: 「매수」 걸린 행 120");
    expect(mocks.grids.candList.selectedRows).toEqual([]); // 목록을 다시 읽으면 체크가 풀린다
  });

  it("옛 약어 단서 — 칩(약어 · 행 수, 툴팁에 예 컬럼명)·주변 말, 근거 표 설명 안 낱말과 그 행 단서 자리 강조", async () => {
    view = {
      ...VIEW_1,
      cand: { ...VIEW_1.cand, word: "링" },
      abbrHints: [
        { abbr: "SLV", rows: 18, samples: ["COIL_SLV_WGT", "EXIT_SD_SLV_CD"], kind: "ALIGNED" },
        { abbr: "SLV_KND", rows: 2, samples: ["SLV_KND"], kind: "ALIGNED" },
      ],
      wordContext: "내경링",
      sourceGroups: [
        { columnName: "COIL_SLV_WGT", comment: "코일내경링중량", srcSys: ["MES"], rowCnt: 5, tables: [], wordAt: [4, 5], hintAt: [1], hintKind: "ALIGNED" },
        { columnName: "EXIT_SD_SLV_CD", comment: "출측내경링코드", srcSys: [], rowCnt: 3, tables: [], wordAt: null, hintAt: [2], hintKind: "ALIGNED" },
        { columnName: "SAMPLE_YN", comment: "샘플링유무", srcSys: [], rowCnt: 1, tables: [], wordAt: [2, 3], hintAt: [1], hintKind: "LEFTOVER" },
      ],
    };
    await render();
    await openRow(1);
    const chips = [...container.querySelectorAll('[data-testid="lgc-cand-abbr-hints"] .cm-badge')];
    expect(chips.map((c) => c.textContent)).toEqual(["SLV · 18행", "SLV_KND · 2행"]);
    expect(chips[0].getAttribute("title")).toBe("예 기존 컬럼명\nCOIL_SLV_WGT\nEXIT_SD_SLV_CD");
    expect(container.querySelector('[data-testid="lgc-cand-abbr-hints"]')?.textContent).toMatch(/^옛 약어 단서SLV/);
    expect(container.querySelector('[data-testid="lgc-cand-word-context"]')?.textContent).toBe("「내경링」");
    const marks = (testId: string) =>
      [...container.querySelectorAll(`[data-testid="${testId}"]`)].map((td) => [...td.querySelectorAll("mark")].map((m) => m.textContent).join("|"));
    // 설명 — 서버 자리, 없으면 처음 나온 자리
    expect(marks("lgc-cand-evidence-desc")).toEqual(["링", "링", "링"]);
    expect(container.querySelector('[data-testid="lgc-cand-evidence-desc"]')?.textContent).toBe("코일내경링중량");
    // 컬럼명 — 그 행에서 낱말 자리에 맞춘 조각만 바탕 강조, 자리 불확실 조각은 굵게
    expect(marks("lgc-cand-evidence-col")).toEqual(["SLV", "SLV", ""]);
    const cols = [...container.querySelectorAll('[data-testid="lgc-cand-evidence-col"]')];
    expect(cols[1].querySelectorAll("strong")).toHaveLength(0);
    expect([...cols[2].querySelectorAll("strong")].map((b) => b.textContent)).toEqual(["YN"]);
  });

  const ALIGN_VIEW = {
    ...VIEW_1,
    cand: { ...VIEW_1.cand, word: "무늬" },
    sourceGroups: [
      {
        columnName: "EBS_CD",
        comment: "엠보싱무늬코드",
        srcSys: ["MES"],
        rowCnt: 2,
        tables: [
          { owner: "A", tableName: "TB_A", lgcColId: 11 },
          { owner: "A", tableName: "TB_B", lgcColId: 12 },
        ],
        hintAt: [0],
        hintKind: "LEFTOVER",
        parts: [
          { surface: "엠보싱무늬", abbr: null, at: [0] },
          { surface: "코드", abbr: "CD", at: [1] },
        ],
        aligned: false,
      },
    ],
  };

  it("재분해 — 상세는 이 낱말만, 목록은 체크한 낱말 모두 split candIds", async () => {
    await render();
    await openRow(1);
    await click("재분해", detail());
    expect(last("split")).toEqual({ candIds: [1] });
    await check([1, 3]);
    await click("재분해 2");
    expect(last("split")).toEqual({ candIds: [1, 3] });
  });

  it("직접 맞추기 — 설명을 나누고 조각을 눌러 옮겨 저장, 이 행만·되돌리기·저장하고 유추 다시", async () => {
    view = ALIGN_VIEW;
    await render();
    await openRow(1);
    expect(container.querySelector('[data-testid="lgc-cand-evidence-col"]')?.textContent).toContain("자리 불확실");
    await click("직접 맞추기", detail());
    const box = () => container.querySelector('[data-testid="lgc-cand-align"]') as HTMLElement;
    const press = async (el: Element | null) => {
      expect(el).not.toBeNull();
      await act(async () => (el as HTMLElement).click());
      await flush();
    };
    await press(box().querySelector('[data-align-cut="3"]'));
    expect([...box().querySelectorAll('[data-testid^="lgc-cand-align-word-"] > strong')].map((x) => x.textContent)).toEqual(["엠보싱", "무늬", "코드"]);
    await press(box().querySelector('[aria-label="약어 조각 EBS"]'));
    await press(box().querySelector('[data-testid="lgc-cand-align-word-1"]'));
    await click("맞춤 저장", box());
    const parts = [
      { surface: "엠보싱", at: [] },
      { surface: "무늬", at: [0] },
      { surface: "코드", at: [1] },
    ];
    expect(last("candHint")).toEqual({ candId: 1, target: "align", lgcColIds: [11], align: parts, sameRows: true });
    const before = count("inferStart");
    await click("저장하고 유추 다시", box());
    expect(count("inferStart")).toBe(before + 1);
    expect(last("inferStart")).toMatchObject({ candIds: [1] });
  });

  it("직접 맞춘 행 — 표지와 [자동으로 되돌리기](빈 목록, 그 묶음 행만)", async () => {
    view = { ...ALIGN_VIEW, sourceGroups: [{ ...ALIGN_VIEW.sourceGroups[0], aligned: true, hintKind: "MANUAL" }] };
    await render();
    await openRow(1);
    expect(container.querySelector('[data-testid="lgc-cand-evidence-col"]')?.textContent).toContain("직접 맞춤 ✎");
    await click("직접 맞추기", detail());
    await click("자동으로 되돌리기", detail());
    expect(last("candHint")).toEqual({ candId: 1, target: "align", lgcColIds: [11, 12], align: [], sameRows: false });
  });

  it("옛 약어 단서 종류 — 등록 약어와 같음 ✓, 자리 맞춘 단서가 없으면 「남은 조각(자리 불확실)」", async () => {
    view = {
      ...VIEW_1,
      cand: { ...VIEW_1.cand, word: "FINISH" },
      abbrHints: [{ abbr: "FIN", rows: 256, samples: ["FIN_COT_B"], kind: "MATCHES_TERM" }],
      sourceGroups: [{ columnName: "FIN_COT_B", comment: "Finish Coater B", srcSys: [], rowCnt: 4, tables: [], wordAt: [0, 6], hintAt: [0], hintKind: "MATCHES_TERM" }],
    };
    await render();
    await openRow(1);
    const box = () => container.querySelector('[data-testid="lgc-cand-abbr-hints"]');
    const chips = () => [...container.querySelectorAll('[data-testid="lgc-cand-abbr-hints"] .cm-badge')];
    expect(chips().map((c) => c.textContent)).toEqual(["FIN ✓ · 256행"]);
    expect(chips()[0].className).toContain("cm-badge--success");
    const col = container.querySelector('[data-testid="lgc-cand-evidence-col"]');
    expect([...col!.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["FIN"]);

    view = {
      ...VIEW_1,
      cand: { ...VIEW_1.cand, word: "나" },
      abbrHints: [
        { abbr: "AB", rows: 2, samples: ["AB_CD"], kind: "LEFTOVER" },
        { abbr: "CD", rows: 2, samples: ["AB_CD"], kind: "LEFTOVER" },
      ],
      sourceGroups: [],
    };
    await openRow(1);
    expect(box()?.textContent).toContain("남은 조각(자리 불확실)");
    expect(chips().map((c) => c.className.includes("cm-badge--outline"))).toEqual([false, false]);
    expect(chips()[0].getAttribute("title")).toContain("자리 불확실");
  });

  it("KURE [별칭으로 등록] 은 확인 없이 candAliasQuick, 등록 끝이면 그 행에 [등록 취소]", async () => {
    await render();
    await openRow(1);
    const strong = container.querySelector('[data-testid="kure-rows"] strong');
    expect(strong?.textContent).toBe("시트");
    await click("별칭으로 등록", container.querySelector('[data-testid="kure-rows"] > div:nth-child(2)')!);
    expect(last("candAliasQuick")).toEqual({ candId: 1, termId: 71 });

    view = { ...VIEW_1, cand: { ...VIEW_1.cand, stat: "REGISTERED", termId: 71 } };
    await openRow(1);
    expect(container.querySelector('[data-testid="lgc-cand-alias-done"]')?.textContent).toContain("「시트 (SHT)」 별칭에 「매수」 추가");
    await click("등록 취소", container);
    expect(last("candAliasCancel")).toEqual({ candId: 1 });
  });

  it("모델 고르기 — inferStatus.models 로 선택지, 기본 모델이 골라져 있고, 고른 모델을 inferStart·[유추 다시] 에 싣고, 도는 중에는 그 작업 모델", async () => {
    status = {
      ...status,
      model: "claude-haiku-5-5",
      modelId: "claude-haiku-5-5",
      defaultModel: "claude-haiku-5-5",
      models: [
        { id: "claude-haiku-5-5", label: "claude-haiku-5-5", model: "claude-haiku-5-5", isDefault: true },
        { id: "claude-sonnet-5-5", label: "claude-sonnet-5-5", model: "claude-sonnet-5-5", isDefault: false },
        { id: "inhouse", label: "사내 모델", model: "qwen3", isDefault: false },
      ],
    };
    await render();
    const sel = container.querySelector('[aria-label="유추 모델"]') as unknown as HTMLSelectElement;
    expect(sel.value).toBe("claude-haiku-5-5");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["claude-haiku-5-5 (기본)", "claude-sonnet-5-5", "사내 모델 · qwen3"]);

    // 기본 모델은 그대로 — modelId 를 같이 보낸다
    await check([1]);
    await inferSelected();
    expect(last("inferStart")).toEqual({ candIds: [1], modelId: "claude-haiku-5-5" });
    status = { ...status, running: true, model: "claude-haiku-5-5" };
    for (let i = 0; i < 3; i += 1) await flush();
    expect(container.querySelector('[data-testid="lgc-cand-model"]')?.textContent).toContain("모델: claude-haiku-5-5 (유추 중)");
    expect(container.querySelector('[aria-label="유추 모델"]')).toBeNull();

    status = { ...status, running: false, done: 1, left: 0, current: null };
    await act(async () => {
      await new Promise((r) => setTimeout(r, 2100));
    });
    for (let i = 0; i < 3; i += 1) await flush();
    await selectValue(container.querySelector('[aria-label="유추 모델"]') as unknown as HTMLSelectElement, "inhouse");
    await openRow(1);
    await click("유추 다시", detail());
    expect(last("inferStart")).toEqual({ candIds: [1], modelId: "inhouse" });
  });

  it("조치를 합성어로 바꾸고 [유추 다시] — fixAction 을 싣고, 바꾸지 않으면 싣지 않는다", async () => {
    // 시작하자마자 끝난 작업으로 답한다 — 도는 동안에는 단추가 비활성이다
    startReply = { jobId: "INF1", queued: 1, skipped: 0 };
    view = { ...view, ai: { ...(view.ai as Record<string, unknown>), action: "SPLIT" } };
    await render();
    await openRow(1);
    await click("유추 다시", detail());
    expect(last("inferStart")).not.toHaveProperty("fixAction");
    await selectValue(container.querySelector('[aria-label="조치 확정 값"]') as unknown as HTMLSelectElement, "COMPOUND");
    await click("유추 다시", detail());
    expect(last("inferStart")).toMatchObject({ candIds: [1], fixAction: "COMPOUND" });
    await selectValue(container.querySelector('[aria-label="조치 확정 값"]') as unknown as HTMLSelectElement, "COMPOUND");
    await click("힌트 넣고 유추 다시", detail());
    expect(last("inferStart")).toMatchObject({ candIds: [1], fixAction: "COMPOUND" });
  });

  it("선택 유추 — 체크한 ID 로 inferStart, 도는 동안 진행 글, 끝나면 목록 다시 조회(고치던 칸은 남음)", async () => {
    await render();
    await openRow(1);
    await typeInto(fixInput("용어명"), "시트 수");
    await check([1]);
    await inferSelected();
    expect(last("inferStart")).toEqual({ candIds: [1] });
    expect(container.querySelector('[data-testid="lgc-cand-infer-progress"]')?.textContent).toContain("유추 중 0/1 · 지금 「매수」");
    expect(findButton(container, "선택 유추 실행").disabled).toBe(true);
    const searches = count("candSearch");

    status = { ...status, running: false, done: 1, left: 0, current: null };
    await act(async () => {
      await new Promise((r) => setTimeout(r, 2100));
    });
    for (let i = 0; i < 3; i += 1) await flush();
    expect(container.querySelector('[data-testid="lgc-cand-infer-progress"]')).toBeNull();
    expect(count("candSearch")).toBe(searches + 1);
    // 다시 읽은 상세가 고치던 값을 지우지 않는다
    expect(count("candView")).toBe(2);
    expect(fixInput("용어명").value).toBe("시트 수");
  });

  it("유추할 대상이 없으면(queued 0) 경고만 하고 상태를 다시 보지 않는다", async () => {
    startReply = { jobId: null, queued: 0, skipped: 1, left: 0 };
    await render();
    await check([2]);
    const statuses = count("inferStatus");
    await inferSelected();
    expect(last("inferStart")).toEqual({ candIds: [2] });
    expect(visibleText(document.body)).toContain("유추할 대상이 없습니다. 유추할 수 없는 상태라 뺀 대상 1건.");
    expect(count("inferStatus")).toBe(statuses);
  });

  it("선택 유추 힌트 — 창에서 넣은 힌트를 고른 낱말 모두에 실어 inferStart, 비우면 힌트 칸을 보내지 않는다", async () => {
    await render();
    await check([1, 3]);
    await inferSelected("  ANN 은 소둔(Annealing) 약어  ");
    expect(last("inferStart")).toEqual({ candIds: [1, 3], hint: "ANN 은 소둔(Annealing) 약어" });
  });

  it("상세 힌트 — 저장은 candHint, [힌트 넣고 유추 다시] 는 candHint 뒤 이 낱말만 inferStart, 쓴 힌트·목록 표지", async () => {
    searchRows = [{ ...ROWS[0], hasHint: true, hint: "옛 힌트" }, ROWS[1], ROWS[2]];
    view = { ...VIEW_1, cand: { ...VIEW_1.cand, hint: "옛 힌트" }, ai: { ...VIEW_1.ai, hint: "옛 힌트" } };
    await render();
    const words = mocks.grids.candList.data as Record<string, unknown>[];
    expect(words[0].hasHint).toBe(true);
    await openRow(1);
    const box = container.querySelector('[aria-label="힌트(유추에 넣음)"]') as HTMLTextAreaElement;
    expect(box.value).toBe("옛 힌트");
    expect(container.querySelector('[data-testid="lgc-cand-ai-hint"]')?.textContent).toContain("「옛 힌트」");

    await typeInto(box, " ANN 은 소둔 약어 ");
    await click("힌트 저장", detail());
    expect(last("candHint")).toEqual({ candIds: [1], hint: "ANN 은 소둔 약어" });

    await typeInto(container.querySelector('[aria-label="힌트(유추에 넣음)"]') as HTMLTextAreaElement, "");
    const before = calls.length;
    await click("힌트 넣고 유추 다시", detail());
    const seq = calls.slice(before).map((c) => c.action).filter((a) => a === "candHint" || a === "inferStart");
    expect(seq).toEqual(["candHint", "inferStart"]);
    // 빈 힌트 = 지우기 — 호출 도우미가 null 칸을 빼므로 hint 없이 간다(서버는 없는 hint 를 지우기로 본다)
    expect(last("candHint")).toEqual({ candIds: [1] });
    expect(last("inferStart")).toEqual({ candIds: [1] });
  });

  it("대표 용어 — KURE 후보 먼저, 사전 찾기 칸에 치면 잠시 뒤 termLookup 결과를 선택지에 더한다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const base = globalThis.fetch;
      globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
        if (String(inp).includes("/oasis/lgcColMng/termLookup")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
          calls.push({ action: "termLookup", params: body.params ?? {} });
          return jsonResponse(ok({ rows: [{ termId: 90, termName: "발주", engAbbr: "PORD" }, { termId: 71, termName: "시트", engAbbr: "SHT" }] }));
        }
        return base(inp, init);
      }) as typeof fetch;
      await render();
      await openRow(1);
      const sel = () => container.querySelector('[aria-label="대표 용어 확정 값"]') as unknown as HTMLSelectElement;
      expect([...sel().options].map((o) => o.textContent)).toEqual(["없음", "수 (CNT)", "시트 (SHT)"]);
      await typeInto(container.querySelector('[aria-label="대표 용어 사전 찾기"]') as HTMLInputElement, "p");
      await typeInto(container.querySelector('[aria-label="대표 용어 사전 찾기"]') as HTMLInputElement, "PO");
      expect(count("termLookup")).toBe(0);
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(count("termLookup")).toBe(1);
      expect(last("termLookup")).toEqual({ keyword: "PO", limit: 20 });
      expect([...sel().options].map((o) => o.textContent)).toEqual(["없음", "수 (CNT)", "시트 (SHT)", "발주 (PORD) · 사전"]);
      await selectValue(sel(), "90");
      await click("확인 저장", detail());
      expect((last("candSave")?.fix as Record<string, unknown>).repTermId).toBe(90);
    } finally {
      vi.useRealTimers();
    }
  });

  it("나누기 — 제안 조각으로 창을 열고, 잠시 뒤 조각 미리 보기(dryRun), 이은 글자가 다르면 막고 [나누기 저장]은 candSplit", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      view = { ...VIEW_1, suggestParts: ["매", "수"] };
      const base = globalThis.fetch;
      globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
        if (String(inp).includes("/oasis/lgcColMng/candSplit")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
          calls.push({ action: "candSplit", params: body.params ?? {} });
          return jsonResponse(ok({ parts: [{ part: "매", kind: "NEW" }, { part: "수", kind: "TERM", termName: "수", engAbbr: "CNT" }] }));
        }
        return base(inp, init);
      }) as typeof fetch;
      await render();
      await openRow(1);
      await click("나누기", detail());
      const input = () => document.body.querySelector('[aria-label="나눌 조각"]') as HTMLInputElement;
      expect(input().value).toBe("매/수");
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(last("candSplit")).toEqual({ candId: 1, parts: ["매", "수"], dryRun: true });
      const prev = visibleText(document.body.querySelector('[data-testid="lgc-cand-split-preview"]') as HTMLElement);
      expect(prev).toContain("용어 대상(새로)");
      expect(prev).toContain("사전 있음");
      expect(prev).toContain("수 (CNT)");
      // 이은 글자가 낱말과 다르면 저장 단추가 막힌다
      await typeInto(input(), "매/수/1");
      const save = () => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === "나누기 저장") as HTMLButtonElement;
      expect(save().disabled).toBe(true);
      await typeInto(input(), "매 / 수");
      expect(save().disabled).toBe(false);
      await click("나누기 저장");
      expect(last("candSplit")).toEqual({ candId: 1, parts: ["매", "수"] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("낱말 바꾸기 — 지금 낱말로 창을 열고 덩어리별 자름 미리 보기(dryRun), 같은 낱말·서버 problem 이면 막고 [바꾸기]는 candRename 뒤 새 대상을 연다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const base = globalThis.fetch;
      globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
        if (String(inp).includes("/oasis/lgcColMng/candRename")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
          const params = body.params ?? {};
          calls.push({ action: "candRename", params });
          if (params.dryRun) {
            const words = (params.newWords as string[]) ?? [];
            const bad = words.length === 1 && words[0] === "량";
            return jsonResponse(
              ok({
                problem: bad ? "「매수」 를 품거나 겹치는 말이 하나는 있어야 합니다" : words.includes("매수") ? "지금 낱말과 같은 말입니다" : null,
                newWords: words,
                chunks: [{ chunk: "입측Cutting매수Top", rows: 3, before: ["입측", "Cutting", "매수", "Top"], after: ["입측", "Cutting", "매수량", "Top"], afterUnknown: [] }],
                carryTo: words[0] === "매수량" ? "매수량" : null,
                carryNote: words[0] === "매수량" ? "확정 값을 새 낱말 「매수량」으로 옮깁니다. 옛 낱말 「매수」는 지웁니다." : null,
                oldRemove: words[0] === "매수량",
              }),
            );
          }
          return jsonResponse(
            ok({
              created: 1,
              linked: 3,
              resplit: 3,
              oldRemoved: true,
              oldLeft: 0,
              candIds: [2],
              carried: true,
              carriedTo: 7,
              carriedFields: ["확정 값"],
              newKept: false,
              carryNote: "확정 값을 새 낱말 「매수량」으로 옮겼습니다. 옛 낱말 「매수」는 지웠습니다.",
            }),
          );
        }
        return base(inp, init);
      }) as typeof fetch;
      await render();
      await openRow(1);
      await click("낱말 바꾸기", detail());
      const input = () => document.body.querySelector('[aria-label="바꿀 낱말"]') as HTMLInputElement;
      expect(input().value).toBe("매수");
      const run = () => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === "바꾸기") as HTMLButtonElement;
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(last("candRename")).toEqual({ candId: 1, newWords: ["매수"], dryRun: true });
      expect(run().disabled).toBe(true); // 지금 낱말 그대로
      const prev = visibleText(document.body.querySelector('[data-testid="lgc-cand-rename-preview"]') as HTMLElement);
      expect(prev).toContain("입측 / Cutting / 매수 / Top");
      expect(prev).toContain("입측 / Cutting / 매수량 / Top");
      await typeInto(input(), "량");
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(run().disabled).toBe(true); // 서버 problem
      expect(document.body.textContent).toContain("겹치는 말");
      await typeInto(input(), "매수 량 / 매수량");
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(last("candRename")).toEqual({ candId: 1, newWords: ["매수량"], dryRun: true });
      expect(run().disabled).toBe(false);
      // 값 옮기기 미리 보기 — 옛 낱말 값을 옮기고 지운다는 안내
      expect(visibleText(document.body.querySelector('[data-testid="lgc-cand-rename-carry"]') as HTMLElement)).toContain(
        "확정 값을 새 낱말 「매수량」으로 옮깁니다. 옛 낱말 「매수」는 지웁니다.",
      );
      await click("바꾸기");
      for (let i = 0; i < 4; i += 1) await flush();
      expect(last("candRename")).toEqual({ candId: 1, newWords: ["매수량"] });
      expect(last("candView")).toEqual({ candId: 7 }); // 값을 옮긴 새 낱말 대상을 연다
    } finally {
      vi.useRealTimers();
    }
  });

  it("낱말로 자르기 — 위 단추로 창을 열고 미리 보기(행 수·지금 → 자른 뒤), [자르기 n행]은 wordCut 뒤 목록을 다시 읽는다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const base = globalThis.fetch;
      globalThis.fetch = vi.fn(async (inp: RequestInfo | URL, init?: RequestInit) => {
        if (String(inp).includes("/oasis/lgcColMng/wordCut")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { params?: Record<string, unknown> };
          const params = body.params ?? {};
          calls.push({ action: "wordCut", params });
          return jsonResponse(
            ok({
              word: params.word,
              term: false,
              candId: null,
              rows: 4,
              resplit: params.dryRun ? 0 : 4,
              newCands: params.dryRun ? 0 : 2,
              sample: [{ cleanCmt: "주문환산폭", before: ["주문환산", "폭"], after: ["주문", "환산", "폭"], afterPhys: "***_***_WTH" }],
            }),
          );
        }
        return base(inp, init);
      }) as typeof fetch;
      await render();
      const searches = calls.filter((c) => c.action === "candSearch").length;
      await click("낱말로 자르기");
      const input = () => document.body.querySelector('[aria-label="자를 낱말"]') as HTMLInputElement;
      await typeInto(input(), "주 문");
      await act(async () => {
        vi.advanceTimersByTime(350);
      });
      for (let i = 0; i < 4; i += 1) await flush();
      expect(last("wordCut")).toEqual({ word: "주문", dryRun: true });
      const sample = visibleText(document.body.querySelector('[data-testid="lgc-word-cut-sample"]') as HTMLElement);
      expect(sample).toContain("주문환산 / 폭");
      expect(sample).toContain("주문 / 환산 / 폭");
      expect(visibleText(document.body.querySelector('[data-testid="lgc-word-cut-summary"]') as HTMLElement)).toContain("4개");
      await click("자르기 4행");
      for (let i = 0; i < 4; i += 1) await flush();
      expect(last("wordCut")).toEqual({ word: "주문" });
      expect(calls.filter((c) => c.action === "candSearch").length).toBeGreaterThan(searches);
    } finally {
      vi.useRealTimers();
    }
  });

  it("LLM 나누기 제안 — 조각 칩과 [제안대로 나누기], 누르면 제안 조각으로 나누기 창이 열린다", async () => {
    view = {
      ...VIEW_1,
      ai: { ...VIEW_1.ai, action: "SPLIT", termName: null, engAbbr: null, partAbbrs: [], parts: ["매", "수"], partNotes: [{ word: "매", termName: "매수", known: false }, { word: "수", termName: "수", engAbbr: "CNT", known: true }], checks: [] },
      suggestParts: ["매", "수"],
    };
    await render();
    await openRow(1);
    const box = container.querySelector('[data-testid="lgc-cand-ai-split"]') as HTMLElement;
    expect(visibleText(box)).toContain("LLM 나누기 제안");
    expect(visibleText(box)).toContain("매 (매수)");
    expect(visibleText(container.querySelector('[data-testid="lgc-cand-ai-action"]') as HTMLElement)).toBe("나누기");
    expect(visibleText(container.querySelector('[data-testid="lgc-cand-ai-parts"]') as HTMLElement)).toBe("매 / 수");
    await click("제안대로 나누기", box);
    expect((document.body.querySelector('[aria-label="나눌 조각"]') as HTMLInputElement).value).toBe("매/수");
  });

  it("나눔 상태 — 나눈 조각을 보이고 [되돌리기]만 누를 수 있다", async () => {
    view = { ...VIEW_1, cand: { ...(VIEW_1.cand as Record<string, unknown>), stat: "SPLIT" }, suggestParts: ["매", "수"] };
    await render();
    await openRow(1);
    expect(container.querySelector('[data-testid="lgc-cand-split-parts"]')?.textContent).toContain("매 / 수");
    const btn = (label: string) => [...detail().querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
    expect(btn("되돌리기").disabled).toBe(false);
    for (const label of ["나누기", "확인 저장", "보류", "유추 다시"]) expect(btn(label).disabled, label).toBe(true);
    await click("되돌리기", detail());
    expect(last("candRelease")).toEqual({ candIds: [1] });
  });

  it("유추 전 전체 — 확인 뒤 all=true, 멈춤은 inferStop", async () => {
    await render();
    await click("유추 전 전체 실행");
    await answerConfirm("유추 전 낱말 1건을 모두 유추합니다", true);
    expect(last("inferStart")).toEqual({ all: true });
    await click("멈춤");
    expect(count("inferStop")).toBe(1);
  });

  it("LLM 꺼짐 — 유추 단추가 막히고 「LLM 설정이 없습니다」", async () => {
    status = { ...status, enabled: false, model: null };
    await render();
    expect(visibleText(container)).toContain("LLM 설정이 없습니다");
    expect(findButton(container, "선택 유추 실행").disabled).toBe(true);
    expect(findButton(container, "유추 전 전체 실행").disabled).toBe(true);
    await openRow(1);
    expect(findButton(detail(), "유추 다시").disabled).toBe(true);
  });

  it("확인함 일괄 등록 — 체크가 없으면 확인함 전체를 모아 확인 뒤 candRegister, 결과 창", async () => {
    await render();
    await click("확인함 일괄 등록");
    expect(last("candSearch")).toEqual({ stat: "CONFIRMED", page: 1, pageSize: 1000 });
    await answerConfirm("모든 확인함 1건을 용어 사전에 등록합니다", true);
    expect(last("candRegister")).toEqual({ candIds: [2] });
    const result = document.querySelector('[data-testid="lgc-cand-register-result"]')!;
    expect(visibleText(result)).toContain("화학");
    expect(document.querySelector('[data-testid="lgc-cand-register-summary"]')?.textContent).toContain("등록 1건 · 못 함 0건");
  });

  it("탭 ① 에서 넘어온 낱말 — 그 낱말로 찾고 같은 행을 연다, 대상이 아니면 [용어 대상에 넣기]", async () => {
    await render("화학");
    expect(calls.find((c) => c.action === "candSearch")?.params).toEqual({ keyword: "화학", page: 1, pageSize: 200 });
    expect(last("candView")).toEqual({ candId: 2 });
    expect((container.querySelector('[aria-label="낱말 찾기"]') as HTMLInputElement).value).toBe("화학");

    act(() => root?.unmount());
    container.remove();
    calls.length = 0;
    await render("수요가");
    expect(count("candView")).toBe(0);
    expect(container.querySelector('[data-testid="lgc-cand-missing"]')?.textContent).toContain("「수요가」 은(는) 아직 용어 대상이 아닙니다.");
    expect(visibleText(detail())).toContain("「수요가」");
    searchRows = [...ROWS, { candId: 9, word: "수요가", stat: "NEW", srcColCnt: 16, srcRowCnt: 53 }];
    await click("용어 대상에 넣기");
    expect(last("candAdd")).toEqual({ words: ["수요가"] });
    expect(last("candView")).toEqual({ candId: 9 });
  });

  it("낱말 찾기 — 이미 등록된 용어면 목록 위와 빈 목록에 알리고 용어 관리를 연다", async () => {
    await render();
    expect(container.querySelector('[data-testid="lgc-cand-keyword"]')).toBeNull();
    await act(async () => (mocks.grids.candList.onRowClick as (r: Record<string, unknown>) => void)({ candId: 1 }));
    await flush();
    expect(mocks.grids.candList.highlightedRowKey).toBe(1);
    searchRows = [];
    keywordInfo = { word: "시험", verdict: "TERM", terms: [{ termId: 8516, termName: "시험", abbr: "TST", sameBy: "NAME", systems: ["MES 1차"] }] };
    searchCounts = { ALL: 0 };
    await typeInto(container.querySelector('[aria-label="낱말 찾기"]') as HTMLInputElement, "시험");
    await click("조회", container);
    const box = container.querySelector('[data-testid="lgc-cand-keyword"]')!;
    expect(box.textContent).toContain("이미 등록된 용어입니다. 새로 등록하지 않아도 됩니다.");
    expect(box.textContent).toContain("사용 시스템: MES 1차.");
    expect(box.textContent).not.toContain("용어 대상에 넣기");
    expect(mocks.grids.candList.emptyMessage).toBe("「시험」 은(는) 이미 등록된 용어라 용어 대상에 없습니다.");
    // 앞서 보던 다른 낱말의 상세는 닫는다
    expect(mocks.grids.candList.highlightedRowKey).toBeNull();
    await click("용어 관리에서 보기", box);
    expect(shell.openMdmPage).toHaveBeenCalledWith("dma/termMng", { keyword: "시험", termId: "8516" });
  });

  it("낱말 찾기 — 등록된 용어를 목록 맨 위에 수정 불가 행으로 함께 보인다(체크·상세 없음)", async () => {
    await render();
    searchRows = [{ candId: 5, word: "동기", stat: "REGISTERED", termId: 70 }];
    foundTerms = [{ termId: 8494, termName: "동기화", engAbbr: "SYNC", engName: "Synchronization", senseNo: 1, definition: "두 자료를 같게 맞춤", systems: ["MES 1차"], synonyms: ["Sync(ERP)"], aliases: ["싱크", "맞춤"], partNames: [] }, { termId: 70, termName: "동기", engAbbr: "MTV", engName: null }, { termId: 70, termName: "모티브", engAbbr: "MTV", engName: null }];
    await click("조회", container);
    expect((mocks.grids.candList.data as { candId: number }[]).every((r) => r.candId > 0)).toBe(true);
    await typeInto(container.querySelector('[aria-label="낱말 찾기"]') as HTMLInputElement, "동기");
    await click("조회", container);
    const data = mocks.grids.candList.data as Record<string, unknown>[];
    // 같은 이름으로 등록 끝난 대상(동기)이 보이면 용어 행은 뺀다. 이름이 다르면(별칭으로 등록) 남긴다
    expect(data[0]).toMatchObject({ candId: -8494, word: "동기화", candStat: "TERM", action: "수정 불가", aiResult: "동기화 (SYNC) · Synchronization" });
    expect(data.filter((r) => Number(r.candId) < 0).map((r) => r.word)).toEqual(["동기화", "모티브"]);
    const selectable = mocks.grids.candList.isRowSelectable as (r: Record<string, unknown>) => boolean;
    expect(selectable(data[0])).toBe(false);
    expect(selectable({ candStat: "NEW" })).toBe(true);
    const views = calls.filter((c) => c.action === "candView").length;
    await act(async () => (mocks.grids.candList.onRowClick as (r: Record<string, unknown>) => void)(data[0]));
    await flush();
    expect(calls.filter((c) => c.action === "candView")).toHaveLength(views);
    // 오른쪽은 용어 관리와 같은 항목을 읽기 전용으로 보인다
    expect(mocks.grids.candList.highlightedRowKey).toBe(-8494);
    const pane = container.querySelector('[data-testid="lgc-term-read"]')!;
    const fields = [...pane.querySelectorAll("tr")].map((tr) => [tr.querySelector("th")!.textContent, tr.querySelector("td")!.textContent]);
    expect(fields).toEqual([
      ["표기", "동기화"], ["의미 번호", "1"], ["정의", "두 자료를 같게 맞춤"], ["맥락", "—"], ["사용 시스템", "MES 1차"], ["구성 용어", "—"],
      ["영문명", "Synchronization"], ["영문 약어", "SYNC"], ["동의어", "Sync(ERP)"], ["별칭", "싱크, 맞춤"], ["표준 결정 근거", "—"],
    ]);
    expect(pane.querySelector("input,textarea,select")).toBeNull();
    expect(container.querySelector('[data-testid="lgc-cand-detail"]')).toBeNull();
    // 용어 대상 행을 고르면 원래 상세로 돌아간다
    await act(async () => (mocks.grids.candList.onRowClick as (r: Record<string, unknown>) => void)({ candId: 1, candStat: "NEW" }));
    await flush();
    expect(container.querySelector('[data-testid="lgc-term-read"]')).toBeNull();
    expect(container.querySelector('[data-testid="lgc-cand-detail"]')).not.toBeNull();
    // 용어 대상이 없고 등록 용어만 있으면 첫 용어를 바로 보인다
    searchRows = [];
    await click("조회", container);
    expect(container.querySelector('[data-testid="lgc-term-read"]')?.textContent).toContain("동기화");
    // 등록 용어가 목록·오른쪽에 보이면 위쪽 안내는 없다
    keywordInfo = { word: "동기화", verdict: "TERM", terms: [{ termId: 8494, termName: "동기화", abbr: "SYNC", sameBy: "NAME", systems: ["MES 1차"] }] };
    await click("조회", container);
    expect(container.querySelector('[data-testid="lgc-term-read"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="lgc-cand-keyword"]')).toBeNull();
    expect(container.querySelector('[data-testid="lgc-cand-missing"]')).toBeNull();
  });

  it("낱말 찾기 — 어디에도 없는 낱말은 등록이 필요하다고 알리고 [용어 대상에 넣기] 로 넣는다", async () => {
    await render();
    keywordInfo = { word: "곡률", verdict: "NEW", parts: [{ part: "곡률", kind: "NEW" }] };
    searchCounts = { ALL: 0 };
    await typeInto(container.querySelector('[aria-label="낱말 찾기"]') as HTMLInputElement, "곡률");
    await click("조회", container);
    expect(container.querySelector('[data-testid="lgc-cand-keyword"]')?.textContent).toContain("등록되지 않은 낱말입니다.");
    searchRows = [...ROWS, { candId: 9, word: "곡률", stat: "NEW" }];
    keywordInfo = { word: "곡률", verdict: "CAND", candId: 9, candStat: "NEW" };
    await click("용어 대상에 넣기");
    expect(last("candAdd")).toEqual({ words: ["곡률"] });
    expect(last("candView")).toEqual({ candId: 9 });
    expect(container.querySelector('[data-testid="lgc-cand-keyword"]')).toBeNull();
  });

  it("모르는 낱말 모으기 — done 까지 candCollect(첫 호출만 restart)", async () => {
    collectReplies = [{ processed: 500, remaining: 10, added: 4 }, { processed: 10, remaining: 0, done: true, added: 1 }];
    await render();
    await click("모르는 낱말 모으기");
    for (let i = 0; i < 3; i += 1) await flush();
    const collects = calls.filter((c) => c.action === "candCollect").map((c) => c.params);
    expect(collects).toEqual([
      { chunkSize: 500, restart: true },
      { chunkSize: 500, restart: false },
    ]);
    expect(visibleText(document.body)).toContain("새 용어 대상 5");
  });

  it("추천 합성어 — 찾기 결과를 시안 열로, 직접 추가는 compoundAdd", async () => {
    await render();
    await click("추천 찾기 실행");
    expect(last("compoundSuggest")).toEqual({ minRatio: 0.7 });
    expect((mocks.grids.candCompound.data as Record<string, unknown>[])[0]).toMatchObject({
      word: "매수",
      legacyGroup: "SHT_CNT — 120행 중 93행(78%)",
      suggest: "매수 = 시트(SHT) + 수(CNT) → SHT_CNT",
    });
    await act(async () => {
      (mocks.grids.candCompound.onRowDoubleClick as (r: Record<string, unknown>) => void)((mocks.grids.candCompound.data as Record<string, unknown>[])[0]);
    });
    await flush();
    expect((document.querySelector('[aria-label="합성어 약어 묶음"]') as HTMLInputElement).value).toBe("SHT_CNT");
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find((d) => d.textContent?.includes("합성어 직접 추가"))!;
    await click("추가", dlg);
    expect(last("compoundAdd")).toEqual({ termName: "매수", abbrGroup: "SHT_CNT" });
  });
});
