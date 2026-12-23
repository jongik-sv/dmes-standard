/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listResults: vi.fn(), openResult: vi.fn(), showMessage: vi.fn(), modal: null as Record<string, unknown> | null }));
type P = Record<string, unknown> & { children?: unknown };
vi.mock("@dk-oasis/shared/grid", async () => {
  const { createElement: el, Fragment } = await import("react");
  return {
    AgDataGrid: (p: P) => el("button", { type: "button", onClick: () => (p.onRowClick as (r: unknown) => void)({ runId: "r1" }) }, "열기"),
    GridPanel: (p: P) => el(Fragment, null, p.children as never),
    GridBadge: () => null,
  };
});
vi.mock("@dk-oasis/shared/layout", async () => {
  const { createElement: el, Fragment } = await import("react");
  const Pass = (p: P) => el(Fragment, null, p.children as never);
  return { ContentBody: Pass, ContentPanel: Pass, PanelFrame: Pass, SearchArea: () => null, SearchField: () => null };
});
vi.mock("@dk-oasis/shared/message-provider", () => ({ useMessage: () => ({ showMessage: mocks.showMessage }) }));
vi.mock("./api", () => ({ listResults: mocks.listResults, openResult: mocks.openResult }));
vi.mock("./ResultDoc", async () => {
  const { createElement: el } = await import("react");
  return { ResultDoc: (p: P) => (p.onRepeat ? el("button", { type: "button", onClick: p.onRepeat as () => void }, "반복 예약으로 등록") : el("i", null, "단추 없음")) };
});
vi.mock("./ResultView", () => ({ ResultReport: () => null, ResultRows: () => null }));
vi.mock("./StatusBadge", () => ({ StatusCell: () => null }));
vi.mock("./JobFormModal", () => ({
  JobFormModal: (p: P) => {
    mocks.modal = p;
    return null;
  },
}));

import { ResultPane } from "./ResultPane";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DOC = { request: "11월 현황", prompt: "- 기간: 11월", extra: "", planJson: '{"v":1}', stale: false, outline: [], tables: [], fixedDates: [] };
const origin = (over = {}) => ({ jobNm: "11월 현황", doc: DOC, kept: true, repeats: false, ...over });
let host: HTMLDivElement;
let root: Root;
const press = (label: string) => act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === label)?.click());
const show = async (canSave: boolean, from: unknown) => {
  mocks.openResult.mockResolvedValue({ runId: "r1", doc: {}, origin: from });
  await act(async () => root.render(createElement(ResultPane, { canSave, onBusyChange: () => undefined, onRegistered: () => undefined })));
  await press("열기");
};

beforeEach(() => {
  mocks.modal = null;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.resetAllMocks();
});

describe("받은 결과 → 반복 예약", () => {
  it("단추를 누르면 결과를 만든 구성을 그대로 넣은 새 예약 창을 연다", async () => {
    await show(true, origin());
    expect(mocks.modal).toBeNull();
    await press("반복 예약으로 등록");
    expect(mocks.modal).toMatchObject({ jobId: "", notice: undefined, initial: { jobNm: "11월 현황", repeatTp: "CRON", keepForm: true, doc: DOC } });
  });

  it("구성이 결과에 남아 있지 않으면 확인하라고 알린다", async () => {
    await show(true, origin({ kept: false }));
    await press("반복 예약으로 등록");
    expect(mocks.modal?.notice).toContain("구성을 확인하고 저장하세요");
  });

  it("등록 권한이 없거나, 이미 반복 예약이거나, 구성이 없으면 단추가 없다", async () => {
    for (const [canSave, from] of [[false, origin()], [true, origin({ repeats: true })], [true, null]] as const) {
      await show(canSave, from);
      expect(host.textContent).toContain("단추 없음");
    }
  });
});
