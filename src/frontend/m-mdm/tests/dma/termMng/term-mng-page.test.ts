/** @vitest-environment happy-dom */

// TSK-04-02 design.md §2 — termMng 렌더 스모크. 폼 필수값 검증만 다루고, 유사어 추천·서버 계산은
// e2e(mdm-termMng.spec.ts)가 실제 서버로 확인한다.
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { FIRST_SEARCH_LIMIT } from "../../../src/oasis-screen";
import TermMngPage from "../../../pages/dma/termMng/page";
import { findButton, flush, installDomStorage, typeInto } from "../../dme/helpers/render";

const RBAC_STORE_KEY = "__dkOasisButtonRbacStore__";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
let termList: unknown[] = [];
/** 목록 조회(search) 요청 본문의 params 와 저장(save) 호출 수. */
let searchParams: Record<string, unknown>[] = [];
let saveCalls = 0;

/** 상세 표에서 머리글이 `label` 로 시작하는 줄의 입력 칸. */
function detailInput(label: string): HTMLInputElement {
  const th = Array.from(container.querySelectorAll("th")).find((x) => x.textContent?.trim().startsWith(label));
  const input = th?.closest("tr")?.querySelector("input");
  expect(input, `입력 ${label}`).toBeTruthy();
  return input as HTMLInputElement;
}

async function clickListCell(text: string) {
  const cell = Array.from(container.querySelectorAll(".ag-row .ag-cell")).find((c) => c.textContent === text);
  expect(cell, `행 ${text}`).toBeTruthy();
  await act(async () => {
    cell!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await flush();
}

/** 머리 [조회] — 조회 영역에도 같은 이름 버튼이 있을 수 있어 머리 버튼 줄에서 찾는다. */
async function pressSearch() {
  // 버튼 권한(RBAC) 응답이 온 뒤에 누른다 — 그 전에는 머리 버튼이 동작하지 않는다.
  await flush();
  await flush();
  await act(async () => findButton(container.querySelector(".page-layout__header-buttons")!, "조회").click());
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
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Mantine 이 렌더 트리 안에 주입하는 <style> 태그의 원문 CSS 는 텍스트 검증에서 제외한다. */
function visibleText(el: Element): string {
  let out = "";
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? "";
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = (node as Element).tagName;
      if (tag === "STYLE" || tag === "SCRIPT") continue;
      out += visibleText(node as Element);
    }
  }
  return out;
}

describe("TermMngPage", () => {
  beforeEach(() => {
    installDomStorage();
    termList = [];
    searchParams = [];
    saveCalls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/oasis/termMng/save")) {
        saveCalls += 1;
        // 저장 응답은 목록을 싣지 않는다(F2) — 저장한 용어 번호·경고만.
        return jsonResponse({ data: { result: { termId: 7, warnings: [] } }, meta: { success: true } });
      }
      if (url.includes("/oasis/termMng/search")) {
        searchParams.push((JSON.parse(String(init?.body ?? "{}")).params ?? {}) as Record<string, unknown>);
        return jsonResponse({ data: { result: { list: termList } }, meta: { success: true } });
      }
      if (url.includes("/api/auth/me")) {
        // PageLayout 버튼 RBAC 훅이 사용자 확인 뒤 버튼 활성 여부를 판정한다 — 클릭 상호작용을
        // 테스트하려면 SYSADMIN 와일드카드로 응답해 버튼이 disabled 로 막히지 않게 한다.
        return jsonResponse({ user: { id: "tester" } });
      }
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints")) {
        return jsonResponse({
          grids: { buttons: { rows: [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }] } },
        });
      }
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

  // 2026-10-03 — 상세는 목록 행 값으로 채운다. 같은 행을 다시 누르면 고친 입력이 말없이 목록 값으로 돌아갔다.
  it("고친 입력은 같은 행을 다시 눌러도 목록 값으로 되돌아가지 않는다", async () => {
    termList = [{ termId: 7, termName: "코일", senseNo: 1, definition: "강판 말이", context: null, engName: "Coil",
      engAbbr: "COIL", synonyms: [], aliases: [], systems: [], stdBasis: null }];
    await render();
    await pressSearch();
    await clickListCell("코일");
    expect(detailInput("표기").value).toBe("코일");
    await typeInto(detailInput("영문명"), "Coil Strip");
    await clickListCell("코일");
    expect(detailInput("영문명").value).toBe("Coil Strip");
  });

  // 2026-12-18 — 용어 개편 중에는 화면을 열면 확정 용어(MES 1차)만 조회되게 「사용 시스템」을 채워 둔다. 비우면 전체.
  it("처음 [조회]는 사용 시스템 「MES 1차」로 조회하고, 칸을 비우면 전체로 조회한다", async () => {
    await render();
    await pressSearch();
    expect(searchParams[0]?.systems).toBe("MES 1차");
    // 조회 조건 칸에도 값이 보인다.
    const sys = Array.from(container.querySelectorAll<HTMLInputElement>("input")).find((i) => i.value === "MES 1차");
    expect(sys, "사용 시스템 칸").toBeTruthy();
    await typeInto(sys!, "");
    await pressSearch();
    expect(searchParams[searchParams.length - 1]?.systems).toBe("");
  });

  it("제목과 빈 상태(0건)를 그린다", async () => {
    await render();
    expect(visibleText(container)).toContain("용어 관리");
    // AgDataGrid 빈 상태 오버레이는 ag-grid 내부 렌더 의존이라 happy-dom 검증이 불안정하다 —
    // GridPanel 헤더 건수(0건)로 "서버 데이터 없음"을 확인한다.
    expect(visibleText(container)).toContain("0건");
  });

  it("[등록] 을 누르면 상세 폼이 빈 값으로 열린다", async () => {
    await render();
    const newButton = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "등록");
    expect(newButton).toBeTruthy();
    await act(async () => {
      newButton!.click();
    });
    expect(visibleText(container)).not.toContain("목록에서 행을 선택하거나");
  });

  it("필수값 없이 저장하면 클라이언트 검증 오류가 표시된다", async () => {
    await render();
    const newButton = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "등록");
    await act(async () => {
      newButton!.click();
    });
    const saveButton = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "저장");
    await act(async () => {
      saveButton!.click();
    });
    // ErrorModal 은 Mantine Portal 로 document.body 에 렌더된다(container 의 자손이 아니다).
    expect(visibleText(document.body)).toContain("표기(한글)는 필수입니다.");
  });

  // F2 — 저장 응답에 전체 목록을 싣지 않으므로 화면이 현재 조건(첫 조회 상한 포함)으로 다시 조회한다.
  it("저장하면 목록을 현재 조회 모드(첫 조회 상한)로 다시 조회한다", async () => {
    termList = [{ termId: 7, termName: "코일", senseNo: 1, definition: "강판 말이", context: null, engName: "Coil",
      engAbbr: "COIL", synonyms: [], aliases: [], systems: [], stdBasis: null }];
    await render();
    await pressSearch();
    await clickListCell("코일");
    const before = searchParams.length;
    await typeInto(detailInput("영문명"), "Coil Strip");
    await act(async () => findButton(container.querySelector(".page-layout__header-buttons")!, "저장").click());
    await flush();
    await flush();
    expect(saveCalls).toBe(1);
    expect(searchParams.length).toBe(before + 1);
    expect(searchParams.at(-1)!.limit).toBe(FIRST_SEARCH_LIMIT);
  });
});
