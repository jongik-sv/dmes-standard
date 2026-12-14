/** @vitest-environment happy-dom */

// TSK-08-02 design §3.2 — 룰 내용 편집 화면 골격 렌더 테스트. 소유자·비소유자·외부 원천에 따른 편집 켜기(I7)와
// handoff 대상 열기(I28). 그리드 셀은 ag-grid 렌더 의존이라 여기서 보지 않는다(카드 ③ 테스트가 본다).
//
// D-105 — ① 헤더·② 버전 카드는 `ruleMng` 화면으로 옮겨 갔다. 여기 남는 시험은 룰 고르기·handoff 수신, 편집 켜기/끄기,
// 버전 목록에서 다른 버전 고르기, 활용처 카드다. 헤더 저장·폐기·새 버전·DRAFT 삭제·선점·해제·넘기기·확정 취소·적중 정책
// 저장은 tests/dme/ruleMng/rule-mng-page.test.ts 가 본다.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { HANDOVER_AVAILABLE, HANDOVER_PENDING_TEXT, takeMdmPageParams } from "@/shell";

import RuleEditPage from "../../../pages/dme/ruleEdit/page";
import { RULE_EDIT_CARDS } from "../../../pages/dme/ruleEdit/cards";
import { RULE_EDIT_TARGET_EVENT, RULE_EDIT_TARGET_KEY } from "../../../src/dme/rule-handoff";
import { clearDebugPrefill } from "../../../pages/dme/ruleEdit/value-test/debug-prefill";
import type { RuleEditView } from "../../../pages/dme/ruleEdit/types";
import {
  RBAC_STORE_KEY,
  answerConfirm,
  confirmBox,
  findButton,
  flush,
  installDomStorage,
  jsonResponse,
  typeInto,
  visibleText,
} from "../helpers/render";
import { cancelConfirmableView, draftView, releasedView } from "./fixtures";

const HANDOVER_LABEL = "넘기기(준비 중)";

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
let requests: Array<{ action: string; body: Record<string, unknown> }> = [];
let view: RuleEditView = draftView("e2e_mdm_steward");
let actionResponses: Record<string, unknown> = {};
const ALL_RBAC = [{ objId: "*", action: "*", endpoint: "*", httpMethod: "*" }];
let rbacRows: Array<Record<string, string>> = ALL_RBAC;

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(RuleEditPage)));
  });
  await flush();
}

function byTestId<T extends Element>(id: string): T | null {
  // 팝업은 포털로 body 에 그려지므로 문서 전체에서 찾는다.
  return document.querySelector(`[data-testid="${id}"]`) as T | null;
}

async function clickTestId(id: string) {
  await act(async () => {
    byTestId<HTMLElement>(id)!.click();
  });
  await flush();
}

/** 열린 팝업의 맨 아래 [닫기]. */
async function closePopup(testId: string) {
  const dialog = byTestId<HTMLElement>(testId)!.closest<HTMLElement>('[role="dialog"]')!;
  const closeBtn = Array.from(dialog.querySelectorAll("button")).filter((b) => b.textContent === "닫기").at(-1)!;
  await act(async () => {
    closeBtn.click();
    // Mantine 의 닫힘 전환(200ms)이 끝나야 내용이 내려간다.
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  await flush();
}

function params(action: string): Record<string, unknown> | undefined {
  return requests.filter((r) => r.action === action).at(-1)?.body.params as Record<string, unknown> | undefined;
}

async function openByHandoff(ruleId = "QLTY_GRD_JDG") {
  window.sessionStorage.setItem(RULE_EDIT_TARGET_KEY, JSON.stringify({ ruleId, at: Date.now() }));
  await render();
}

describe("RuleEditPage", () => {
  beforeEach(() => {
    installDomStorage();
    window.sessionStorage.clear();
    requests = [];
    view = draftView("e2e_mdm_steward");
    actionResponses = {};
    rbacRows = ALL_RBAC;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const m = url.match(/\/oasis\/ruleEdit\/(\w+)/);
      if (m) {
        requests.push({ action: m[1], body });
        if (m[1] === "view") return jsonResponse({ meta: { success: true }, data: { result: view } });
        if (m[1] === "search") {
          return jsonResponse({
            meta: { success: true },
            data: { result: { list: [{ maruRuleId: "QLTY_GRD_JDG", maruRuleName: "품질 등급 판정", ruleKind: "DECISION", status: "INUSE", sourceKind: "MDM" }] } },
          });
        }
        return jsonResponse(actionResponses[m[1]] ?? { meta: { success: true }, data: { result: { maruRuleId: "QLTY_GRD_JDG", ver: "2.000", rowVersion: 4 } } });
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      if (url.includes("/api/mcm/oasis/secUser/myButtonEndpoints")) {
        return jsonResponse({ grids: { buttons: { rows: rbacRows } } });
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
    clearDebugPrefill();
  });

  it("도움말 — 룰을 고르기 전에도, 버튼 권한이 없어도 열린다", async () => {
    rbacRows = [];
    await render();
    const btn = byTestId<HTMLButtonElement>("rule-edit-help-btn")!;
    expect(btn.disabled).toBe(false);
    expect(byTestId("rule-edit-help-body")).toBeNull();
    await clickTestId("rule-edit-help-btn");
    await vi.waitFor(async () => {
      await flush();
      expect(byTestId("rule-edit-help-use-toc")?.textContent).toContain("의사결정표");
    }, { timeout: 10_000 });
    await clickTestId("rule-edit-help-tab-op");
    expect(byTestId("rule-edit-help-op-toc")?.textContent).toContain("정규식");
  }, 15_000);

  it("룰을 고르기 전에는 룰 고르기 칸과 빈 상태만 보인다", async () => {
    await render();
    expect(byTestId("rule-pick-keyword")).not.toBeNull();
    expect(visibleText(container)).toContain("룰을 고르세요");
    expect(requests.filter((r) => r.action === "view")).toHaveLength(0);
  });

  it("룰 고르기로 찾고 고르면 그 룰을 연다", async () => {
    view = releasedView();
    await render();
    await typeInto(byTestId<HTMLInputElement>("rule-pick-keyword")!, "QLTY");
    await act(async () => {
      findButton(container, "찾기").click();
    });
    await flush();
    expect(params("search")).toEqual({ keyword: "QLTY" });
    await act(async () => {
      byTestId<HTMLButtonElement>("rule-pick-QLTY_GRD_JDG")!.click();
    });
    await flush();
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG" });
    expect(visibleText(container)).toContain("품질 등급 판정");
  });

  it("룰 고르기 목록은 칸 아래 드롭다운으로 뜨고 Esc 로 닫으며, Enter 로 고른 줄을 연다", async () => {
    view = releasedView();
    await render();
    const input = byTestId<HTMLInputElement>("rule-pick-keyword")!;
    const key = async (k: string) => {
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
      });
      await flush();
    };
    await typeInto(input, "QLTY");
    await key("Enter");
    expect(byTestId("rule-pick-list")?.getAttribute("role")).toBe("listbox");
    expect(byTestId("rule-pick-QLTY_GRD_JDG")?.textContent).toContain("사용 중");
    await key("Escape");
    expect(byTestId("rule-pick-list")).toBeNull();
    expect(requests.filter((r) => r.action === "view")).toHaveLength(0);
    await key("Enter");
    await key("Enter");
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG" });
    expect(byTestId("rule-pick-list")).toBeNull();
  });

  it("handoff 대상이 있으면 그 룰을 열고 대상을 지운다(I28)", async () => {
    window.sessionStorage.setItem(RULE_EDIT_TARGET_KEY, JSON.stringify({ ruleId: "QLTY_GRD_JDG", ver: "1.000", at: Date.now() }));
    await render();
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG", ver: "1.000" });
    expect(window.sessionStorage.getItem(RULE_EDIT_TARGET_KEY)).toBeNull();
    // 링크로 열려도 룰 고르기 칸에 연 룰 ID 가 들어 있다.
    expect((document.querySelector('[data-testid="rule-pick-keyword"]') as HTMLInputElement).value).toBe("QLTY_GRD_JDG");
  });

  it("이미 열린 화면은 대상 이벤트를 받으면 그 룰로 바꾼다", async () => {
    await render();
    const detail = { ruleId: "E2E_LOCK_JDG", at: Date.now() };
    await act(async () => {
      // openRuleEdit 과 같은 순서 — 저장소에 쓰고 이벤트를 보낸다. 열린 화면이 읽었으면 지워야 다음 새 탭이 다시 열지 않는다.
      window.sessionStorage.setItem(RULE_EDIT_TARGET_KEY, JSON.stringify(detail));
      window.dispatchEvent(new CustomEvent(RULE_EDIT_TARGET_EVENT, { detail }));
    });
    await flush();
    expect(params("view")).toEqual({ maruRuleId: "E2E_LOCK_JDG" });
    expect(window.sessionStorage.getItem(RULE_EDIT_TARGET_KEY)).toBeNull();
  });









  // TSK-08-05 §3.3 RE1·RE2 (I40) — confirmScreenReady 가 켜지면 MDM 원천 DRAFT 에서 확정 화면으로 넘긴다.






  // D2(2026-09-28): 넘겨받는 사람의 담당자 여부를 확인할 수단이 없어 서버가 늘 MDM005 로 거부한다. 켜 둔 버튼이 늘
  // 실패하지 않도록 조회 수단이 생길 때까지 끈다(HANDOVER_AVAILABLE). 서버 넘기기 로직은 백엔드 테스트가 가짜 디렉터리로 본다.


  // ── 확정 취소(ADR-0002 D8, TSK-02-01 D4-1) ──





  // D-105 — ② 버전 카드(표)를 뺀 뒤 버전 고르는 곳은 상단 [버전] Select 다. 표에서 고르는 것은 헤더·버전 화면 몫이다.
  it("룰 세트 디버깅에서 넘어온 대상(inputs)은 값 테스트 칸을 채우고 알린다 — 새 탭(저장소)·이미 열린 탭(이벤트) 모두", async () => {
    const inputs = { COIL_THK: { type: "NUMBER", value: "2.0" } };
    window.sessionStorage.setItem(RULE_EDIT_TARGET_KEY, JSON.stringify({ ruleId: "QLTY_GRD_JDG", at: Date.now(), inputs, from: "ruleSetDebug" }));
    await render();
    await flush();
    expect(byTestId("vt-prefilled")?.textContent).toBe("룰 세트 디버깅 값으로 채웠습니다.");

    // 디버그가 아닌 이동은 알림을 감춘다.
    await act(async () => {
      window.dispatchEvent(new CustomEvent(RULE_EDIT_TARGET_EVENT, { detail: { ruleId: "QLTY_GRD_JDG", at: Date.now() } }));
    });
    await flush();
    expect(byTestId("vt-prefilled")).toBeNull();

    await act(async () => {
      window.dispatchEvent(new CustomEvent(RULE_EDIT_TARGET_EVENT, { detail: { ruleId: "QLTY_GRD_JDG", at: Date.now(), inputs, from: "ruleSetDebug" } }));
    });
    await flush();
    expect(byTestId("vt-prefilled")).not.toBeNull();
  });

  // 2026-12-04 — 응답을 기다리는 동안 앞 룰이 남아 보이던 문제.
  function deferViews() {
    const base = globalThis.fetch;
    const waiting: Array<{ ruleId: string; answer: (v: RuleEditView) => Promise<void>; fail: () => Promise<void> }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!/\/oasis\/ruleEdit\/view/.test(String(input))) return base(input, init);
      const body = JSON.parse(String(init?.body)) as { params: { maruRuleId: string } };
      return new Promise<Response>((resolve) => {
        const settle = (res: Response) => async () => {
          await act(async () => resolve(res));
          await flush();
        };
        waiting.push({
          ruleId: body.params.maruRuleId,
          answer: (v) => settle(jsonResponse({ meta: { success: true }, data: { result: v } }))(),
          fail: () => settle(jsonResponse({ meta: { success: false, message: "불러오기 실패" } }))(),
        });
      });
    }) as typeof fetch;
    return waiting;
  }
  async function openByEvent(ruleId: string) {
    await act(async () => {
      window.dispatchEvent(new CustomEvent(RULE_EDIT_TARGET_EVENT, { detail: { ruleId, at: Date.now() } }));
    });
    await flush();
  }
  const ruleView = (id: string, name: string): RuleEditView => {
    const v = releasedView();
    return { ...v, rule: { ...v.rule, maruRuleId: id, maruRuleName: name } };
  };

  it("다른 룰을 열면 응답 전에 앞 룰을 감추고 여는 룰 ID 와 불러오는 중을 보인다", async () => {
    await openByHandoff();
    expect(byTestId("rule-edit-current")?.textContent).toBe("QLTY_GRD_JDG");
    const waiting = deferViews();
    await openByEvent("RULE_B");
    expect(byTestId("rule-edit-loading")?.textContent).toBe("RULE_B 불러오는 중…");
    expect(byTestId("rule-edit-current")).toBeNull();
    expect(byTestId<HTMLElement>("rule-edit-body")!.style.visibility).toBe("hidden");
    expect(byTestId<HTMLInputElement>("rule-pick-keyword")!.value).toBe("RULE_B");
    await waiting[0].answer(ruleView("RULE_B", "나 룰"));
    expect(byTestId("rule-edit-loading")).toBeNull();
    expect(byTestId("rule-edit-current")?.textContent).toBe("RULE_B");
    expect(byTestId<HTMLElement>("rule-edit-body")!.style.visibility).toBe("");
  });

  it("처음 여는 룰도 불러오는 중을 보인다", async () => {
    const waiting = deferViews();
    await openByHandoff("RULE_B");
    expect(byTestId("rule-edit-loading")?.textContent).toBe("RULE_B 불러오는 중…");
    await waiting[0].answer(ruleView("RULE_B", "나 룰"));
    expect(byTestId("rule-edit-loading")).toBeNull();
  });

  it("연달아 열면 늦게 온 앞 응답은 버리고 나중에 연 룰을 보인다", async () => {
    await openByHandoff();
    const waiting = deferViews();
    await openByEvent("RULE_A");
    await openByEvent("RULE_B");
    await waiting[1].answer(ruleView("RULE_B", "나 룰"));
    await waiting[0].answer(ruleView("RULE_A", "가 룰"));
    expect(byTestId("rule-edit-current")?.textContent).toBe("RULE_B");
    expect(byTestId("rule-edit-loading")).toBeNull();
  });

  it("앞 응답이 먼저 와도 나중에 연 룰이 올 때까지 불러오는 중이다", async () => {
    await openByHandoff();
    const waiting = deferViews();
    await openByEvent("RULE_A");
    await openByEvent("RULE_B");
    await waiting[0].answer(ruleView("RULE_A", "가 룰"));
    expect(byTestId("rule-edit-loading")?.textContent).toBe("RULE_B 불러오는 중…");
    await waiting[1].answer(ruleView("RULE_B", "나 룰"));
    expect(byTestId("rule-edit-current")?.textContent).toBe("RULE_B");
  });

  it("불러오지 못하면 앞 룰로 돌아온다", async () => {
    await openByHandoff();
    const waiting = deferViews();
    await openByEvent("RULE_B");
    await waiting[0].fail();
    expect(byTestId("rule-edit-loading")).toBeNull();
    expect(byTestId("rule-edit-current")?.textContent).toBe("QLTY_GRD_JDG");
    expect(byTestId<HTMLInputElement>("rule-pick-keyword")!.value).toBe("QLTY_GRD_JDG");
    expect(visibleText(document.body)).toContain("불러오기 실패");
  });

  it("같은 룰·버전을 다시 조회하면 표를 감추지 않는다", async () => {
    await openByHandoff();
    const waiting = deferViews();
    await act(async () => {
      byTestId<HTMLElement>("rule-edit-topbar")!.querySelector("form")!.requestSubmit();
    });
    await flush();
    expect(waiting).toHaveLength(1);
    expect(byTestId("rule-edit-loading")).toBeNull();
    expect(byTestId<HTMLElement>("rule-edit-body")!.style.visibility).toBe("");
    await waiting[0].answer(draftView("e2e_mdm_steward"));
  });

  it("상단 버전 고르기로 다른 버전을 열면 그 버전으로 다시 불러온다", async () => {
    await openByHandoff();
    const sel = byTestId<HTMLSelectElement>("rule-ver-select")!;
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(["v2.000 (DRAFT)", "v1.000 (RELEASED)"]);
    await act(async () => {
      sel.value = "1.000";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG", ver: "1.000" });
  });

  it("저장하지 않은 카드가 있으면 버전을 바꾸기 전에 공통 확인 창으로 묻고, [취소] 면 부르지 않고 [확인] 이면 부른다", async () => {
    const DIRTY = "저장하지 않은 변경이 있습니다. 버리고 이동할까요?";
    await openByHandoff();
    await clickTestId("dt-open-columns");
    await act(async () => {
      findButton(byTestId<HTMLElement>("rule-section-columns")!, "조건 열 추가")!.click();
    });
    await flush();
    await closePopup("rule-section-columns");
    expect(byTestId("dt-open-columns")!.textContent).toBe("열 설정 · 초안 있음");
    const views = () => requests.filter((r) => r.action === "view").length;
    const before = views();
    const choose = async (ver: string) => {
      const sel = byTestId<HTMLSelectElement>("rule-ver-select")!;
      await act(async () => {
        sel.value = ver;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await flush();
    };
    await choose("1.000");
    expect(confirmBox(DIRTY)).not.toBeNull(); // 답하기 전에는 부르지 않는다
    expect(views()).toBe(before);
    await answerConfirm(DIRTY, false);
    expect(views()).toBe(before);
    await choose("1.000");
    await answerConfirm(DIRTY, true);
    expect(views()).toBe(before + 1);
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG", ver: "1.000" });
  });

  it("minor 버전(1.001)을 handoff 로 받고 고르면 소수부를 잃지 않는다(D-144)", async () => {
    const base = draftView("e2e_mdm_steward");
    view = {
      ...base,
      versions: [{ ...base.versions[0], ver: "1.001", baseVer: "1.000" }, base.versions[1]],
      selectedVer: "1.001",
    };
    window.sessionStorage.setItem(RULE_EDIT_TARGET_KEY, JSON.stringify({ ruleId: "QLTY_GRD_JDG", ver: "1.001", at: Date.now() }));
    await render();
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG", ver: "1.001" });
    const sel = byTestId<HTMLSelectElement>("rule-ver-select")!;
    expect(sel.value).toBe("1.001");
    expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(["v1.001 (DRAFT)", "v1.000 (RELEASED)"]);
    await act(async () => {
      sel.value = "1.000";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();
    expect(params("view")).toEqual({ maruRuleId: "QLTY_GRD_JDG", ver: "1.000" });
  });

  it("활용처 카드는 담은 세트와 의존 룰을 보인다", async () => {
    await openByHandoff();
    const text = visibleText(container);
    expect(text).toContain("LS_E2E");
    expect(text).toContain("E2E 룰 세트");
    expect(text).toContain("BASE_SPD_LKP");
  });

  // 2026-11-04 — 본문에는 의사결정표·활용처만 두고, 열 설정과 테스트는 표 머리 버튼으로 여는 팝업이다.
  it("본문은 표와 활용처 카드만 그리고, 테스트 카드는 팝업을 열어야 보인다", async () => {
    expect(RULE_EDIT_CARDS.map((c) => c.id)).toEqual(["table", "usage"]);
    await openByHandoff();
    const usage = byTestId<HTMLElement>("rule-card-usage")!;
    expect(usage.tagName).toBe("SECTION");
    expect(usage.querySelector(":scope > header > span")!.textContent).toBe("활용처");
    expect(byTestId("rule-tests-popup")).toBeNull();
    expect(byTestId("rule-card-value-test")).toBeNull();
    expect(byTestId("rule-section-columns")).toBeNull();

    await clickTestId("dt-open-tests");
    for (const id of ["rule-tests-popup", "rule-card-value-test", "rule-card-test-result", "rule-card-test-cases"]) {
      expect(byTestId(id), id).not.toBeNull();
    }
    // 처음 탭은 값 테스트이고, 케이스 탭은 숨겨 둔다(값 테스트 대상을 쓰므로 내리지 않는다).
    expect(byTestId<HTMLElement>("rule-tests-value")!.hidden).toBe(false);
    expect(byTestId<HTMLElement>("rule-tests-cases")!.hidden).toBe(true);

    await closePopup("rule-tests-popup");
    expect(byTestId("rule-tests-popup")).toBeNull();
  });

  it("테스트 팝업을 닫았다 열어도 입력한 값이 남고, 룰이 바뀌면 비운다", async () => {
    await openByHandoff();
    await clickTestId("dt-open-tests");
    await typeInto(byTestId<HTMLInputElement>("vt-case-name")!, "이어 쓸 이름");
    await closePopup("rule-tests-popup");
    await clickTestId("dt-open-tests");
    expect(byTestId<HTMLInputElement>("vt-case-name")!.value).toBe("이어 쓸 이름");
    await closePopup("rule-tests-popup");

    const base = draftView("e2e_mdm_steward");
    view = { ...base, rule: { ...base.rule, maruRuleId: "OTHER_RULE" } };
    await act(async () => {
      window.dispatchEvent(new CustomEvent(RULE_EDIT_TARGET_EVENT, { detail: { ruleId: "OTHER_RULE", at: Date.now() } }));
    });
    await flush();
    await clickTestId("dt-open-tests");
    expect(byTestId<HTMLInputElement>("vt-case-name")!.value).toBe("");
  });

  it("열 설정 버튼은 팝업을 열고, 닫아도 초안이 남으면 버튼에 알린다", async () => {
    await openByHandoff();
    expect(byTestId("dt-open-columns")!.textContent).toBe("열 설정");
    await clickTestId("dt-open-columns");
    const popup = byTestId<HTMLElement>("rule-section-columns")!;
    expect(popup).not.toBeNull();
    await act(async () => {
      findButton(popup, "조건 열 추가")!.click();
    });
    await flush();
    await closePopup("rule-section-columns");
    expect(byTestId("rule-section-columns")).toBeNull();
    expect(byTestId("dt-open-columns")!.textContent).toBe("열 설정 · 초안 있음");
  });
});
