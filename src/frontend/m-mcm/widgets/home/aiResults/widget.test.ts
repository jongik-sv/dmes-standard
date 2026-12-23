/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listResults: vi.fn(), openPortalPage: vi.fn() }));
vi.mock("@dk-oasis/shared/form", async () => {
  const { createElement: el } = await import("react");
  return {
    Badge: (p: { label?: string }) => el("span", null, p.label),
    Button: (p: { children?: unknown; onClick?: () => void }) => el("button", { type: "button", onClick: p.onClick }, p.children as never),
  };
});
vi.mock("@dk-oasis/shared/widget", async () => {
  const { createElement: el } = await import("react");
  return { WidgetTitleExtra: (p: { children?: unknown }) => el("div", { "data-testid": "extra" }, p.children as never), openPortalPage: mocks.openPortalPage };
});
vi.mock("@/page-components/cmq/aiAgentJob/api", () => ({ listResults: mocks.listResults }));

import { RESULT_READ_EVENT, RESULTS_ARRIVED_EVENT, takePendingRun } from "@/page-components/cmq/aiAgentJob/model";
import AiResultsWidget from "./widget";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const render = () => act(async () => root.render(createElement(AiResultsWidget, { refreshKey: 0 } as never)));
const row = (runId: string) => ({ runId, title: `보고서 ${runId}`, baseDd: "20261222", status: "DONE", read: false });

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

describe("AI 예약 결과 위젯", () => {
  it("누르면 그 결과를 화면에 넘기고, 읽음으로 남긴다", async () => {
    mocks.listResults.mockResolvedValue({ rows: [row("r1"), row("r2")], unreadCnt: 2 });
    await render();
    expect(mocks.listResults).toHaveBeenCalledWith({ recent: true, limit: 100 });
    expect(q("extra")?.textContent).toBe("읽지 않음 2건");
    act(() => q("home-ai-results-list")?.querySelector("li")?.click());
    expect(mocks.openPortalPage).toHaveBeenCalledWith("mcm:cmq/aiAgentJob");
    expect(takePendingRun()).toBe("r1");
    expect(takePendingRun()).toBeNull();
    expect(q("home-ai-results-list")?.querySelectorAll("li")).toHaveLength(2);
    expect(q("home-ai-results-list")?.querySelector("li")?.textContent).toContain("읽음 · ");
    expect(q("extra")?.textContent).toBe("읽지 않음 1건");
    act(() => q("home-ai-results-list")?.querySelector("li")?.click());
    expect(q("extra")?.textContent).toBe("읽지 않음 1건");
  });

  it("없으면 안내, 실패하면 서버 문구와 다시 시도", async () => {
    mocks.listResults.mockRejectedValueOnce(new Error("권한이 없습니다"));
    await render();
    expect(q("home-ai-results-error")?.textContent).toContain("권한이 없습니다");
    mocks.listResults.mockResolvedValue({ rows: [], unreadCnt: 0 });
    await act(async () => q("home-ai-results-error")?.querySelector("button")?.click());
    expect(q("home-ai-results-empty")).not.toBeNull();
  });

  it("새 결과가 나오거나 화면에서 읽으면 갱신 주기를 기다리지 않고 다시 조회한다", async () => {
    mocks.listResults.mockResolvedValueOnce({ rows: [], unreadCnt: 0 }).mockResolvedValue({ rows: [row("r1")], unreadCnt: 1 });
    await render();
    expect(q("home-ai-results-empty")).not.toBeNull();
    await act(async () => void window.dispatchEvent(new Event(RESULTS_ARRIVED_EVENT)));
    expect(q("home-ai-results-list")?.querySelectorAll("li")).toHaveLength(1);
    await act(async () => void window.dispatchEvent(new CustomEvent(RESULT_READ_EVENT, { detail: "r1" })));
    expect(mocks.listResults).toHaveBeenCalledTimes(3);
  });
});
