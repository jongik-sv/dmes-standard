/** @vitest-environment happy-dom */

// D-172 합성어 — 용어 관리 화면의 「구성 용어」 칩·[찾기]·[추가]·자동 약어·구성 후보·동음이의어 의미 선택·같은 구성 합성어,
// 목록 「구성」 칸, 저장 때 약어 변경 영향 확인(결정 14), 서버 거부 문구 표시를 본다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { screenMessages } from "@dk-oasis/shared/screen-ops";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
}));

// 그리드는 그리지 않고 rowKey 별로 props 만 잡는다(목록 termId · 추천 recoKey).
vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      mocks.grids[String(props.rowKey)] = props;
      return null;
    },
  };
});

import TermMngPage from "../../../pages/dma/termMng/page";

import {
  RBAC_STORE_KEY,
  answerConfirm,
  confirmBox,
  findButton,
  flush,
  installDomStorage,
  jsonResponse,
  selectValue,
  typeInto,
  visibleText,
} from "../../dme/helpers/render";
import { clearToasts } from "../../helpers/toasts";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

type Params = Record<string, unknown>;
let saveParams: Params[] = [];
let compareParams: Params[] = [];
let searchCalls = 0;
let compoundResult: Record<string, unknown> | null = null;
let saveReply: (p: Params) => { ok: boolean; result?: unknown; message?: string } = () => ({ ok: true, result: { termId: 1, warnings: [] } });
let deleteReply: { ok: boolean; message?: string } = { ok: true };

const ref = (termId: number, termName: string, engAbbr: string, engName: string, extra: Params = {}) => ({
  termId, termName, senseNo: 1, engName, engAbbr, compound: false, homonym: false, ...extra,
});
const CUS = ref(1, "고객", "CUS", "Customer");
const CMP = ref(2, "업체", "CMP", "Company");
const WK1 = ref(10, "작업", "WK", "Work", { homonym: true });
const WK2 = { ...ref(11, "작업", "OPR", "Operation", { homonym: true }), senseNo: 2 };
const UID = ref(20, "사번", "UID", "User ID");

const row = (r: ReturnType<typeof ref>, extra: Params = {}) => ({
  termId: r.termId, termName: r.termName, senseNo: r.senseNo, definition: `${r.termName} 정의`, context: null, engName: r.engName,
  engAbbr: r.engAbbr, synonyms: [], aliases: [], systems: [], stdBasis: null, partIds: [], parts: [], homonym: r.homonym, ...extra,
});
const TERMS = [
  row(CUS),
  row(CMP),
  row(ref(30, "고객사", "CUS_CMP", "Customer Company"), { partIds: [1, 2], parts: [CUS, CMP] }),
  row(WK1),
  row(WK2),
  row(UID),
];

/** 상세 표에서 머리글이 `label` 로 시작하는 줄. */
function detailRow(label: string): HTMLTableRowElement {
  const th = Array.from(container.querySelectorAll("th")).find((x) => x.textContent?.trim().startsWith(label));
  const tr = th?.closest("tr");
  expect(tr, `줄 ${label}`).toBeTruthy();
  return tr as HTMLTableRowElement;
}

/** 상세 표에서 머리글이 `label` 로 시작하는 줄의 첫 입력 칸. */
function detailInput(label: string): HTMLInputElement {
  const input = detailRow(label).querySelector("input, textarea");
  expect(input, `입력 ${label}`).toBeTruthy();
  return input as HTMLInputElement;
}

function byTestId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = container.querySelector(`[data-testid="${id}"]`);
  expect(el, id).toBeTruthy();
  return el as T;
}

/** Input 래퍼 — testid 가 input 에 붙지 않았으면 안쪽 input 을 찾는다. */
function inputOf(id: string): HTMLInputElement {
  const el = byTestId(id);
  return (el.matches("input") ? el : el.querySelector("input")) as HTMLInputElement;
}

/** NativeSelect 래퍼 — testid 가 select 에 붙지 않았으면 안쪽 select 를 찾는다. */
function selectOf(id: string): HTMLSelectElement {
  const el = byTestId(id);
  return (el.matches("select") ? el : el.querySelector("select")) as HTMLSelectElement;
}

async function click(el: Element | null) {
  expect(el).toBeTruthy();
  await act(async () => (el as HTMLElement).click());
  await flush();
  await flush();
}

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(TermMngPage)));
  });
  await flush();
  await flush();
}

async function pressHeader(label: string) {
  await act(async () => findButton(container.querySelector(".page-layout__header-buttons")!, label).click());
  await flush();
  await flush();
}

async function openRow(termId: number) {
  await act(async () => {
    (mocks.grids.termId!.onRowClick as (r: Params) => void)({ termId });
  });
  await flush();
}

/** 추천 디바운스(300ms)가 지나 응답이 들어올 때까지 기다린다. */
async function waitRecommend() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 400));
  });
  await flush();
}

/** [찾기]·[추가] 로 구성 용어 하나를 넣는다(찾기 결과 첫 줄, 또는 value). */
async function addPart(keyword: string, value?: string) {
  await typeInto(inputOf("term-part-keyword"), keyword);
  await click(byTestId("term-part-search"));
  if (value) await selectValue(selectOf("term-part-found"), value);
  await click(byTestId("term-part-add"));
}

/** 칩 이름들(◀·▶·× 단추 글자 없이). */
function chipNames(): string[] {
  return Array.from(container.querySelectorAll('[data-testid^="term-part-"]'))
    .filter((el) => /^term-part-\d+$/.test(el.getAttribute("data-testid") ?? ""))
    .map((el) => visibleText(el).replace(/\s+/g, " ").trim());
}

async function newTerm(name: string) {
  await pressHeader("등록");
  await typeInto(detailInput("표기"), name);
}

async function fillRequired() {
  await typeInto(detailInput("의미 번호"), "1");
  await typeInto(detailInput("정의"), "시험 정의");
}

describe("TermMngPage 합성어(D-172)", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    saveParams = [];
    compareParams = [];
    searchCalls = 0;
    compoundResult = null;
    saveReply = () => ({ ok: true, result: { termId: 1, warnings: [] } });
    deleteReply = { ok: true };
    clearToasts();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const params = ((JSON.parse(String(init?.body ?? "{}")) as { params?: Params }).params ?? {}) as Params;
      if (url.includes("/oasis/termMng/search")) {
        searchCalls += 1;
        const k = String(params.keyword ?? "");
        const list = k ? TERMS.filter((t) => t.termName.includes(k)) : TERMS;
        return jsonResponse({ data: { result: { list } }, meta: { success: true } });
      }
      if (url.includes("/oasis/termMng/compare")) {
        compareParams.push(params);
        return jsonResponse({
          data: { result: { candidates: [], stage2Enabled: false, ...(params.withCompound ? { compound: compoundResult } : {}) } },
          meta: { success: true },
        });
      }
      if (url.includes("/oasis/termMng/save")) {
        saveParams.push(params);
        const r = saveReply(params);
        return jsonResponse(r.ok ? { data: { result: r.result }, meta: { success: true } } : { meta: { success: false, message: r.message } });
      }
      if (url.includes("/oasis/termMng/delete")) {
        return jsonResponse(
          deleteReply.ok ? { data: { result: { cntMerge: 1 } }, meta: { success: true } } : { meta: { success: false, message: deleteReply.message } },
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

  it("목록 「구성」 칸에 구성 용어를 잇고, 합성어를 열면 칩과 자동 약어(고칠 수 없음)를 보이며 합성어 확인을 함께 묻는다", async () => {
    compoundResult = {
      suggestions: [],
      derivedAbbr: "CUS_CMP",
      // 고치는 용어면 같은 구성 합성어 안내만 하고 [별칭으로 등록] 은 없다.
      sameCompound: { ...ref(31, "고객업체", "CUS_CMP", ""), compound: true },
      problems: [],
    };
    await render();
    await pressHeader("조회");
    const rows = mocks.grids.termId!.data as Params[];
    expect(rows.find((r) => r.termId === 30)!.partsText).toBe("고객 + 업체");
    expect(rows.find((r) => r.termId === 1)!.partsText).toBe("");
    const listColumns = (mocks.grids.termId!.columns as { key: string; header: string }[]).map((c) => c.key);
    expect(listColumns.indexOf("partsText")).toBe(listColumns.indexOf("engAbbr") + 1);

    await openRow(30);
    expect(chipNames()).toEqual(["고객 CUS", "업체 CMP"]);
    const abbr = detailInput("영문 약어");
    expect(abbr.value).toBe("CUS_CMP");
    expect(abbr.readOnly).toBe(true);
    expect(visibleText(detailRow("영문 약어"))).toContain("구성 용어 약어를 _ 로 이어 자동으로 만듭니다.");

    await waitRecommend();
    expect(compareParams.at(-1)).toMatchObject({ termId: 30, withCompound: true, engAbbr: "CUS_CMP", partIds: "1,2" });
    expect(visibleText(container)).toContain("구성이 같은 합성어 「고객업체」(CUS_CMP)이(가) 이미 있습니다.");
    expect(container.querySelector('[data-testid="term-parts-same-register"]')).toBeNull();
  });

  it("[찾기]·[추가] 로 구성 용어를 넣으면 영문명을 채우고 약어를 잇는다. 순서를 바꾸고 빼면 다시 계산하고, 저장에 partIds 를 싣는다", async () => {
    await render();
    await pressHeader("조회");
    await newTerm("작업자사번");

    await typeInto(inputOf("term-part-keyword"), "작업");
    await click(byTestId("term-part-search"));
    const options = Array.from(selectOf("term-part-found").options).map((o) => o.textContent);
    expect(options).toEqual(["작업 1 (WK)", "작업 2 (OPR)"]);
    await click(byTestId("term-part-add"));
    await addPart("사번");

    expect(chipNames()).toEqual(["작업 1 WK", "사번 UID"]);
    expect(detailInput("영문 약어").value).toBe("WK_UID");
    expect(detailInput("영문 약어").readOnly).toBe(true);
    expect(detailInput("영문명").value).toBe("Work User ID");

    await click(container.querySelector('[aria-label="「작업 1」 뒤로"]'));
    expect(chipNames()).toEqual(["사번 UID", "작업 1 WK"]);
    expect(detailInput("영문 약어").value).toBe("UID_WK");
    // 구성으로 채운 영문명은 구성을 따라 바뀐다.
    expect(detailInput("영문명").value).toBe("User ID Work");

    await typeInto(detailInput("영문명"), "Worker Number");
    await addPart("고객");
    expect(detailInput("영문명").value).toBe("Worker Number"); // 사람이 고친 영문명은 그대로
    await click(container.querySelector('[aria-label="「고객」 빼기"]'));
    expect(chipNames()).toEqual(["사번 UID", "작업 1 WK"]);

    await waitRecommend();
    expect(compareParams.at(-1)).toMatchObject({ withCompound: true, partIds: "20,10" });

    await fillRequired();
    await pressHeader("저장");
    expect(saveParams).toHaveLength(1);
    expect(saveParams[0]).toMatchObject({ termName: "작업자사번", partIds: "20,10", engName: "Worker Number" });
    expect(saveParams[0]).not.toHaveProperty("impactConfirmed");
  });

  it("단일어 약어에 _ 를 넣으면 안내하고, 구성 용어를 모두 빼면 원래 약어 칸으로 돌아간다", async () => {
    await render();
    await pressHeader("조회");
    await newTerm("고객업체");
    const warning = "단일어 약어에는 _ 를 넣지 않습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.";
    await typeInto(detailInput("영문 약어"), "CUS_CMP");
    expect(visibleText(detailRow("영문 약어"))).toContain(warning);
    await typeInto(detailInput("영문 약어"), "CUSCMP");
    expect(visibleText(detailRow("영문 약어"))).not.toContain(warning);

    await addPart("고객");
    expect(detailInput("영문 약어").value).toBe("CUS");
    expect(detailInput("영문 약어").readOnly).toBe(true);
    await click(container.querySelector('[aria-label="「고객」 빼기"]'));
    expect(detailInput("영문 약어").readOnly).toBe(false);
    expect(detailInput("영문 약어").value).toBe("CUSCMP");
  });

  it("구성 후보 [이 구성 사용] — 동음이의어 조각은 의미를 고르기 전에는 저장을 막고, 고르면 그 용어로 저장한다", async () => {
    compoundResult = {
      suggestions: [
        {
          source: "NAME",
          parts: [
            { termId: null, termName: "작업", senseNo: null, engName: null, engAbbr: null, compound: false, homonym: true, surface: "작업", candidates: [WK1, WK2] },
            { ...UID, surface: "사번" },
          ],
          abbr: null,
          sameAsAbbr: false,
        },
      ],
      derivedAbbr: null,
      sameCompound: null,
      problems: [],
    };
    await render();
    await pressHeader("조회");
    await newTerm("작업사번");
    await waitRecommend();

    const suggestion = visibleText(detailRow("구성 후보"));
    expect(suggestion).toContain("이름에서");
    expect(suggestion).toContain("작업 + 사번 (의미 선택 필요)");
    await click(byTestId("term-compound-use-0"));

    const sense = selectOf("term-part-sense-0");
    expect(Array.from(sense.options).map((o) => o.textContent)).toEqual(["작업 의미 선택", "작업 1 (WK)", "작업 2 (OPR)"]);
    expect(visibleText(container)).toContain("동음이의어 「작업」의 의미를 선택하세요.");
    expect(visibleText(detailRow("구성 후보"))).toContain("사용 중");

    await fillRequired();
    await pressHeader("저장");
    expect(saveParams).toHaveLength(0);
    expect(visibleText(document.body)).toContain("동음이의어 「작업」의 의미를 선택하세요.");

    await selectValue(sense, "11");
    expect(chipNames()).toEqual(["작업 2 OPR", "사번 UID"]);
    expect(detailInput("영문 약어").value).toBe("OPR_UID");
    expect(detailInput("영문명").value).toBe("Operation User ID");
    await pressHeader("저장");
    expect(saveParams).toHaveLength(1);
    expect(saveParams[0]!.partIds).toBe("11,20");
  });

  it("서버 확인 문제를 보이고, 새 용어면 같은 구성 합성어의 별칭으로 등록할 수 있다", async () => {
    compoundResult = {
      suggestions: [],
      derivedAbbr: "CUS_CMP",
      sameCompound: { ...ref(30, "고객사", "CUS_CMP", "Customer Company"), compound: true },
      problems: ["구성 용어는 2개 이상이어야 합니다."],
    };
    saveReply = () => ({ ok: true, result: { termId: 30, warnings: [], synonymWarnings: [] } });
    await render();
    await pressHeader("조회");
    await newTerm("고객업체");
    await addPart("고객", "1");
    await addPart("업체");
    await waitRecommend();

    expect(visibleText(byTestId("term-parts-problems"))).toBe("구성 용어는 2개 이상이어야 합니다.");
    expect(visibleText(byTestId("term-parts-same"))).toContain("구성이 같은 합성어 「고객사」(CUS_CMP)이(가) 이미 있습니다.");
    const register = byTestId<HTMLButtonElement>("term-parts-same-register");
    expect(register.textContent).toBe("별칭으로 등록");
    const searches = searchCalls;
    await click(register);
    expect(saveParams).toEqual([{ aliasOf: 30, termName: "고객업체" }]);
    expect(searchCalls).toBe(searches + 1);
    expect(document.body.textContent).toContain("「고객업체」을(를) 용어 「고객사」의 별칭으로 추가했습니다");
  });

  it("약어를 바꿔 합성어·컬럼에 영향이 있으면 목록을 보이고 묻는다 — [취소] 는 저장하지 않고, [확인] 이면 확인 표시로 다시 보내 알린다", async () => {
    saveReply = (p) =>
      p.impactConfirmed
        ? { ok: true, result: { termId: 1, warnings: ["COMPOUND_ABBR_CHANGED", "COLUMNS_RENAMED"], saved: true } }
        : {
            ok: true,
            result: {
              termId: 1,
              warnings: [],
              saved: false,
              impact: {
                compounds: [{ termId: 30, termName: "고객사", senseNo: 1, oldAbbr: "CUS_CMP", newAbbr: "CUST_CMP" }],
                columns: [
                  { columnId: 5, columnName: "고객사 코드", physName: "CUS_CMP_CD", newColumnName: "고객사 코드", newPhysName: "CUST_CMP_CD" },
                ],
                columnTotal: 3,
                columnLimit: 200,
                autoFail: [{ columnId: 6, columnName: "고객 번호", physName: "CS_NO", reason: "물리명이 용어 약어로 다시 만든 값(CUS_NO)과 다릅니다" }],
                autoFailTotal: 1,
                followUps: [{ kind: "LAYOUT", targetId: "7", targetName: "고객 전문", vers: ["1.000"], physNames: ["CUS_CMP_CD"] }],
                followUpTotal: 1,
              },
            },
          };
    await render();
    await pressHeader("조회");
    await openRow(1);
    await typeInto(detailInput("영문 약어"), "CUST");
    const searches = searchCalls;

    await pressHeader("저장");
    const head = "저장하면 이 용어를 쓰는 합성어 약어도 함께 바뀝니다.";
    const box = confirmBox(head);
    expect(box).toBeTruthy();
    const text = box!.textContent ?? "";
    expect(text).toContain("- 고객사: CUS_CMP → CUST_CMP");
    expect(text).toContain("- 고객사 코드 (CUS_CMP_CD) → 고객사 코드 (CUST_CMP_CD)");
    expect(text).toContain("- 그 밖에 2건");
    expect(text).toContain("- 고객 번호 (CS_NO): 물리명이 용어 약어로 다시 만든 값(CUS_NO)과 다릅니다");
    expect(text).toContain("- 전문 「고객 전문」 v1.000: CUS_CMP_CD");
    await answerConfirm(head, false);
    expect(saveParams).toHaveLength(1);
    expect(searchCalls).toBe(searches);
    expect(detailInput("영문 약어").value).toBe("CUST");

    await pressHeader("저장");
    await answerConfirm(head, true);
    expect(saveParams).toHaveLength(3);
    expect(saveParams[1]).not.toHaveProperty("impactConfirmed");
    expect(saveParams[2]).toMatchObject({ termId: 1, engAbbr: "CUST", impactConfirmed: true });
    expect(searchCalls).toBe(searches + 1);
    expect(document.body.textContent).toContain("이 용어를 쓰는 합성어 약어도 함께 바꿨습니다. 이 용어를 쓰는 사전 컬럼 이름도 함께 바꿨습니다.");
    expect(container.querySelector('[role="alert"]')?.textContent ?? "").not.toContain("COMPOUND_ABBR_CHANGED");
    expect(container.querySelector('[role="alert"]')?.textContent ?? "").not.toContain("COLUMNS_RENAMED");
  });

  // 2026-12-17 사용자 결정 — AI 도우미가 채팅에서 확인받은 [저장] 이어도 영향 목록은 사람이 직접 보고 답한다.
  it("AI 가 확인받은 [저장] 이어도 영향 확인 창은 대신 답하지 않고 사람이 답할 때까지 기다린다", async () => {
    saveReply = (p) =>
      p.impactConfirmed
        ? { ok: true, result: { termId: 1, warnings: [], saved: true } }
        : {
            ok: true,
            result: {
              termId: 1, warnings: [], saved: false,
              impact: { compounds: [{ termId: 30, termName: "고객사", senseNo: 1, oldAbbr: "CUS_CMP", newAbbr: "CUST_CMP" }], columns: [], columnTotal: 0 },
            },
          };
    await render();
    await pressHeader("조회");
    await openRow(1);
    await typeInto(detailInput("영문 약어"), "CUST");

    // AI 가 채팅에서 확인받은 단추를 누르는 중 — 공통 확인 창(useConfirm)이면 버스가 첫 창에 대신 [확인] 한다.
    const listener = screenMessages.listen({ confirm: true, until: Date.now() + 60_000, stillValid: () => true });
    try {
      await pressHeader("저장");
      await flush();
      await flush();
      const head = "저장하면 이 용어를 쓰는 합성어 약어도 함께 바뀝니다.";
      expect(confirmBox(head)).toBeTruthy();
      expect(saveParams).toHaveLength(1);
      expect(listener.take().some((m) => m.answered === "yes")).toBe(false);
      await answerConfirm(head, true);
      expect(saveParams).toHaveLength(2);
      expect(saveParams[1]).toMatchObject({ impactConfirmed: true });
    } finally {
      listener.stop();
    }
  });

  // 합성어 확인은 서버가 사전 전체를 읽는다 — 구성 용어가 있거나 약어가 비었거나 _ 가 있을 때만 묻는다.
  it("평범한 단일어 약어면 합성어 확인을 묻지 않고 구성 후보를 숨기며, 약어를 더 고쳐도 다시 묻지 않는다", async () => {
    compoundResult = {
      suggestions: [{ source: "NAME", parts: [{ ...CUS, surface: "고객" }, { ...CMP, surface: "사" }], abbr: "CUS_CMP", sameAsAbbr: false }],
      derivedAbbr: null,
      sameCompound: null,
      problems: [],
    };
    await render();
    await pressHeader("조회");

    // 단일어 기존 용어(고객 CUS) — 합성어 확인 없이 추천만 묻는다.
    await openRow(1);
    await waitRecommend();
    expect(compareParams.at(-1)).toMatchObject({ termId: 1, termName: "고객" });
    expect(compareParams.at(-1)).not.toHaveProperty("withCompound");
    expect(compareParams.at(-1)).not.toHaveProperty("engAbbr");
    expect(compareParams.at(-1)).not.toHaveProperty("partIds");

    // 새 용어 — 약어가 비었으면 이름으로 구성 후보를 찾는다.
    await newTerm("고객사");
    await waitRecommend();
    expect(compareParams.at(-1)).toMatchObject({ withCompound: true, engAbbr: "", partIds: "" });
    expect(visibleText(detailRow("구성 후보"))).toContain("고객 + 업체 → CUS_CMP");

    // 평범한 약어를 넣으면 구성 후보를 바로 숨기고, 다음 추천은 합성어 확인 없이 묻는다.
    await typeInto(detailInput("영문 약어"), "CUS");
    expect(Array.from(container.querySelectorAll("th")).some((th) => th.textContent?.includes("구성 후보"))).toBe(false);
    await waitRecommend();
    expect(compareParams.at(-1)).not.toHaveProperty("withCompound");
    const calls = compareParams.length;
    await typeInto(detailInput("영문 약어"), "CUSX");
    await waitRecommend();
    expect(compareParams).toHaveLength(calls);

    // _ 를 넣으면 다시 묻는다(옛 약어로 구성 후보 찾기).
    await typeInto(detailInput("영문 약어"), "CUS_CMP");
    await waitRecommend();
    expect(compareParams).toHaveLength(calls + 1);
    expect(compareParams.at(-1)).toMatchObject({ withCompound: true, engAbbr: "CUS_CMP", partIds: "" });
    expect(visibleText(detailRow("구성 후보"))).toContain("고객 + 업체 → CUS_CMP");
  });

  it("서버가 거부한 저장·삭제 문구를 그대로 보인다", async () => {
    const singleAbbr = "단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.";
    saveReply = () => ({ ok: false, message: singleAbbr });
    const inUse = "「고객」은(는) 합성어 「고객사」의 구성 용어라 삭제할 수 없습니다. 합성어에서 먼저 빼세요.";
    deleteReply = { ok: false, message: inUse };
    await render();
    await pressHeader("조회");
    await openRow(1);
    await typeInto(detailInput("영문 약어"), "CU_S");
    await pressHeader("저장");
    expect(visibleText(document.body)).toContain(singleAbbr);

    await pressHeader("삭제");
    expect(visibleText(document.body)).toContain(inUse);
  });
});
