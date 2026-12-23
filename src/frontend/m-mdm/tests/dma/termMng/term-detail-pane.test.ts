/** @vitest-environment happy-dom */

// termMng 상세 폼 분리(Screen-Performance-Guide R12, F4) — 입력 state 가 TermDetailPane 안으로 옮겨진 뒤에도 저장 본문·행 전환
// 초기화가 그대로이고, 입력 한 글자마다 화면 루트와 추천 그리드 열 정의가 바뀌지 않는지 본다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({
  grids: {} as Record<string, Record<string, unknown>>,
  layoutRenders: 0,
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

// 화면 루트가 다시 그려지면 MdmPageLayout 도 다시 불린다 — 그 횟수로 루트 재렌더를 센다.
vi.mock("@/shell", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/shell")>();
  return {
    ...actual,
    MdmPageLayout: (props: Parameters<typeof actual.MdmPageLayout>[0]) => {
      mocks.layoutRenders += 1;
      return createElement(actual.MdmPageLayout, props);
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
  typeInto,
} from "../../dme/helpers/render";
import { clearToasts } from "../../helpers/toasts";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
let saveBodies: string[] = [];
let candidates: unknown[] = [];
let stage2Enabled = false;
let saveResult: Record<string, unknown> = { termId: 7, warnings: [] };
let searchCalls = 0;
let compareCalls = 0;

const TERMS = [
  { termId: 7, termName: "코일", senseNo: 1, definition: "강판 말이", context: null, engName: "Coil", engAbbr: "COIL",
    synonyms: [], aliases: [], systems: [], stdBasis: null },
  { termId: 8, termName: "강종", senseNo: 1, definition: "강의 종류", context: "제강", engName: "Steel Grade", engAbbr: "STL_GRD",
    synonyms: [], aliases: [], systems: ["MES"], stdBasis: null },
];

/** 상세 표에서 머리글이 `label` 로 시작하는 줄의 입력 칸. */
function detailInput(label: string): HTMLInputElement {
  const th = Array.from(container.querySelectorAll("th")).find((x) => x.textContent?.trim().startsWith(label));
  const input = th?.closest("tr")?.querySelector("input, textarea");
  expect(input, `입력 ${label}`).toBeTruthy();
  return input as HTMLInputElement;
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
    (mocks.grids.termId!.onRowClick as (row: Record<string, unknown>) => void)({ termId });
  });
  await flush();
}

describe("TermMngPage 상세 폼 분리(R12)", () => {
  beforeEach(() => {
    installDomStorage();
    mocks.grids = {};
    mocks.layoutRenders = 0;
    saveBodies = [];
    candidates = [];
    stage2Enabled = false;
    saveResult = { termId: 7, warnings: [] };
    searchCalls = 0;
    compareCalls = 0;
    clearToasts();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/oasis/termMng/search")) {
        searchCalls += 1;
        return jsonResponse({ data: { result: { list: TERMS } }, meta: { success: true } });
      }
      if (url.includes("/oasis/termMng/compare")) {
        compareCalls += 1;
        return jsonResponse({ data: { result: { candidates, stage2Enabled } }, meta: { success: true } });
      }
      if (url.includes("/oasis/termMng/save")) {
        saveBodies.push(String(init?.body ?? ""));
        return jsonResponse({ data: { result: saveResult }, meta: { success: true } });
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

  it("상세 칸을 입력해도 화면 루트도 추천 그리드 열 정의도 바뀌지 않는다", async () => {
    await render();
    await pressHeader("조회");
    await openRow(7);
    expect(detailInput("표기").value).toBe("코일");

    const before = mocks.layoutRenders;
    const recoColumns = mocks.grids.recoKey!.columns;
    const text = "제강";
    for (let i = 1; i <= text.length; i += 1) await typeInto(detailInput("맥락"), text.slice(0, i));
    expect(detailInput("맥락").value).toBe("제강");
    expect(mocks.layoutRenders).toBe(before);
    expect(mocks.grids.recoKey!.columns).toBe(recoColumns);
  });

  it("입력한 값이 저장 요청 본문에 실린다", async () => {
    await render();
    await pressHeader("조회");
    await openRow(7);
    await typeInto(detailInput("맥락"), "압연");
    await pressHeader("저장");
    expect(saveBodies).toHaveLength(1);
    expect(saveBodies[0]).toContain("압연");
    expect(saveBodies[0]).toContain("코일");
  });

  it("다른 행을 열면 고친 입력은 버리고 그 행 값으로 채운다", async () => {
    await render();
    await pressHeader("조회");
    await openRow(7);
    await typeInto(detailInput("맥락"), "고친 값");
    await openRow(8);
    expect(detailInput("표기").value).toBe("강종");
    expect(detailInput("맥락").value).toBe("제강");
  });

  it("[조회] 를 다시 누르면 상세를 비우고 [저장] 을 막는다", async () => {
    await render();
    await pressHeader("조회");
    await openRow(7);
    expect(findButton(container.querySelector(".page-layout__header-buttons")!, "저장").disabled).toBe(false);
    await pressHeader("조회");
    expect(detailInput("표기").value).toBe("");
    expect(detailInput("표기").disabled).toBe(true);
    expect(findButton(container.querySelector(".page-layout__header-buttons")!, "저장").disabled).toBe(true);
  });

  it("추천 후보를 동의어로 확정하고, 행을 바꿔도 새 추천이 올 때까지 후보를 둔다", async () => {
    candidates = [{ stage: "1", termId: 9, termName: "코일재", engName: "Coil Material", systems: ["ERP"], score: 0.9 }];
    await render();
    await pressHeader("조회");
    await openRow(7);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400)); // 추천 디바운스 300ms
    });
    await flush();
    const reco = () => mocks.grids.recoKey!;
    expect((reco().data as unknown[]).length).toBe(1);

    const confirmCol = (reco().columns as { key: string; render: (v: unknown, r: Record<string, unknown>) => { props: { onClick: () => void; disabled: boolean } } }[])
      .find((c) => c.key === "confirm")!;
    const button = confirmCol.render(undefined, (reco().data as Record<string, unknown>[])[0]!);
    expect(button.props.disabled).toBe(false);
    await act(async () => button.props.onClick());
    expect(detailInput("동의어").value).toBe("코일재(ERP)");

    candidates = [];
    await openRow(8);
    expect((reco().data as unknown[]).length).toBe(1);
    await pressHeader("조회");
    expect((reco().data as unknown[]).length).toBe(0);
  });

  /** 추천 디바운스(300ms)가 지나 후보가 들어올 때까지 기다린다. */
  async function waitRecommend() {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 400));
    });
    await flush();
  }

  type RenderedButton = { props: { onClick: () => void; disabled: boolean; aiPress: string; children: unknown; "data-testid": string } };
  function rowButton(index = 0): RenderedButton {
    const reco = mocks.grids.recoKey!;
    const col = (reco.columns as { key: string; render: (v: unknown, r: Record<string, unknown>) => RenderedButton }[])
      .find((c) => c.key === "confirm")!;
    return col.render(undefined, (reco.data as Record<string, unknown>[])[index]!);
  }

  // 2026-12-17 결정 8 — 새 용어 쓰는 중이면 [별칭으로 등록]: 새 용어는 만들지 않고 입력한 표기를 후보 용어의 별칭으로 저장한다.
  it("새 용어의 추천 행 [별칭으로 등록] 은 그 용어에 별칭만 저장하고, 목록을 다시 조회해 폼을 비우고 알린다", async () => {
    stage2Enabled = true;
    candidates = [{ stage: "2", termId: 30, termName: "근로자", senseNo: 1, engName: "Worker", systems: [], score: 0.87 }];
    saveResult = { termId: 30, warnings: [], synonymWarnings: [] };
    await render();
    await pressHeader("조회");
    await pressHeader("등록");
    await typeInto(detailInput("표기"), "작업자");
    await waitRecommend();

    const button = rowButton();
    expect(button.props.children).toBe("별칭으로 등록");
    expect(button.props["data-testid"]).toBe("reco-register-2-30");
    expect(button.props.aiPress).toBe("confirm"); // 저장이라 AI 도우미는 채팅 확인 뒤 누른다
    expect(button.props.disabled).toBe(false);

    const searchesBefore = searchCalls;
    await act(async () => button.props.onClick());
    await flush();
    await flush();

    expect(saveBodies).toHaveLength(1);
    expect(JSON.parse(saveBodies[0]!).params).toEqual({ aliasOf: 30, termName: "작업자" });
    expect(searchCalls).toBe(searchesBefore + 1);
    expect(detailInput("표기").value).toBe("");
    expect(detailInput("표기").disabled).toBe(true);
    expect(document.body.textContent).toContain("「작업자」을(를) 용어 「근로자」의 별칭으로 추가했습니다");
  });

  it("기존 용어를 고칠 때는 추천 행 단추가 종전 [동의어로 확정] 이다", async () => {
    candidates = [{ stage: "1", termId: 9, termName: "코일재", engName: null, systems: [], score: 0.9 }];
    await render();
    await pressHeader("조회");
    await openRow(7);
    await waitRecommend();
    expect(rowButton().props.children).toBe("동의어로 확정");
    expect(rowButton().props.aiPress).toBe("direct");
  });

  // 결정 6 — 2차 점수 0.80 미만 행은 흐리게(표시만), 정의만 고쳐서는 추천을 다시 묻지 않는다(결정 7).
  it("2차 0.80 미만 행에 흐림 클래스를 달고, 정의만 고치면 추천을 다시 부르지 않는다", async () => {
    stage2Enabled = true;
    candidates = [
      { stage: "2", termId: 31, termName: "구분", engName: null, systems: [], score: 0.86 },
      { stage: "2", termId: 32, termName: "부류", engName: null, systems: [], score: 0.62 },
    ];
    await render();
    await pressHeader("조회");
    await pressHeader("등록");
    await typeInto(detailInput("표기"), "유형");
    await waitRecommend();

    const reco = mocks.grids.recoKey!;
    const rowClass = reco.getRowClassExtra as (r: Record<string, unknown>) => string | undefined;
    const rows = reco.data as Record<string, unknown>[];
    expect(rows.map((r) => rowClass(r))).toEqual([undefined, "term-reco-weak"]);

    const calls = compareCalls;
    await typeInto(detailInput("정의"), "같은 성질의 묶음");
    await waitRecommend();
    expect(compareCalls).toBe(calls);
  });

  // 결정 6 — 새 용어 저장 전, 같은 이름(1차 정확 일치)이나 2차 0.85 이상 후보가 있으면 한 번 묻는다.
  it("새 용어 저장 때 비슷한 용어가 있으면 묻고, [취소] 면 저장하지 않고 [확인] 이면 저장한다", async () => {
    stage2Enabled = true;
    candidates = [{ stage: "2", termId: 30, termName: "근로자", engName: "Worker", systems: [], score: 0.87 }];
    await render();
    await pressHeader("조회");
    await pressHeader("등록");
    await typeInto(detailInput("표기"), "작업자");
    await typeInto(detailInput("의미 번호"), "1");
    await typeInto(detailInput("정의"), "작업하는 사람");

    await pressHeader("저장");
    const text = "비슷한 용어 「근로자」(0.87)이(가) 있습니다. 그래도 새 용어로 등록할까요?";
    expect(confirmBox(text)).toBeTruthy();
    await answerConfirm(text, false);
    expect(saveBodies).toHaveLength(0);
    expect(detailInput("표기").value).toBe("작업자");

    await pressHeader("저장");
    await answerConfirm(text, true);
    expect(saveBodies).toHaveLength(1);
    expect(JSON.parse(saveBodies[0]!).params.termName).toBe("작업자");
  });

  it("비슷한 용어가 없거나 고치는 저장이면 묻지 않고, 저장 응답의 동의어 겹침 경고를 보인다", async () => {
    stage2Enabled = true;
    candidates = [{ stage: "2", termId: 33, termName: "종류", engName: null, systems: [], score: 0.8 }];
    saveResult = {
      termId: 40,
      warnings: ["SYNONYM_CLASH"],
      synonymWarnings: ["「형태」은(는) 용어 「형태」(SHP)에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요."],
    };
    await render();
    await pressHeader("조회");
    await pressHeader("등록");
    await typeInto(detailInput("표기"), "유형");
    await typeInto(detailInput("의미 번호"), "1");
    await typeInto(detailInput("정의"), "같은 성질의 묶음");
    await typeInto(detailInput("동의어"), "형태");
    await pressHeader("저장");
    await flush();

    expect(saveBodies).toHaveLength(1);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("「형태」은(는) 용어 「형태」(SHP)에도 등록되어 있습니다");

    // 고치는 저장은 1차 정확 일치 후보가 있어도 묻지 않는다.
    candidates = [{ stage: "1", termId: 8, termName: "강종", engName: null, systems: [], score: 1 }];
    await openRow(7);
    await pressHeader("저장");
    expect(saveBodies).toHaveLength(2);
  });

  // 2026-12-21 — 추천 행은 2차(의미)를 먼저, 그 아래 1차(이름)를 둔다(단계마다 점수 높은 순). 구분 칸·흐림은 그대로다.
  it("추천 그리드는 2차 행을 1차 행보다 위에 둔다", async () => {
    stage2Enabled = true;
    candidates = [
      { stage: "1", termId: 21, termName: "조정", engName: null, systems: [], score: 0.5 },
      { stage: "1", termId: 22, termName: "급여", engName: null, systems: [], score: 1 },
      { stage: "2", termId: 23, termName: "회계", engName: null, systems: [], score: 0.69 },
      { stage: "2", termId: 24, termName: "금액", engName: null, systems: [], score: 0.82 },
    ];
    await render();
    await pressHeader("조회");
    await openRow(7);
    await waitRecommend();
    const data = mocks.grids.recoKey!.data as Record<string, unknown>[];
    expect(data.map((r) => `${String(r.stageText)}:${String(r.termName)}`)).toEqual([
      "2차 의미:금액",
      "2차 의미:회계",
      "1차 이름:급여",
      "1차 이름:조정",
    ]);
    expect(data.map((r) => r.weak)).toEqual([false, true, false, false]);
  });

  // 2026-12-21 배치 — 오른쪽은 카드 하나: 폼은 내용 높이(넘치면 폼만 스크롤), 추천 그리드는 남은 높이. 고정 높이 패널을 두지 않는다.
  it("상세 폼과 추천 그리드는 한 카드 안에 있고, 폼 칸은 내용 높이·스크롤, 그리드는 남은 높이를 쓴다", async () => {
    await render();
    const form = container.querySelector<HTMLElement>('[data-testid="term-detail-form"]')!;
    expect(form).toBeTruthy();
    expect(form.style.flex).toBe("0 1 auto");
    expect(form.style.overflowY).toBe("auto");
    const card = form.closest(".content-panel")!;
    expect(card).toBeTruthy();
    // 추천 그리드는 같은 카드 안 — 카드 안에 다른 카드(고정 높이 ContentPanel)가 없다.
    const reco = Array.from(card.querySelectorAll<HTMLElement>(".grid-panel")).find((el) =>
      el.textContent?.includes("유사어 추천"),
    );
    expect(reco, "유사어 추천 GridPanel").toBeTruthy();
    expect(card.querySelector(".content-panel")).toBeNull();
    expect(reco!.style.height).toBe("");
    expect(reco!.style.minHeight).toBe("220px");
  });

  it("추천 그리드 열의 최소 폭 합은 좁은 상세 칸(450)에 들고, 머리줄 개수 칸은 짧은 라벨이다", async () => {
    await render();
    await pressHeader("조회");
    await openRow(7);
    const cols = mocks.grids.recoKey!.columns as { key: string; minWidth?: number }[];
    for (const c of cols) expect(c.minWidth, `열 ${c.key} minWidth`).toBeGreaterThan(0);
    expect(cols.reduce((sum, c) => sum + (c.minWidth ?? 0), 0)).toBeLessThanOrEqual(430);
    const stage1 = container.querySelector<HTMLInputElement>('[data-testid="reco-count-stage1"]')!;
    expect(stage1.getAttribute("aria-label")).toBe("1차 이름 추천 개수");
    expect(stage1.closest("label")!.textContent).toBe("1차");
  });
});

