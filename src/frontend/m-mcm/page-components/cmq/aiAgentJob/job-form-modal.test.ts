/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listReports: vi.fn(), getJob: vi.fn(), previewJob: vi.fn(), saveJob: vi.fn(), showMessage: vi.fn() }));
type P = Record<string, unknown> & { children?: unknown };
vi.mock("@dk-oasis/shared/form", async () => {
  const { createElement: el } = await import("react");
  return {
    Button: (p: P) => el("button", { type: "button", disabled: !!p.disabled, onClick: p.onClick as () => void }, p.children as never),
    Checkbox: (p: P) => el("input", { type: "checkbox", "aria-label": p.label as string, checked: !!p.checked, onChange: () => (p.onChange as (v: boolean) => void)(!p.checked) }),
    DatePicker: (p: P) => el("input", { "aria-label": p["aria-label"] as string, value: p.value as string, readOnly: true }),
    Input: (p: P) => el("input", { "aria-label": p["aria-label"] as string, value: p.value as string, disabled: !!p.disabled, readOnly: true }),
    Select: (p: P) =>
      el(
        "select",
        { "aria-label": p["aria-label"] as string, value: p.value as string, disabled: !!p.disabled, onChange: (e: { target: { value: string } }) => (p.onChange as (v: string) => void)(e.target.value) },
        (p.options as { value: string; label: string }[]).map((o) => el("option", { key: o.value, value: o.value }, o.label)),
      ),
    MultiSelectComboBox: () => null,
    NoticeBox: (p: P) => el("div", { "data-testid": p.testId as string }, p.children as never),
  };
});
vi.mock("@dk-oasis/shared/modal", async () => {
  const { createElement: el } = await import("react");
  return { Modal: (p: P) => el("div", null, el("h2", null, p.title as string), p.children as never, p.footer as never) };
});
vi.mock("@dk-oasis/shared/layout", () => ({ DETAIL_TABLE_STYLE: {}, DETAIL_LABEL_CELL: {}, DETAIL_VALUE_CELL: {} }));
vi.mock("@dk-oasis/shared/message-provider", () => ({ useMessage: () => ({ showMessage: mocks.showMessage }) }));
vi.mock("./api", () => ({ listReports: mocks.listReports, getJob: mocks.getJob, previewJob: mocks.previewJob, saveJob: mocks.saveJob }));

import { JobFormModal } from "./JobFormModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onClose = vi.fn();
const onSaved = vi.fn();
const NEXT = ["2026-12-24T07:00:00", "2026-12-25T07:00:00", "2026-12-26T07:00:00"];
let host: HTMLDivElement;
let root: Root;
const open = (jobId = "") => act(async () => root.render(createElement(JobFormModal, { jobId, onClose, onSaved })));
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
const next = () => host.querySelector('[data-testid="ai-job-next"]')?.textContent;
const problem = () => host.querySelector('[data-testid="ai-job-problem"]')?.textContent;
const save = () => act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "저장")?.click());

beforeEach(() => {
  vi.useFakeTimers();
  mocks.listReports.mockResolvedValue([
    { rptId: "blocked", rptNm: "막힌 양식", rptDesc: "", denyReason: "맞춤 레포트가 할당되어 있지 않습니다", ownerOnly: false, users: [] },
    { rptId: "jobRunDaily", rptNm: "견본", rptDesc: "실행 건수", denyReason: "", ownerOnly: false, users: [] },
  ]);
  mocks.previewJob.mockResolvedValue({ scheduleDesc: "매일 07:00", nextRuns: NEXT, enabled: true });
  mocks.saveJob.mockResolvedValue(undefined);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("AI 예약 등록 창", () => {
  it("열면 예약할 수 있는 양식을 고르고, 손대지 않아도 다음 실행 3개를 보인다. [저장] 하면 닫힌다", async () => {
    await open();
    expect(next()).toBe("-");
    expect(host.querySelector('[data-testid="ai-job-report-desc"]')?.textContent).toBe("실행 건수");
    await settle();
    expect(mocks.previewJob).toHaveBeenCalledTimes(1);
    expect(next()?.split(", ")).toHaveLength(3);
    expect(next()).toContain("07:00");
    await save();
    expect(mocks.saveJob).toHaveBeenCalledWith(expect.objectContaining({ rptId: "jobRunDaily", repeatTp: "DAILY", time: "07:00" }));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("매주인데 요일이 없으면 서버를 부르지 않고 안내한다. 요일을 고르면 다시 계산한다", async () => {
    await open();
    await settle();
    const repeat = host.querySelector<HTMLSelectElement>('select[aria-label="반복"]')!;
    await act(async () => {
      repeat.value = "WEEKLY";
      repeat.dispatchEvent(new Event("change", { bubbles: true }));
    });
    host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((c) => act(() => c.click()));
    await settle();
    const before = mocks.previewJob.mock.calls.length;
    expect(problem()).toBe("실행 요일을 선택하세요.");
    expect(next()).toBe("-");
    await save();
    expect(mocks.saveJob).not.toHaveBeenCalled();
    await act(async () => host.querySelector<HTMLInputElement>('input[aria-label="월"]')?.click());
    await settle();
    expect(mocks.previewJob.mock.calls.length).toBe(before + 1);
    expect(problem()).toBeUndefined();
  });

  it("「한 번」 을 고르면 실행 날짜 칸이 나오고 그 시각이 다음에 오는 날이 들어 있다", async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 19, 50));
    await open();
    expect(host.querySelector('input[aria-label="실행 날짜"]')).toBeNull();
    const repeat = host.querySelector<HTMLSelectElement>('select[aria-label="반복"]')!;
    await act(async () => {
      repeat.value = "ONCE";
      repeat.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="실행 날짜"]')?.value).toBe("2026-12-24");
    await settle();
    await save();
    expect(mocks.saveJob).toHaveBeenCalledWith(expect.objectContaining({ repeatTp: "ONCE", runDate: "2026-12-24", time: "07:00" }));
  });

  it("저장이 거절되면 서버 문구를 보이고 창을 닫지 않는다", async () => {
    mocks.saveJob.mockRejectedValue(new Error("AI 예약은 한 사람이 5개까지 등록할 수 있습니다"));
    await open();
    await settle();
    await save();
    expect(mocks.showMessage).toHaveBeenCalledWith(expect.objectContaining({ alertType: "error", message: expect.stringContaining("5개까지") }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
