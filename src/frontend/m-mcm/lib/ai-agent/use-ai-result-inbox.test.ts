/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listResults: vi.fn(), openPortalPage: vi.fn(), rbac: { userId: "u1", allowed: true } }));
vi.mock("@dk-oasis/shared/layout", () => ({ useUserButtonRbac: () => mocks.rbac, canDoButton: (r: { allowed: boolean }) => r.allowed }));
vi.mock("@dk-oasis/shared/widget", () => ({ openPortalPage: mocks.openPortalPage }));
vi.mock("@/page-components/cmq/aiAgentJob/api", () => ({ listResults: mocks.listResults }));

import type { PortalShellInbox } from "@dk-oasis/shared/portal-shell";
import { RESULT_READ_EVENT, RESULTS_ARRIVED_EVENT, takePendingRun } from "@/page-components/cmq/aiAgentJob/model";
import { POLL_MS, useAiResultInbox } from "./use-ai-result-inbox";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let inbox: PortalShellInbox | undefined;
const seen = new Set<PortalShellInbox | undefined>();
const arrived = vi.fn();
const row = (runId: string, over = {}) => ({ runId, title: `보고서 ${runId}`, jobNm: `예약 ${runId}`, status: "DONE", schedAt: "2026-12-23T22:07:00", endedAt: "2026-12-23T22:07:15", read: false, ...over });
const server = (...rows: unknown[]) => mocks.listResults.mockResolvedValue({ rows, unreadCnt: rows.length });
const keep = (v: PortalShellInbox | undefined) => {
  inbox = v;
  seen.add(v);
};
function Probe({ onValue }: { onValue: typeof keep }) {
  onValue(useAiResultInbox());
  return null;
}
const render = () => act(async () => root.render(createElement(Probe, { onValue: keep })));
const mount = () => {
  root = createRoot(document.createElement("div"));
  return render();
};
const poll = () => act(async () => void (await vi.advanceTimersByTimeAsync(POLL_MS)));
const read = (runId: string) => act(async () => void window.dispatchEvent(new CustomEvent(RESULT_READ_EVENT, { detail: runId })));
const state = () => inbox?.items.map((i) => `${i.id}${i.read ? " 읽음" : ""}`);
const visibility = (v: string) => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });

beforeEach(() => {
  vi.useFakeTimers();
  visibility("visible");
  mocks.rbac = { userId: "u1", allowed: true };
  seen.clear();
  window.addEventListener(RESULTS_ARRIVED_EVENT, arrived);
});
afterEach(() => {
  act(() => root.unmount());
  window.removeEventListener(RESULTS_ARRIVED_EVENT, arrived);
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("종 목록에 넘기는 AI 예약 결과", () => {
  it("새 결과가 나오면 넘기고 열린 화면에 한 번 알린다. 바뀐 것이 없으면 같은 객체다", async () => {
    server();
    await mount();
    expect(mocks.listResults).toHaveBeenCalledWith({ recent: true, limit: 100 });
    server(row("r2", { status: "FAIL" }), row("r1"));
    await poll();
    expect(inbox?.items[0]).toMatchObject({ id: "r2", kind: "error", title: "보고서 r2", source: "AI 예약", read: false });
    expect(inbox?.items[1]).toMatchObject({ id: "r1", kind: "success", message: "「예약 r1」 결과가 나왔습니다.", at: new Date("2026-12-23T22:07:15").getTime() });
    const before = seen.size;
    await poll();
    await poll();
    expect(seen.size).toBe(before);
    expect(arrived).toHaveBeenCalledTimes(1);
  });

  it("누르면 AI 예약 화면에서 그 결과를 연다", async () => {
    server(row("r1"));
    await mount();
    inbox?.onOpen("r1");
    expect(takePendingRun()).toBe("r1");
    expect(mocks.openPortalPage).toHaveBeenCalledWith("mcm:cmq/aiAgentJob");
  });

  it("읽은 결과는 서버가 주는 동안(1시간) 남고, 주지 않으면 빠진다", async () => {
    server(row("r2"), row("r1"));
    await mount();
    await read("r1");
    expect(state()).toEqual(["r2", "r1 읽음"]);
    server(row("r2"));
    await poll();
    expect(state()).toEqual(["r2"]);
  });

  it("모두 지우기로 뺀 읽은 결과는 다시 조회해도 보이지 않는다", async () => {
    server(row("r2"), row("r1", { read: true }));
    await mount();
    await act(async () => inbox?.onClear?.(["r1"]));
    await poll();
    expect(state()).toEqual(["r2"]);
  });

  it("조회하는 사이에 읽은 결과를 늦게 온 응답이 되돌리지 않는다", async () => {
    server(row("r1"));
    await mount();
    let answer: (v: unknown) => void = () => {};
    mocks.listResults.mockReturnValueOnce(new Promise((r) => (answer = r)));
    await poll();
    await read("r1");
    await act(async () => answer({ rows: [row("r1")], unreadCnt: 1 }));
    expect(state()).toEqual(["r1 읽음"]);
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
    server(row("r9"));
    await poll();
    expect(state()).toEqual(["r9"]);
  });

  it("권한이 없으면 서버를 부르지 않고, 사용자가 바뀌면 앞 사람 결과를 보이지 않는다", async () => {
    server(row("r1"));
    await mount();
    expect(state()).toEqual(["r1"]);
    mocks.rbac = { userId: "u2", allowed: false };
    await render();
    expect(inbox).toBeUndefined();
    await poll();
    expect(mocks.listResults).toHaveBeenCalledTimes(1);
  });
});
