/** @vitest-environment happy-dom */
/**
 * 최근 회의 위젯 — 목록 응답 해석, 상태별 화면(설정 없음·연결 실패·요약 없음·요약), 저장소의 선택 유지·요약 재사용.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@dk-oasis/shared/layout", async () => {
  const { createElement: el } = await import("react");
  return {
    ContentBody: (p: { children?: unknown; storageKey?: string }) => el("div", { "data-storage-key": p.storageKey }, p.children as never),
    ContentPanel: (p: { children?: unknown }) => el("div", null, p.children as never),
  };
});
vi.mock("@dk-oasis/shared/form", async () => {
  const { createElement: el } = await import("react");
  return {
    Badge: (p: { label?: string }) => el("span", { "data-testid": "mock-badge" }, p.label),
    Button: (p: { children?: unknown; onClick?: () => void }) => el("button", { type: "button", onClick: p.onClick }, p.children as never),
    IconButton: (p: { label: string; onClick?: () => void; "data-testid"?: string }) =>
      el("button", { type: "button", "aria-label": p.label, onClick: p.onClick, "data-testid": p["data-testid"] }),
  };
});
vi.mock("@dk-oasis/shared/widget", async () => {
  const { createElement: el } = await import("react");
  return { WidgetTitleExtra: (p: { children?: unknown }) => el("div", null, p.children as never) };
});
vi.mock("@dk-oasis/shared/markdown-editor", async () => {
  const { createElement: el } = await import("react");
  return {
    MarkdownView: (p: { value: string; testId?: string }) => el("div", { "data-testid": p.testId }, p.value),
    MarkdownDocViewer: (p: { markdown: string; testId?: string }) => el("div", { "data-testid": p.testId }, p.markdown),
  };
});
vi.mock("@dk-oasis/shared/modal", async () => {
  const { createElement: el } = await import("react");
  return {
    Modal: (p: { open: boolean; title?: string; children?: unknown }) =>
      p.open ? el("div", { "data-testid": "mock-modal", "data-title": p.title }, p.children as never) : null,
  };
});

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/http/json-api-client", () => ({ createJsonApiClient: () => ({ request }) }));

import { fetchMeetings, meetingStatusLabel } from "./api";
import { MeetingCard, type MeetingListState, type MeetingSummaryState } from "./MeetingCard";
import { loadSummary, reloadMeetings, resetMeetingStore, selectMeeting } from "./meeting-store";

const ok = (result: unknown) => ({ meta: { success: true }, data: { result } });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  request.mockReset();
  resetMeetingStore();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const rows = [
  { id: 313, title: "등외품", status: "completed", createdAt: "2026-12-11 12:29" },
  { id: 312, title: "보고 리뷰", status: "recording", createdAt: "2026-12-10 08:04" },
];

function render(state: MeetingListState, summary?: MeetingSummaryState, selectedId: number | null = 313) {
  act(() =>
    root.render(createElement(MeetingCard, { state, selectedId, onSelect: () => {}, onRetry: () => {}, summary, onRetrySummary: () => {} })),
  );
}
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`);

describe("api", () => {
  it("목록 응답을 행으로 바꾸고 잘못된 번호는 버린다", async () => {
    request.mockResolvedValue(ok({ list: [...rows, { id: "x", title: "버림" }], stale: true }));
    const r = await fetchMeetings();
    expect(r.rows.map((x) => x.id)).toEqual([313, 312]);
    expect(r.stale).toBe(true);
    expect(request.mock.calls[0][0]).toBe("/api/mcm/oasis/widgetExt/meetings");
  });
  it("상태 이름 — 완료는 붙이지 않는다", () => {
    expect(meetingStatusLabel("completed")).toBeNull();
    expect(meetingStatusLabel("recording")).toBe("녹음 중");
  });
});

describe("MeetingCard", () => {
  it("설정이 없으면 안내만", () => {
    render({ status: "ok", rows: [], disabled: true });
    expect(q("home-meeting-disabled")?.textContent).toContain("설정되지 않았습니다");
  });
  it("연결 실패면 다시 시도", () => {
    render({ status: "ok", rows: [], unavailable: true });
    expect(q("home-meeting-error")?.textContent).toContain("연결하지 못했습니다");
  });
  it("왼쪽 제목 목록, 오른쪽 고른 회의 요약", () => {
    render({ status: "ok", rows }, { status: "ok", id: 313, markdown: "# 요약" });
    expect(q("home-meeting-list")?.querySelectorAll("li")).toHaveLength(2);
    expect(q("home-meeting-viewer-title")?.textContent).toBe("등외품");
    expect(q("home-meeting-summary")?.textContent).toBe("# 요약");
    expect(host.querySelector("[data-storage-key]")?.getAttribute("data-storage-key")).toBe("mcm.home.meeting");
    expect(q("home-meeting-trial")?.textContent).toContain("협업자 기준으로 바꿀 예정");
  });
  it("요약이 없으면 안내", () => {
    render({ status: "ok", rows }, { status: "ok", id: 313, markdown: "", empty: true });
    expect(q("home-meeting-summary-empty")).not.toBeNull();
    expect(q("home-meeting-large")).toBeNull();
  });
  it("[크게 보기] 는 요약을 큰 창의 문서 보기로 연다", () => {
    render({ status: "ok", rows }, { status: "ok", id: 313, markdown: "## 핵심 요약" });
    expect(q("mock-modal")).toBeNull();
    act(() => (q("home-meeting-large") as HTMLButtonElement).click());
    expect(q("mock-modal")?.getAttribute("data-title")).toBe("등외품");
    expect(q("home-meeting-doc")?.textContent).toBe("## 핵심 요약");
  });
});

describe("meeting-store", () => {
  it("첫 회의를 고르고 요약을 받으며, 다시 고르면 요청하지 않는다", async () => {
    request.mockImplementation((url: string) =>
      Promise.resolve(url.endsWith("/meetings") ? ok({ list: rows }) : ok({ markdown: "요약", summaryType: "final" })),
    );
    await act(async () => {
      await reloadMeetings();
    });
    await act(async () => {
      await Promise.resolve();
    });
    const summaryCalls = () => request.mock.calls.filter((c) => String(c[0]).endsWith("/meetingSummary")).length;
    expect(summaryCalls()).toBe(1);
    expect(request.mock.calls[1][1].body.params).toEqual({ meetingId: 313 });
    selectMeeting(313);
    loadSummary(313);
    expect(summaryCalls()).toBe(1);
    selectMeeting(312);
    expect(summaryCalls()).toBe(2);
  });
});
