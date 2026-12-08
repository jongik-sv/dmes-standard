/** @vitest-environment happy-dom */

// 컬럼 사전 [분해]·[상세에 적용]은 저장하지 않으므로 AI 도우미 단추 목록에 「바로」로 오른다(aiPress="direct").
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabPageContext } from "@dk-oasis/shared";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";

const mocks = vi.hoisted(() => ({
  tokenGrid: { current: null as Record<string, unknown> | null },
}));

// 분해 토큰 그리드(rowKey=seq)는 그리지 않는다.
vi.mock("@dk-oasis/shared/grid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dk-oasis/shared/grid")>();
  return {
    ...actual,
    AgDataGrid: (props: Record<string, unknown>) => {
      if (props.rowKey === "seq") mocks.tokenGrid.current = props;
      // 머리줄 [합치기]·[나누기] 는 그린다.
      return props.rowKey === "seq" ? ((props.titleExtra as ReactNode) ?? null) : null;
    },
  };
});

import ColumnMngPage from "../../../pages/dma/columnMng/page";
import type { NameToken } from "../../../pages/dma/columnMng/types";
import { RBAC_STORE_KEY, findButton, flush, installDomStorage, jsonResponse, typeInto } from "../../dme/helpers/render";

const LONG_NAME = "원재료 코일 두께 측정 기준 공정 구간 판정용 긴 이름";

function token(seq: number, status: NameToken["status"], over: Partial<NameToken> = {}): NameToken {
  return { seq, surface: `토큰${seq}`, status, termId: null, termName: null, senseNo: null, engAbbr: null, abbr: "", candidates: [], ...over };
}

const TOKENS: NameToken[] = [
  token(1, "MATCHED", { termId: 1, termName: "코일", abbr: "COIL" }),
  token(2, "SYNONYM", { termId: 2, termName: LONG_NAME, abbr: "THK" }),
  token(3, "AMBIGUOUS", {
    termId: 3,
    termName: LONG_NAME,
    candidates: [{ termId: 3, termName: LONG_NAME, senseNo: 2, engAbbr: "LONGABBR" } as NameToken["candidates"][number]],
  }),
  token(4, "AMBIGUOUS", { candidates: [{ termId: 9, termName: "후보", senseNo: 1, engAbbr: "C" } as NameToken["candidates"][number]] }),
  token(5, "NO_ABBR"),
  token(6, "UNKNOWN"),
];

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  installDomStorage();
  mocks.tokenGrid.current = null;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const m = url.match(/\/oasis\/columnMng\/(\w+)/);
    const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });
    if (m?.[1] === "search") return jsonResponse(ok({ list: [], domains: [], systems: [] }));
    if (m?.[1] === "compare") {
      return jsonResponse(ok({
        direction: "FORWARD", input: "원재료 코일두께", tokens: TOKENS, logicalName: "", physName: "", placeholder: true,
        domains: [], recommendedDomainId: null, duplicates: [],
      }));
    }
    if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
    if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints")) {
      return jsonResponse({ grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } } });
    }
    return jsonResponse({}, 404);
  }) as typeof fetch;
  delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  container.remove();
  globalThis.fetch = originalFetch;
  delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
});

const TAB = { pageId: "mdm:dma/columnMng", serviceId: "", tabId: "t1" };

describe("컬럼 사전 AI 단추", () => {
  it("[분해]·[상세에 적용]은 바로 누르는 단추로 오른다", async () => {
    await act(async () => {
      root!.render(createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(ColumnMngPage))));
    });
    await flush();
    await flush();
    await typeInto(document.querySelector('[data-testid="gen-input"]') as HTMLInputElement, "원재료 코일두께");
    await act(async () => findButton(document.body, "분해").click());
    await flush();
    await flush();
    const list = createScreenSession(() => screenOpsStore.get("t1")).describe()?.buttons ?? [];
    const kindOf = (label: string) => list.filter((b) => b.label === label).map((b) => b.kind);
    expect(kindOf("분해")).toEqual(["direct"]);
    expect(kindOf("상세에 적용")).toEqual(["direct"]);
  });

  it("컬럼명 자동 생성 칸은 도구 자리라 화면 [저장] 확인 카드에 싣지 않는다(toolbar) — 컬럼 상세는 건이다(13e W4)", async () => {
    await act(async () => {
      root!.render(createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(ColumnMngPage))));
    });
    await flush();
    await flush();
    await typeInto(document.querySelector('[data-testid="gen-input"]') as HTMLInputElement, "원재료 코일두께");
    await act(async () => findButton(document.body, "분해").click());
    await flush();
    await flush();
    const forms = createScreenSession(() => screenOpsStore.get("t1")).describe()?.forms ?? [];
    const gen = forms.find((f) => f.fields.some((c) => c.key === "바꿀 이름"));
    expect([gen?.title, gen?.toolbar]).toEqual(["컬럼명 자동 생성", true]);
    expect(forms.filter((f) => f !== gen).every((f) => !f.toolbar)).toBe(true);
  });

  it("[합치기] 는 체크한 이어진 토큰을 입력에서 따옴표로 묶어 다시 분해한다(I3c) — AI 는 바로 누른다", async () => {
    const inputs: string[] = [];
    const base = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/oasis/columnMng/compare")) {
        const sent = JSON.parse(String(init?.body)).params.input as string;
        inputs.push(sent);
        const tokens = sent.startsWith('"')
          ? [token(1, "UNKNOWN", { surface: "근접" }), token(2, "UNKNOWN", { surface: "조도" })]
          : [
              token(1, "MATCHED", { surface: "근", termId: 1, termName: "근", abbr: "SHF" }),
              token(2, "UNKNOWN", { surface: "접" }),
              token(3, "UNKNOWN", { surface: "조도" }),
            ];
        return jsonResponse({ meta: { success: true }, data: { result: {
          direction: "FORWARD", input: sent, tokens, logicalName: "", physName: "", placeholder: true,
          domains: [], recommendedDomainId: null, duplicates: [],
        } } });
      }
      return base(input, init);
    }) as typeof fetch;
    await act(async () => {
      root!.render(createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(ColumnMngPage))));
    });
    await flush();
    await flush();
    await typeInto(document.querySelector('[data-testid="gen-input"]') as HTMLInputElement, "근접 조도");
    await act(async () => findButton(document.body, "분해").click());
    await flush();
    await flush();
    const merge = () => document.querySelector('[data-testid="token-merge"]') as HTMLButtonElement;
    expect(merge().disabled).toBe(true);
    await act(async () => (mocks.tokenGrid.current!.onRowSelect as (ids: number[]) => void)([1, 2]));
    expect(merge().disabled).toBe(false);
    const list = createScreenSession(() => screenOpsStore.get("t1")).describe()?.buttons ?? [];
    expect(list.filter((b) => b.label === "합치기" || b.label === "나누기").map((b) => b.kind)).toEqual(["direct", "direct"]);
    await act(async () => merge().click());
    await flush();
    await flush();
    expect(inputs).toEqual(["근접 조도", '"근접" 조도']);
    expect((document.querySelector('[data-testid="gen-input"]') as HTMLInputElement).value).toBe('"근접" 조도');
    expect(mocks.tokenGrid.current!.selectedRows).toEqual([]);
  });

  it("컬럼명 자동 생성 칸은 방향과 상관없이 같은 이름으로 폼에 오른다(#6·#8·#40)", async () => {
    await act(async () => {
      root!.render(createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: TAB }, createElement(ColumnMngPage))));
    });
    await flush();
    await flush();
    const genForm = () =>
      (createScreenSession(() => screenOpsStore.get("t1")).describe()?.forms ?? []).find((f) => f.fields.some((c) => c.key === "바꿀 이름"));
    expect(genForm()?.fields.map((c) => [c.key, c.section])).toEqual([
      ["생성 방향", "컬럼명 자동 생성"],
      ["바꿀 이름", "컬럼명 자동 생성"],
    ]);
    const s = createScreenSession(() => screenOpsStore.get("t1"));
    const f = genForm()!;
    s.fillCell(f.gridId, f.key, "생성 방향", "REVERSE");
    await act(async () => void s.commit());
    await flush();
    expect(genForm()?.fields.map((c) => c.key)).toEqual(["생성 방향", "바꿀 이름"]);
    s.fillCell(f.gridId, f.key, "바꿀 이름", "RMTL_COIL_THK");
    await act(async () => void s.commit());
    await flush();
    expect((document.querySelector('[data-testid="gen-input"]') as HTMLInputElement).value).toBe("RMTL_COIL_THK");
  });
});
