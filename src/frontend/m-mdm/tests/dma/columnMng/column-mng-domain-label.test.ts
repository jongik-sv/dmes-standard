/** @vitest-environment happy-dom */

// 13g B3 — 저장 뒤 다시 읽은 상세의 도메인 칸이 이름 대신 「도메인 N」 으로 보이던 일.
// 저장 뒤 재조회한 목록은 setState 라 같은 호출 안의 openColumn 에 안 닿는다(옛 목록으로 이름을 찾는다).
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { CarryStateProvider, createCarryRegistry, type CarryRestore } from "@dk-oasis/shared/portal-shell";

import ColumnMngPage from "../../../pages/dma/columnMng/page";
import { RBAC_STORE_KEY, flush, installDomStorage, jsonResponse } from "../../dme/helpers/render";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
/** 서버로 나간 columnMng 액션 순서(search·view:{컬럼 ID}·save). */
let calls: string[] = [];
/** search 응답 방식 — ok(1건)·empty(0건)·fail(서버 오류). */
let searchMode: "ok" | "empty" | "fail" = "ok";
/** compare(분해) 응답의 도메인 후보·추천, 저장 뒤 view 가 돌려줄 도메인 ID. */
let compareDomains: Array<{ domainId: number; domainName: string; stdName: string; matchLength: number }> = [];
let recommended: number | null = null;
let viewDomainId = 1;
/** 저장 뒤 재조회가 돌려줄 목록 행(없으면 기본 COLUMN 한 건). */
let searchRow: Record<string, unknown> | null = null;

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

const COLUMN = {
  columnId: 7,
  columnName: "강종",
  physName: "STL_GRD",
  domainId: 1,
  domainName: "코드",
  domainStdName: "CODE",
  required: false,
};

const LIGHT = { keyword: "", domainFilter: "", listTotal: null, showAll: false, selectedColumnId: 7 };

/** restore 가 null 이면 포털 탭(등록소는 있으나 복원값이 없다). */
async function render(restore: CarryRestore | null) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const page = createElement(DmesUiProvider, null, createElement(ColumnMngPage));
  await act(async () => {
    root!.render(createElement(CarryStateProvider, { registry: createCarryRegistry(restore) }, page));
  });
  await flush();
  await flush();
  await flush();
}

beforeEach(() => {
  installDomStorage();
  calls = [];
  searchMode = "ok";
  compareDomains = [];
  recommended = null;
  viewDomainId = 1;
  searchRow = null;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const m = url.match(/\/oasis\/columnMng\/(\w+)/);
    const params = (JSON.parse(String(init?.body ?? "{}")).params ?? {}) as Record<string, unknown>;
    if (m?.[1] === "search") {
      // 진입 때 시스템 콤보만 받는 호출(optionsOnly)은 목록 조회가 아니라 세지 않는다.
      if (params.optionsOnly) return jsonResponse(ok({ list: [], domains: [], systems: [] }));
      calls.push("search");
      if (searchMode === "fail") return jsonResponse({ meta: { success: false, message: "조회 실패" }, data: {} });
      return jsonResponse(ok({ list: searchRow ? [searchRow] : searchMode === "empty" ? [] : [COLUMN], domains: [], systems: [] }));
    }
    if (m?.[1] === "compare") {
      const tok = (seq: number, surface: string, termId: number, abbr: string) =>
        ({ seq, surface, status: "MATCHED", termId, termName: surface, senseNo: 1, engAbbr: abbr, abbr, candidates: [] });
      return jsonResponse(ok({
        direction: "FORWARD", input: "강종", tokens: [tok(1, "강", 1, "STL"), tok(2, "종", 2, "GRD")],
        logicalName: "강종", physName: "STL_GRD", placeholder: false,
        labels: { labelLong: "강종", labelMid: "강종", labelShort: "강종" },
        domains: compareDomains, recommendedDomainId: recommended, duplicates: [],
      }));
    }
    if (m?.[1] === "view") {
      const id = Number(params.columnId);
      calls.push(`view:${id}`);
      return jsonResponse(ok({ column: { ...COLUMN, columnId: id, domainId: viewDomainId }, systems: [], terms: [{ termId: 1, termName: "강", missing: false }] }));
    }
    if (m?.[1] === "save") {
      calls.push("save");
      return jsonResponse(ok({ columnId: 9 }));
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

/** 화면 위 버튼(조회·저장 등)을 글자로 찾아 누른다. */
async function clickButton(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.trim() === label);
  expect(button, `${label} 버튼`).toBeTruthy();
  await act(async () => {
    button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await flush();
  await flush();
  await flush();
}

/** 도메인 칸은 입력 칸이다 — 보이는 글자는 value 다. */
const domainText = () => (container.querySelector('[data-testid="form-domain"]') as HTMLInputElement | null)?.value;

describe("ColumnMngPage 저장 뒤 도메인 칸", () => {
  it("저장 뒤 목록에 그 컬럼이 없어도 폼에 보이던 도메인 이름을 그대로 둔다", async () => {
    await render({ light: LIGHT, bulky: { list: [COLUMN] }, hadBulky: true });
    expect(domainText()).toBe("코드");
    searchMode = "empty";
    await clickButton("저장");
    expect(calls).toContain("view:9");
    expect(domainText()).toBe("코드");
  });

  /** [분해] → [상세에 적용] → [저장] 까지 눌러 저장 뒤 도메인 칸 글자를 돌려준다. */
  async function applyAndSave() {
    const input = document.querySelector('[data-testid="gen-input"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "강종");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clickButton("분해");
    await clickButton("상세에 적용");
    await clickButton("저장");
    expect(calls).toContain("save");
    return domainText();
  }

  it("[상세에 적용] 으로 넣은 도메인이 후보에 없어도 저장 뒤 재조회한 목록의 진짜 이름이 보인다(「도메인 N」 아님)", async () => {
    recommended = 2;
    viewDomainId = 2;
    await render({ light: LIGHT, bulky: { list: [COLUMN] }, hadBulky: true });
    searchRow = { ...COLUMN, columnId: 9, domainId: 2, domainName: "찾은도메인" };
    expect(await applyAndSave()).toBe("찾은도메인");
  });

  it("[상세에 적용] 으로 도메인을 바꿔 저장하면 옛 도메인 이름이 아니라 새 이름이 보인다", async () => {
    compareDomains = [{ domainId: 2, domainName: "새도메인", stdName: "NEW", matchLength: 2 }];
    recommended = 2;
    viewDomainId = 2;
    await render({ light: LIGHT, bulky: { list: [COLUMN] }, hadBulky: true });
    expect(domainText()).toBe("코드");
    searchMode = "empty";
    expect(await applyAndSave()).toBe("새도메인");
  });
});
