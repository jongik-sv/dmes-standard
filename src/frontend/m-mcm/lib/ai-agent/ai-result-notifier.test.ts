/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listResults: vi.fn(), openPortalPage: vi.fn(), rbac: { userId: "u1", allowed: true } }));
vi.mock("@dk-oasis/shared/form", async () => {
  const { createElement: el } = await import("react");
  return { Button: (p: { children?: unknown; onClick?: () => void }) => el("button", { type: "button", onClick: p.onClick }, p.children as never) };
});
vi.mock("@dk-oasis/shared/layout", () => ({ useUserButtonRbac: () => mocks.rbac, canDoButton: (r: { allowed: boolean }) => r.allowed }));
vi.mock("@dk-oasis/shared/widget", () => ({ openPortalPage: mocks.openPortalPage }));
vi.mock("@/page-components/cmq/aiAgentJob/api", () => ({ listResults: mocks.listResults }));

import { RESULT_READ_EVENT, RESULTS_ARRIVED_EVENT, takePendingRun } from "@/page-components/cmq/aiAgentJob/model";
import { AiResultNotifier, POLL_MS } from "./AiResultNotifier";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const arrived = vi.fn();
const row = (runId: string, over = {}) => ({ runId, jobNm: `예약 ${runId}`, status: "DONE", read: false, ...over });
const server = (...rows: unknown[]) => mocks.listResults.mockResolvedValue({ rows, unreadCnt: rows.length });
const mount = () => {
  root = createRoot(host);
  return act(async () => root.render(createElement(AiResultNotifier)));
};
const poll = () => act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS)));
const card = () => host.querySelector('[data-testid="ai-result-news"]');
const press = (label: string) => act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === label)?.click());
const visibility = (v: string) => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  visibility("visible");
  mocks.rbac = { userId: "u1", allowed: true };
  host = document.createElement("div");
  document.body.appendChild(host);
  window.addEventListener(RESULTS_ARRIVED_EVENT, arrived);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.removeEventListener(RESULTS_ARRIVED_EVENT, arrived);
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("AI 예약 결과 알림", () => {
  it("열어 둔 사이 새 결과가 나오면 카드를 띄우고, 저절로 사라지지 않는다. [보기] 는 그 결과를 연다", async () => {
    server();
    await mount();
    expect(card()).toBeNull();
    server(row("r1"));
    await poll();
    expect(card()?.textContent).toContain("「예약 r1」 결과가 나왔습니다.");
    expect(arrived).toHaveBeenCalledTimes(1);
    await poll();
    await poll();
    expect(card()).not.toBeNull();
    expect(arrived).toHaveBeenCalledTimes(1);
    await press("보기");
    expect(takePendingRun()).toBe("r1");
    expect(mocks.openPortalPage).toHaveBeenCalledWith("mcm:cmq/aiAgentJob");
    expect(card()).toBeNull();
  });

  it("로그인할 때 읽지 않은 결과가 있으면 바로 알린다. 닫은 결과는 이 창에서 다시 알리지 않는다", async () => {
    server(row("r1"), row("r2", { status: "FAIL" }));
    await mount();
    expect(card()?.textContent).toContain("읽지 않은 AI 예약 결과가 2건 있습니다.");
    await press("닫기");
    await poll();
    expect(card()).toBeNull();
    act(() => root.unmount());
    await mount();
    expect(card()).toBeNull();
  });

  it("닫지 않고 새로 고치면 다시 보인다", async () => {
    server(row("r1"));
    await mount();
    act(() => root.unmount());
    await mount();
    expect(card()?.textContent).toContain("예약 r1");
  });

  it("조회하는 사이에 읽은 결과를 늦게 온 응답이 되돌리지 않는다", async () => {
    server(row("r1"));
    await mount();
    let answer: (v: unknown) => void = () => {};
    mocks.listResults.mockReturnValueOnce(new Promise((r) => (answer = r)));
    await poll();
    await act(async () => void window.dispatchEvent(new CustomEvent(RESULT_READ_EVENT, { detail: "r1" })));
    await act(async () => answer({ rows: [row("r1")], unreadCnt: 1 }));
    expect(card()).toBeNull();
  });

  it("다른 곳에서 읽은 결과는 카드에서 뺀다", async () => {
    server(row("r1"), row("r2"), row("r3"));
    await mount();
    await act(async () => void window.dispatchEvent(new CustomEvent(RESULT_READ_EVENT, { detail: "r1" })));
    expect(card()?.textContent).toContain("2건");
    server(row("r3"));
    await poll();
    expect(card()?.textContent).toContain("「예약 r3」");
  });

  it("창이 가려져 있으면 부르지 않고, 다시 보이면 바로 확인한다. 조회가 실패해도 다음에 다시 확인한다", async () => {
    server();
    await mount();
    visibility("hidden");
    await poll();
    expect(mocks.listResults).toHaveBeenCalledTimes(1);
    visibility("visible");
    mocks.listResults.mockRejectedValueOnce(new Error("끊김"));
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(mocks.listResults).toHaveBeenCalledTimes(2);
    expect(card()).toBeNull();
    server(row("r9"));
    await poll();
    expect(card()?.textContent).toContain("예약 r9");
  });

  it("권한이 없으면 서버를 부르지 않는다", async () => {
    mocks.rbac = { userId: "u1", allowed: false };
    server(row("r1"));
    await mount();
    await poll();
    expect(mocks.listResults).not.toHaveBeenCalled();
  });
});
